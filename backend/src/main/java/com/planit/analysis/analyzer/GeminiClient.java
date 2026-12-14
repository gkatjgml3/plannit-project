package com.planit.analysis.analyzer;

import java.io.IOException;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.net.http.HttpTimeoutException;
import java.nio.charset.StandardCharsets;
import java.util.Base64;

import tools.jackson.core.JacksonException;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;
import tools.jackson.databind.node.ArrayNode;
import tools.jackson.databind.node.ObjectNode;

/**
 * Gemini Interactions API 호출을 맡는 공용 클래스(일정 분석기와 시간표 읽기가 함께 쓴다).
 * 주소·키 헤더·제한 시간·오류 코드 변환을 한 곳에 둔다. 키가 없으면 만들 때 시작 실패 메시지와 함께 예외를 던진다.
 * 이미지 내용, AI 원문 응답, 키는 로그와 예외 메시지에 남기지 않는다.
 * 오류 코드: 시간 초과 AI_TIMEOUT, 업체 오류(연결 실패·4xx·5xx·할당량 초과·완료되지 않은 응답) AI_PROVIDER_ERROR, 응답 형식 오류 AI_INVALID_RESPONSE.
 */
public final class GeminiClient {

	public static final JsonMapper MAPPER = JsonMapper.builder().build();
	static final String PROVIDER_MESSAGE = "AI 분석에 실패했습니다. 잠시 후 다시 시도하세요.";
	static final String TIMEOUT_MESSAGE = "AI 분석 시간이 초과되었습니다. 다시 시도하세요.";
	static final String INVALID_MESSAGE = "AI 응답을 해석하지 못했습니다. 다시 시도하세요.";

	private final GeminiProperties properties;
	private final HttpClient client;

	/** 입력값: Gemini 설정 / 기능: 키가 없으면 IllegalStateException(시작 실패)을 던진다. */
	public GeminiClient(GeminiProperties properties) {
		if (properties.apiKey() == null || properties.apiKey().isBlank()) {
			throw new IllegalStateException(
					"Gemini 키가 없습니다. 사용자 폴더의 .planit/gemini.local.properties에 planit.ai.gemini.api-key=키 한 줄을 넣거나 "
							+ "환경변수 GEMINI_API_KEY를 설정하세요. (키 없이 개발하려면 AI_ANALYZER를 fake로 두세요.)");
		}
		this.properties = properties;
		this.client = HttpClient.newBuilder().connectTimeout(properties.timeout()).build();
	}

	/**
	 * 입력값: 시스템 지시문, 사용자 문장, 이미지 바이트·형식, 응답 JSON 스키마
	 * 출력값: Interactions API 요청 본문
	 * 기능: 이미지(base64)와 지시문, 응답 JSON 스키마를 담는다. 요청은 저장하지 않게(store=false) 한다.
	 */
	public ObjectNode requestBody(String system, String userText, byte[] image, String contentType, JsonNode schema) {
		ObjectNode root = MAPPER.createObjectNode();
		root.put("model", properties.model());
		root.put("system_instruction", system);
		root.put("store", false);
		ArrayNode content = root.putArray("input");
		content.addObject().put("type", "text").put("text", userText);
		content.addObject().put("type", "image").put("data", Base64.getEncoder().encodeToString(image))
				.put("mime_type", contentType);
		ObjectNode format = root.putObject("response_format");
		format.put("type", "text");
		format.put("mime_type", "application/json");
		format.set("schema", schema);
		return root;
	}

	/**
	 * 입력값: requestBody로 만든 요청 본문
	 * 출력값: 모델이 낸 JSON 문서(구조화 출력)
	 * 기능: Gemini를 한 번 호출하고 모델 출력 JSON을 꺼낸다. 실패하면 {@link ScheduleAnalysisException}을 던진다.
	 */
	public JsonNode generate(ObjectNode body) {
		HttpRequest request = HttpRequest.newBuilder(URI.create(properties.baseUrl() + "/v1beta/interactions"))
				.timeout(properties.timeout())
				.header("x-goog-api-key", properties.apiKey())
				.header("Api-Revision", properties.apiRevision())
				.header("Content-Type", "application/json")
				.POST(HttpRequest.BodyPublishers.ofString(MAPPER.writeValueAsString(body), StandardCharsets.UTF_8))
				.build();
		HttpResponse<String> response;
		try {
			response = client.send(request, HttpResponse.BodyHandlers.ofString(StandardCharsets.UTF_8));
		}
		catch (HttpTimeoutException e) {
			throw new ScheduleAnalysisException("AI_TIMEOUT", TIMEOUT_MESSAGE);
		}
		catch (IOException e) {
			throw new ScheduleAnalysisException("AI_PROVIDER_ERROR", PROVIDER_MESSAGE);
		}
		catch (InterruptedException e) {
			Thread.currentThread().interrupt();
			throw new ScheduleAnalysisException("AI_PROVIDER_ERROR", PROVIDER_MESSAGE);
		}
		if (response.statusCode() < 200 || response.statusCode() >= 300) {
			throw new ScheduleAnalysisException("AI_PROVIDER_ERROR", PROVIDER_MESSAGE);
		}
		return modelJson(response.body());
	}

	/** 입력값: Interactions 응답 본문 / 출력값: 모델 출력 JSON / 기능: 완료 여부를 확인하고 모델 출력 글을 모아 JSON으로 읽는다. 맞지 않으면 AI_INVALID_RESPONSE. */
	static JsonNode modelJson(String responseBody) {
		try {
			JsonNode envelope = MAPPER.readTree(responseBody);
			JsonNode status = envelope.get("status");
			if (status != null && status.isString() && !"completed".equals(status.stringValue())) {
				throw new ScheduleAnalysisException("AI_PROVIDER_ERROR", PROVIDER_MESSAGE);
			}
			StringBuilder text = new StringBuilder();
			JsonNode steps = envelope.get("steps");
			if (steps != null && steps.isArray()) {
				for (JsonNode step : steps) {
					JsonNode type = step.get("type");
					JsonNode content = step.get("content");
					if (type != null && "model_output".equals(type.asString()) && content != null && content.isArray()) {
						for (JsonNode part : content) {
							JsonNode partText = part.get("text");
							if (partText != null && partText.isString()) {
								text.append(partText.stringValue());
							}
						}
					}
				}
			}
			if (text.toString().isBlank()) {
				throw invalid();
			}
			return MAPPER.readTree(text.toString());
		}
		catch (JacksonException e) {
			throw invalid();
		}
	}

	static ScheduleAnalysisException invalid() {
		return new ScheduleAnalysisException("AI_INVALID_RESPONSE", INVALID_MESSAGE);
	}

}

package com.planit.analysis.analyzer;

import java.io.IOException;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.net.http.HttpTimeoutException;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.Base64;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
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

	private static final Logger log = LoggerFactory.getLogger(GeminiClient.class);
	/** 한 번의 사용자 요청에서 Gemini를 부르는 최대 횟수(처음 1번 + 재시도 2번). */
	static final int MAX_ATTEMPTS = 3;
	private static final int LOG_BODY_MAX = 200;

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
	 * 기능: Gemini를 부르고 모델 출력 JSON을 꺼낸다. 일시 오류(HTTP 429·500·502·503·504, 연결 실패 같은 I/O 오류)는 최대 2번 더 시도한다(총 3회).
	 * 대기는 0.8초 → 2초이고, 전체 시간은 제한 시간(기본 60초)을 넘기지 않는다(남은 시간만큼만 기다리고 호출). 시간 초과는 남은 시간이 없으므로 다시 시도하지 않는다.
	 * 키·요청 문제(400·401·403·404 등)는 다시 시도하지 않고, 응답은 왔지만 JSON 형식이 잘못된 경우는 1번만 다시 시도한다.
	 * 실패할 때마다 WARN(시도 번호, 상태, 오류 종류, 응답 앞 200자)을, 최종 실패에는 ERROR 한 줄을 남긴다. 키·헤더·이미지는 남기지 않는다.
	 * 실패하면 {@link ScheduleAnalysisException}을 던진다. 하루 한도는 부르는 쪽이 요청당 한 번만 차감하므로 재시도는 한도를 더 쓰지 않는다.
	 */
	public JsonNode generate(ObjectNode body) {
		String json = MAPPER.writeValueAsString(body);
		long deadline = System.nanoTime() + properties.timeout().toNanos();
		boolean invalidRetried = false;
		for (int attempt = 1;; attempt++) {
			long remaining = deadline - System.nanoTime();
			if (remaining <= 0) {
				log.error("Gemini 호출 최종 실패 attempts={} 오류=AI_TIMEOUT(전체 제한 시간 소진)", attempt - 1);
				throw new ScheduleAnalysisException("AI_TIMEOUT", TIMEOUT_MESSAGE);
			}
			ScheduleAnalysisException failure;
			boolean retryable;
			try {
				return callOnce(json, Duration.ofNanos(remaining), attempt);
			}
			catch (AttemptFailure e) {
				failure = e.failure;
				retryable = e.retryable;
			}
			if (failure.getCode().equals("AI_INVALID_RESPONSE")) {
				retryable = !invalidRetried;
				invalidRetried = true;
			}
			if (!retryable || attempt >= MAX_ATTEMPTS) {
				log.error("Gemini 호출 최종 실패 attempts={} 오류={}", attempt, failure.getCode());
				throw failure;
			}
			Duration wait = properties.retryBaseDelay().multipliedBy(attempt == 1 ? 10 : 25).dividedBy(10);
			if (deadline - System.nanoTime() <= wait.toNanos()) {
				log.error("Gemini 호출 최종 실패 attempts={} 오류={} (다시 시도할 시간이 남지 않음)", attempt, failure.getCode());
				throw failure;
			}
			sleep(wait);
		}
	}

	/** 한 번 호출한다. 실패하면 로그를 남기고 AttemptFailure(다시 시도 가능 여부 포함)를 던진다. */
	private JsonNode callOnce(String json, Duration timeout, int attempt) {
		HttpRequest request = HttpRequest.newBuilder(URI.create(properties.baseUrl() + "/v1beta/interactions"))
				.timeout(timeout)
				.header("x-goog-api-key", properties.apiKey())
				.header("Api-Revision", properties.apiRevision())
				.header("Content-Type", "application/json")
				.POST(HttpRequest.BodyPublishers.ofString(json, StandardCharsets.UTF_8))
				.build();
		HttpResponse<String> response;
		try {
			response = client.send(request, HttpResponse.BodyHandlers.ofString(StandardCharsets.UTF_8));
		}
		catch (HttpTimeoutException e) {
			log.warn("Gemini 호출 실패 attempt={} status=- 오류=시간 초과", attempt);
			throw new AttemptFailure(new ScheduleAnalysisException("AI_TIMEOUT", TIMEOUT_MESSAGE), false);
		}
		catch (IOException e) {
			log.warn("Gemini 호출 실패 attempt={} status=- 오류=I/O 오류({})", attempt, e.getClass().getSimpleName());
			throw new AttemptFailure(new ScheduleAnalysisException("AI_PROVIDER_ERROR", PROVIDER_MESSAGE), true);
		}
		catch (InterruptedException e) {
			Thread.currentThread().interrupt();
			throw new AttemptFailure(new ScheduleAnalysisException("AI_PROVIDER_ERROR", PROVIDER_MESSAGE), false);
		}
		int status = response.statusCode();
		if (status < 200 || status >= 300) {
			log.warn("Gemini 호출 실패 attempt={} status={} 오류=업체 응답 오류 body={}", attempt, status, snippet(response.body()));
			boolean transientStatus = status == 429 || status == 500 || status == 502 || status == 503 || status == 504;
			throw new AttemptFailure(new ScheduleAnalysisException("AI_PROVIDER_ERROR", PROVIDER_MESSAGE), transientStatus);
		}
		try {
			return modelJson(response.body());
		}
		catch (ScheduleAnalysisException e) {
			log.warn("Gemini 호출 실패 attempt={} status={} 오류={} body={}", attempt, status, e.getCode(), snippet(response.body()));
			// 완료되지 않은 응답(AI_PROVIDER_ERROR)은 일시적일 수 있어 다시 시도하고, 형식 오류는 generate가 1번만 다시 시도한다.
			throw new AttemptFailure(e, true);
		}
	}

	/** 응답 본문 앞 200자(줄바꿈은 공백으로)만 로그에 남긴다. 키와 요청 내용은 응답에 없다. */
	private static String snippet(String body) {
		if (body == null) {
			return "";
		}
		String flat = body.replaceAll("\\s+", " ");
		return flat.length() > LOG_BODY_MAX ? flat.substring(0, LOG_BODY_MAX) + "…" : flat;
	}

	private static void sleep(Duration wait) {
		try {
			Thread.sleep(wait.toMillis());
		}
		catch (InterruptedException e) {
			Thread.currentThread().interrupt();
			throw new ScheduleAnalysisException("AI_PROVIDER_ERROR", PROVIDER_MESSAGE);
		}
	}

	/** 한 번의 호출 실패. retryable이면 남은 횟수와 시간 안에서 다시 시도한다. */
	private static final class AttemptFailure extends RuntimeException {

		private final ScheduleAnalysisException failure;
		private final boolean retryable;

		AttemptFailure(ScheduleAnalysisException failure, boolean retryable) {
			super(null, null, false, false);
			this.failure = failure;
			this.retryable = retryable;
		}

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

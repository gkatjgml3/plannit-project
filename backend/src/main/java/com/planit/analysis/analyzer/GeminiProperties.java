package com.planit.analysis.analyzer;

import java.time.Duration;

import org.springframework.boot.context.properties.ConfigurationProperties;

/**
 * Gemini 분석기 설정(planit.ai.gemini).
 * apiKey: GEMINI_API_KEY(비밀값, 코드·로그에 남기지 않는다), model: GEMINI_MODEL, timeout: 한 번의 호출 제한 시간(GEMINI_TIMEOUT),
 * baseUrl·apiRevision: 호출 주소와 API 리비전 헤더(테스트에서 가짜 서버로 바꿀 때 쓴다).
 */
@ConfigurationProperties("planit.ai.gemini")
public record GeminiProperties(String apiKey, String model, Duration timeout, String baseUrl, String apiRevision) {

	public GeminiProperties {
		model = model == null || model.isBlank() ? "gemini-3.8-flash" : model.trim();
		timeout = timeout == null ? Duration.ofSeconds(30) : timeout;
		baseUrl = baseUrl == null || baseUrl.isBlank() ? "https://generativelanguage.googleapis.com" : baseUrl.trim();
		apiRevision = apiRevision == null || apiRevision.isBlank() ? "2026-05-20" : apiRevision.trim();
	}

	/** 키 값은 문자열로 만들 때도 드러나지 않게 가린다. */
	@Override
	public String toString() {
		return "GeminiProperties[apiKey=" + (apiKey == null || apiKey.isBlank() ? "(없음)" : "(설정됨)") + ", model=" + model
				+ ", timeout=" + timeout + ", baseUrl=" + baseUrl + ", apiRevision=" + apiRevision + "]";
	}

}

package com.planit.analysis.analyzer;

import java.time.Duration;

import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.boot.context.properties.bind.ConstructorBinding;

/**
 * Gemini 분석기 설정(planit.ai.gemini).
 * apiKey: 키 파일(사용자 폴더의 .planit/gemini.local.properties)의 planit.ai.gemini.api-key,
 * envApiKey: 환경변수 GEMINI_API_KEY. 둘 다 비밀값이며 코드·로그·문자열 표현에 남기지 않는다.
 * 키는 파일 → 환경변수 순서로 찾으며, {@link #apiKey()}는 이미 이 순서로 정한 값(파일 값이 비었으면 환경변수 값)이다.
 * model: GEMINI_MODEL, timeout: 한 번의 호출 제한 시간(GEMINI_TIMEOUT),
 * baseUrl·apiRevision: 호출 주소와 API 리비전 헤더(테스트에서 가짜 서버로 바꿀 때 쓴다).
 */
@ConfigurationProperties("planit.ai.gemini")
public record GeminiProperties(String apiKey, String model, Duration timeout, String baseUrl, String apiRevision,
		String envApiKey, Duration retryBaseDelay) {

	/** 기본 모델·제한 시간. application.yml의 기본값과 같아야 한다(테스트가 확인). 프론트 대기(최대 90초)보다 짧게 둔다. */
	public static final String DEFAULT_MODEL = "gemini-3.5-flash-lite";
	public static final Duration DEFAULT_TIMEOUT = Duration.ofSeconds(60);
	/** 일시 오류 재시도의 첫 대기. 두 번째 대기는 이것의 2.5배(기본 0.8초 → 2초). 테스트에서 짧게 줄일 수 있다. */
	public static final Duration DEFAULT_RETRY_BASE_DELAY = Duration.ofMillis(800);

	@ConstructorBinding
	public GeminiProperties {
		apiKey = isBlank(apiKey) ? (isBlank(envApiKey) ? null : envApiKey.trim()) : apiKey.trim();
		model = model == null || model.isBlank() ? DEFAULT_MODEL : model.trim();
		timeout = timeout == null ? DEFAULT_TIMEOUT : timeout;
		baseUrl = baseUrl == null || baseUrl.isBlank() ? "https://generativelanguage.googleapis.com" : baseUrl.trim();
		apiRevision = apiRevision == null || apiRevision.isBlank() ? "2026-05-20" : apiRevision.trim();
		envApiKey = null;
		retryBaseDelay = retryBaseDelay == null || retryBaseDelay.isNegative() ? DEFAULT_RETRY_BASE_DELAY : retryBaseDelay;
	}

	/** 키 하나(파일 또는 환경변수 값)로 만드는 편의 생성자. */
	public GeminiProperties(String apiKey, String model, Duration timeout, String baseUrl, String apiRevision) {
		this(apiKey, model, timeout, baseUrl, apiRevision, null, null);
	}

	/** 입력값: 없음 / 출력값: 키가 있는지 / 기능: 키 값을 드러내지 않고 설정 여부만 알려 준다. */
	public boolean hasApiKey() {
		return apiKey != null;
	}

	/** 키 값은 문자열로 만들 때도 드러나지 않게 가린다. */
	@Override
	public String toString() {
		return "GeminiProperties[apiKey=" + (hasApiKey() ? "(설정됨)" : "(없음)") + ", model=" + model + ", timeout="
				+ timeout + ", baseUrl=" + baseUrl + ", apiRevision=" + apiRevision + "]";
	}

	private static boolean isBlank(String value) {
		return value == null || value.isBlank();
	}

}

package com.planit.analysis.analyzer;

import java.util.Locale;

import org.springframework.context.annotation.Condition;
import org.springframework.context.annotation.ConditionContext;
import org.springframework.core.env.Environment;
import org.springframework.core.type.AnnotatedTypeMetadata;

/**
 * 어떤 분석기를 쓸지 정한다. planit.ai.analyzer가 fake 또는 gemini면 그대로 쓰고,
 * auto(local 프로필의 기본값)이면 Gemini 키가 있을 때(키 파일 또는 환경변수) gemini, 없으면 fake를 쓴다.
 * 값이 없으면 fake다(운영·dev 기본값). 키 값은 읽지 않고 있는지만 본다.
 */
public final class AnalyzerChoice {

	private AnalyzerChoice() {
	}

	/** 입력값: 설정 환경 / 출력값: "fake", "gemini" 또는 알 수 없는 값 그대로 / 기능: 쓸 분석기 이름을 정한다. */
	public static String choose(Environment env) {
		String mode = env.getProperty("planit.ai.analyzer", "fake").trim().toLowerCase(Locale.ROOT);
		if (!"auto".equals(mode)) {
			return mode;
		}
		return hasKey(env) ? "gemini" : "fake";
	}

	private static boolean hasKey(Environment env) {
		return notBlank(env.getProperty("planit.ai.gemini.api-key")) || notBlank(env.getProperty("planit.ai.gemini.env-api-key"));
	}

	private static boolean notBlank(String value) {
		return value != null && !value.isBlank();
	}

	/** gemini 분석기를 쓸 때만 참. */
	public static class GeminiSelected implements Condition {

		@Override
		public boolean matches(ConditionContext context, AnnotatedTypeMetadata metadata) {
			return "gemini".equals(choose(context.getEnvironment()));
		}

	}

	/** fake 분석기를 쓸 때만 참. */
	public static class FakeSelected implements Condition {

		@Override
		public boolean matches(ConditionContext context, AnnotatedTypeMetadata metadata) {
			return "fake".equals(choose(context.getEnvironment()));
		}

	}

}

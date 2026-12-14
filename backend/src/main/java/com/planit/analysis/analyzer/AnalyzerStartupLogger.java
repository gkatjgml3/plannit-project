package com.planit.analysis.analyzer;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.stereotype.Component;

/** 서버가 시작될 때 쓰는 AI 분석기를 한 줄로 남긴다. 키를 비롯한 설정 값은 남기지 않는다. */
@Component
class AnalyzerStartupLogger implements ApplicationRunner {

	private static final Logger log = LoggerFactory.getLogger(AnalyzerStartupLogger.class);

	private final ScheduleAnalyzer analyzer;

	AnalyzerStartupLogger(ScheduleAnalyzer analyzer) {
		this.analyzer = analyzer;
	}

	@Override
	public void run(ApplicationArguments args) {
		log.info("AI 분석기: {}", analyzer instanceof GeminiScheduleAnalyzer ? "gemini" : "fake");
	}

}

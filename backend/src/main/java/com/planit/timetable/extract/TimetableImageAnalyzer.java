package com.planit.timetable.extract;

/** 시간표 사진에서 시간표 초안을 읽는 분석기. 구현: GeminiTimetableAnalyzer(실제), FakeTimetableAnalyzer(고정 결과). */
public interface TimetableImageAnalyzer {

	/**
	 * 입력값: 이미지 바이트(이미 형식·크기를 검사한 것)와 형식(image/jpeg·png·webp)
	 * 출력값: 검증 전 시간표 초안
	 * 기능: 이미지를 읽어 시간표 초안을 만든다. 실패하면 ScheduleAnalysisException(AI_TIMEOUT, AI_PROVIDER_ERROR, AI_INVALID_RESPONSE).
	 */
	TimetableDraft analyze(byte[] image, String contentType);

}

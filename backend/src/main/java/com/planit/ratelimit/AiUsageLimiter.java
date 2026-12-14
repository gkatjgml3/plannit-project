package com.planit.ratelimit;

/** 사진 분석(AI 호출)을 하루에 쓸 수 있는 횟수를 세고 막는다. 일정 사진 분석과 시간표 사진 읽기가 함께 센다. */
public interface AiUsageLimiter {

	/**
	 * 입력값: 분석을 요청한 사용자 id
	 * 출력값: 없음
	 * 기능: 오늘(Asia/Seoul) 사용 횟수를 1 올린다. 사용자별 또는 전체 하루 한도를 넘으면 올리지 않고 429 AI_DAILY_LIMIT_REACHED를 던진다.
	 */
	void acquire(Long userId);

}

package com.planit.event;

import java.util.Locale;

import com.planit.common.ApiException;

/** 일정 분류. 프론트의 개인·과제·그룹·학교에 대응한다. */
public enum EventCategory {

	PERSONAL, ASSIGNMENT, GROUP, SCHOOL;

	/**
	 * 입력값: 요청의 category 문자열(없을 수 있음) / 출력값: 분류, 값이 없거나 비면 PERSONAL
	 * 기능: 대소문자를 구분하지 않고 해석한다. 모르는 값이면 400 INVALID_CATEGORY.
	 */
	public static EventCategory parse(String value) {
		if (value == null || value.isBlank()) {
			return PERSONAL;
		}
		try {
			return valueOf(value.trim().toUpperCase(Locale.ROOT));
		}
		catch (IllegalArgumentException e) {
			throw ApiException.badRequest("INVALID_CATEGORY",
					"category는 PERSONAL, ASSIGNMENT, GROUP, SCHOOL 중 하나여야 합니다.");
		}
	}

}

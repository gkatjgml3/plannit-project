package com.planit.timetable.extract;

import java.util.List;

/**
 * 분석기가 이미지에서 읽어 낸 시간표 초안. 아직 검증하지 않은 값(문자열 그대로)이라 범위 밖 값도 담을 수 있다.
 * 검증과 정리는 {@link TimetableExtractService}가 맡는다. routine 항목과 lunchTime은 읽지 못했으면 null.
 */
public record TimetableDraft(List<ClassDraft> classes, List<PeriodDraft> periodTimes, RangeDraft lunchTime,
		RoutineDraft morning, RoutineDraft cleaning, RoutineDraft homeroom, List<String> warnings) {

	/** 수업 한 칸. day는 MON~FRI 기대, period는 1~10 기대(아니면 null일 수 있음). */
	public record ClassDraft(String day, Integer period, String title, String teacher, String room, boolean uncertain) {
	}

	public record PeriodDraft(Integer period, String start, String end) {
	}

	public record RangeDraft(String start, String end) {
	}

	public record RoutineDraft(String label, String start, String end, String note) {
	}

}

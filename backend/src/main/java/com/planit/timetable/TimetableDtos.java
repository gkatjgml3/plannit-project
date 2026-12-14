package com.planit.timetable;

import java.time.Instant;
import java.util.List;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

/**
 * 시간표 요청·응답. 프론트의 state.timetable(classes), periodTimes, lunchTime, routineTimes와 같은 모양이며
 * 요일만 MON~FRI 코드로 주고받는다.
 */
public final class TimetableDtos {

	private TimetableDtos() {
	}

	/**
	 * 수업 한 칸. day: MON~FRI, period: 1~10, color: violet·blue·green·orange·pink·yellow(기본 violet). 요청의 id는 무시한다.
	 * fixedTime은 방과후처럼 교시 시간과 다른 고정 시각이 있는 수업의 시작·종료(없으면 null).
	 */
	public record ClassItem(Long id, @NotBlank String day, @NotNull Integer period, @NotBlank @Size(max = 50) String title,
			@Size(max = 50) String teacher, @Size(max = 50) String room, @Size(max = 20) String color,
			@Valid FixedTime fixedTime) {
	}

	/** 수업의 고정 시각. start·end는 HH:mm이며 start가 end보다 빨라야 한다. */
	public record FixedTime(@NotBlank String start, @NotBlank String end) {
	}

	/**
	 * 교시 시간. start·end는 HH:mm. label은 화면에 보일 이름(비우면 빈 문자열), isAfterSchool은 방과후 교시 여부(기본 false).
	 * 방과후 교시(프론트 기본은 8교시)에는 같은 요일에 과목명이 다른 수업을 여러 개 둘 수 있다.
	 */
	public record PeriodTime(@NotNull Integer period, @NotBlank String start, @NotBlank String end,
			@Size(max = 20) String label, Boolean isAfterSchool) {
	}

	/** 점심시간. start·end는 HH:mm. */
	public record LunchTime(@NotBlank String start, @NotBlank String end) {
	}

	/** 조회·청소·종례 한 줄. label은 비우면 기본 이름, start는 HH:mm, end는 비워도 되고(예: 종례), note는 메모. */
	public record RoutineTime(@Size(max = 20) String label, @NotBlank String start, String end, @Size(max = 100) String note) {
	}

	public record RoutineTimes(@Valid RoutineTime morning, @Valid RoutineTime cleaning, @Valid RoutineTime homeroom) {
	}

	/** 시간표 전체 교체 요청. 빠진 항목은 비어 있는 것으로 본다. */
	public record TimetableRequest(
			@Size(max = 100) List<@NotNull @Valid ClassItem> classes,
			@Size(max = 10) List<@NotNull @Valid PeriodTime> periodTimes,
			@Valid LunchTime lunchTime,
			@Valid RoutineTimes routineTimes) {
	}

	/** 저장된 시간표. 저장된 것이 없으면 classes·periodTimes는 빈 목록이고 lunchTime과 routineTimes의 각 항목은 null이며 updatedAt도 null이다. */
	public record TimetableResponse(List<ClassItem> classes, List<PeriodTime> periodTimes, LunchTime lunchTime,
			RoutineTimes routineTimes, Instant updatedAt) {
	}

}

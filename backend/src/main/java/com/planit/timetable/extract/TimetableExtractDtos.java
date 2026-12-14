package com.planit.timetable.extract;

import java.util.List;

/** POST /api/timetable/extract 응답. 시간표 저장 요청(PUT /api/timetable)과 같은 이름·모양을 쓰되 읽기 결과라 uncertain·warnings가 더 있다. */
public final class TimetableExtractDtos {

	private TimetableExtractDtos() {
	}

	/** 수업 한 칸. uncertain이 true면 읽은 값에 확신이 낮다는 뜻이다. */
	public record ClassResult(String day, int period, String title, String teacher, String room, boolean uncertain) {
	}

	public record PeriodResult(int period, String start, String end) {
	}

	public record RangeResult(String start, String end) {
	}

	/** 조회·청소·종례 한 줄. end·note는 없으면 빈 문자열. */
	public record RoutineResult(String label, String start, String end, String note) {
	}

	public record RoutineTimesResult(RoutineResult morning, RoutineResult cleaning, RoutineResult homeroom) {
	}

	public record ExtractResponse(List<ClassResult> classes, List<PeriodResult> periodTimes, RangeResult lunchTime,
			RoutineTimesResult routineTimes, List<String> warnings) {
	}

}

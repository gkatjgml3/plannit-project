package com.planit.timetable;

import java.time.LocalTime;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.regex.Pattern;

import com.planit.common.ApiException;
import com.planit.timetable.TimetableDtos.ClassItem;
import com.planit.timetable.TimetableDtos.FixedTime;
import com.planit.timetable.TimetableDtos.LunchTime;
import com.planit.timetable.TimetableDtos.PeriodTime;
import com.planit.timetable.TimetableDtos.RoutineTime;
import com.planit.timetable.TimetableDtos.RoutineTimes;
import com.planit.timetable.TimetableDtos.TimetableRequest;
import com.planit.timetable.TimetableDtos.TimetableResponse;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.json.JsonMapper;

/** 내 시간표 조회와 전체 교체. 저장하기 전에 요일·교시·시각을 서버가 검증한다. */
@Service
public class TimetableService {

	private static final JsonMapper MAPPER = JsonMapper.builder().build();
	private static final List<String> DAYS = List.of("MON", "TUE", "WED", "THU", "FRI");
	private static final Set<String> COLORS = Set.of("violet", "blue", "green", "orange", "pink", "yellow");
	private static final Pattern TIME = Pattern.compile("([01]\\d|2[0-3]):[0-5]\\d");
	private static final int MAX_PERIOD = 10;
	/** 프론트가 쓰는 기본 방과후 교시 번호. */
	private static final int DEFAULT_AFTER_SCHOOL_PERIOD = 8;

	private final TimetableRepository timetables;

	public TimetableService(TimetableRepository timetables) {
		this.timetables = timetables;
	}

	/** 입력값: 사용자 id / 출력값: 저장된 시간표, 없으면 빈 시간표 / 기능: 내 시간표를 돌려준다. */
	@Transactional(readOnly = true)
	public TimetableResponse get(Long userId) {
		return timetables.findById(userId).map(this::toResponse).orElseGet(TimetableService::empty);
	}

	/**
	 * 입력값: 사용자 id, 시간표 전체
	 * 출력값: 저장한 시간표
	 * 기능: 검증한 뒤 기존 시간표를 통째로 바꾼다. 같은 요일·교시에 수업이 둘이면 400 TIMETABLE_DUPLICATE_CLASS,
	 * 시작이 종료보다 늦거나 같으면 400 INVALID_TIME_RANGE, 교시 시간이 겹치면 400 TIMETABLE_PERIOD_OVERLAP.
	 */
	@Transactional
	public TimetableResponse replace(Long userId, TimetableRequest request) {
		TimetableResponse normalized = validate(request);
		String json = MAPPER.writeValueAsString(normalized);
		Timetable saved = timetables.findById(userId).map(existing -> {
			existing.replace(json);
			return existing;
		}).orElseGet(() -> new Timetable(userId, json));
		return withUpdatedAt(normalized, timetables.saveAndFlush(saved));
	}

	private TimetableResponse toResponse(Timetable timetable) {
		TimetableResponse stored = MAPPER.readValue(timetable.getContent(), TimetableResponse.class);
		// 라벨·방과후 구분이 생기기 전에 저장된 시간표도 같은 모양으로 돌려준다.
		List<PeriodTime> periods = stored.periodTimes().stream().map(p -> new PeriodTime(p.period(), p.start(), p.end(),
				blankToEmpty(p.label()), Boolean.TRUE.equals(p.isAfterSchool()))).toList();
		return withUpdatedAt(new TimetableResponse(stored.classes(), periods, stored.lunchTime(), stored.routineTimes(),
				null), timetable);
	}

	private static TimetableResponse withUpdatedAt(TimetableResponse response, Timetable timetable) {
		return new TimetableResponse(response.classes(), response.periodTimes(), response.lunchTime(),
				response.routineTimes(), timetable.getUpdatedAt());
	}

	private static TimetableResponse empty() {
		return new TimetableResponse(List.of(), List.of(), null, new RoutineTimes(null, null, null), null);
	}

	/** 입력값: 요청 / 출력값: 다듬은 시간표(요일 대문자, 공백 제거, 수업 id 1부터 다시 매김, 교시 순서 정렬). */
	private static TimetableResponse validate(TimetableRequest request) {
		List<PeriodTime> requestedPeriods = request.periodTimes() == null ? List.of() : request.periodTimes();
		// 방과후 교시: 요청에서 isAfterSchool로 표시한 교시와, 프론트 기본 방과후 교시(8교시)
		Set<Integer> afterSchoolPeriods = new HashSet<>(Set.of(DEFAULT_AFTER_SCHOOL_PERIOD));
		requestedPeriods.stream().filter(p -> Boolean.TRUE.equals(p.isAfterSchool())).forEach(p -> afterSchoolPeriods.add(p.period()));

		List<ClassItem> classes = new ArrayList<>();
		Set<String> slots = new HashSet<>();
		for (ClassItem item : request.classes() == null ? List.<ClassItem>of() : request.classes()) {
			String day = item.day().trim().toUpperCase(Locale.ROOT);
			if (!DAYS.contains(day)) {
				throw ApiException.badRequest("INVALID_DAY", "요일은 MON, TUE, WED, THU, FRI 중 하나여야 합니다: " + item.day());
			}
			if (item.period() < 1 || item.period() > MAX_PERIOD) {
				throw ApiException.badRequest("INVALID_PERIOD", "교시는 1~" + MAX_PERIOD + "이어야 합니다.");
			}
			if (item.title().isBlank()) {
				throw ApiException.badRequest("VALIDATION_FAILED", "title: 공백일 수 없습니다");
			}
			String title = item.title().trim();
			// 방과후 교시는 같은 요일에 과목명이 다른 수업을 여러 개 둘 수 있다(같은 과목명이면 중복).
			String slotKey = afterSchoolPeriods.contains(item.period())
					? day + item.period() + ":" + title.replaceAll("\\s+", " ").toLowerCase(Locale.ROOT)
					: day + item.period();
			if (!slots.add(slotKey)) {
				throw ApiException.badRequest("TIMETABLE_DUPLICATE_CLASS", day + "요일 " + item.period() + "교시에 수업이 둘 이상입니다.");
			}
			FixedTime fixedTime = null;
			if (item.fixedTime() != null) {
				requireRange(parseTime(item.fixedTime().start()), parseTime(item.fixedTime().end()), title + " 수업의 고정 시간");
				fixedTime = new FixedTime(item.fixedTime().start().trim(), item.fixedTime().end().trim());
			}
			classes.add(new ClassItem(null, day, item.period(), title, blankToEmpty(item.teacher()),
					blankToEmpty(item.room()), parseColor(item.color()), fixedTime));
		}
		classes.sort(Comparator.comparing((ClassItem c) -> DAYS.indexOf(c.day())).thenComparing(ClassItem::period));
		for (int i = 0; i < classes.size(); i++) {
			ClassItem c = classes.get(i);
			classes.set(i, new ClassItem((long) i + 1, c.day(), c.period(), c.title(), c.teacher(), c.room(), c.color(),
					c.fixedTime()));
		}

		List<PeriodTime> periods = new ArrayList<>();
		Set<Integer> periodNumbers = new HashSet<>();
		for (PeriodTime p : requestedPeriods) {
			if (p.period() < 1 || p.period() > MAX_PERIOD) {
				throw ApiException.badRequest("INVALID_PERIOD", "교시는 1~" + MAX_PERIOD + "이어야 합니다.");
			}
			if (!periodNumbers.add(p.period())) {
				throw ApiException.badRequest("TIMETABLE_DUPLICATE_PERIOD", p.period() + "교시 시간이 둘 이상입니다.");
			}
			requireRange(parseTime(p.start()), parseTime(p.end()), p.period() + "교시");
			periods.add(new PeriodTime(p.period(), p.start().trim(), p.end().trim(), blankToEmpty(p.label()),
					Boolean.TRUE.equals(p.isAfterSchool())));
		}
		periods.sort(Comparator.comparing(PeriodTime::period));
		List<PeriodTime> byStart = periods.stream().sorted(Comparator.comparing(p -> LocalTime.parse(p.start()))).toList();
		for (int i = 1; i < byStart.size(); i++) {
			if (LocalTime.parse(byStart.get(i).start()).isBefore(LocalTime.parse(byStart.get(i - 1).end()))) {
				throw ApiException.badRequest("TIMETABLE_PERIOD_OVERLAP",
						byStart.get(i - 1).period() + "교시와 " + byStart.get(i).period() + "교시 시간이 겹칩니다.");
			}
		}

		LunchTime lunch = null;
		if (request.lunchTime() != null) {
			requireRange(parseTime(request.lunchTime().start()), parseTime(request.lunchTime().end()), "점심시간");
			lunch = new LunchTime(request.lunchTime().start().trim(), request.lunchTime().end().trim());
		}

		RoutineTimes routines = request.routineTimes() == null ? new RoutineTimes(null, null, null)
				: new RoutineTimes(routine(request.routineTimes().morning(), "조회"),
						routine(request.routineTimes().cleaning(), "청소"),
						routine(request.routineTimes().homeroom(), "종례"));
		return new TimetableResponse(classes, periods, lunch, routines, null);
	}

	private static RoutineTime routine(RoutineTime routine, String defaultLabel) {
		if (routine == null) {
			return null;
		}
		LocalTime start = parseTime(routine.start());
		String end = blankToEmpty(routine.end());
		if (!end.isEmpty()) {
			requireRange(start, parseTime(end), defaultLabel);
		}
		String label = blankToEmpty(routine.label());
		return new RoutineTime(label.isEmpty() ? defaultLabel : label, routine.start().trim(), end, blankToEmpty(routine.note()));
	}

	private static void requireRange(LocalTime start, LocalTime end, String what) {
		if (!end.isAfter(start)) {
			throw ApiException.badRequest("INVALID_TIME_RANGE", what + "의 시작 시각은 종료 시각보다 빨라야 합니다.");
		}
	}

	private static LocalTime parseTime(String value) {
		String trimmed = value == null ? "" : value.trim();
		if (!TIME.matcher(trimmed).matches()) {
			throw ApiException.badRequest("INVALID_TIME", "시각은 HH:mm 형식이어야 합니다: " + value);
		}
		return LocalTime.parse(trimmed);
	}

	private static String parseColor(String color) {
		if (color == null || color.isBlank()) {
			return "violet";
		}
		String normalized = color.trim().toLowerCase(Locale.ROOT);
		if (!COLORS.contains(normalized)) {
			throw ApiException.badRequest("INVALID_COLOR", "color는 violet, blue, green, orange, pink, yellow 중 하나여야 합니다.");
		}
		return normalized;
	}

	private static String blankToEmpty(String value) {
		return value == null ? "" : value.trim();
	}

}

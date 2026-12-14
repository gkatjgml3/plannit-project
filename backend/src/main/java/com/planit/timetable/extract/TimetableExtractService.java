package com.planit.timetable.extract;

import java.time.LocalTime;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashSet;
import java.util.List;
import java.util.Set;

import com.planit.analysis.ImageTypes;
import com.planit.analysis.analyzer.ScheduleAnalysisException;
import com.planit.common.ApiException;
import com.planit.ratelimit.AiUsageLimiter;
import com.planit.timetable.extract.TimetableDraft.ClassDraft;
import com.planit.timetable.extract.TimetableDraft.PeriodDraft;
import com.planit.timetable.extract.TimetableDraft.RangeDraft;
import com.planit.timetable.extract.TimetableDraft.RoutineDraft;
import com.planit.timetable.extract.TimetableExtractDtos.ClassResult;
import com.planit.timetable.extract.TimetableExtractDtos.ExtractResponse;
import com.planit.timetable.extract.TimetableExtractDtos.PeriodResult;
import com.planit.timetable.extract.TimetableExtractDtos.RangeResult;
import com.planit.timetable.extract.TimetableExtractDtos.RoutineResult;
import com.planit.timetable.extract.TimetableExtractDtos.RoutineTimesResult;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;

/**
 * 시간표 사진 읽기. 이미지를 검사해 분석기에 넘기고, 돌아온 초안을 저장 API(PUT /api/timetable)가 받는 규칙에 맞게 걸러 낸다.
 * 시간표를 저장하지 않고, 이미지는 메모리에서만 쓰며(저장·로그 없음) 읽은 결과만 돌려준다.
 * 규칙에 맞지 않는 항목은 버리고 개수를 warnings에 남긴다. 값을 지어내서 채우지 않는다.
 */
@Service
public class TimetableExtractService {

	static final int TITLE_MAX = 50;
	private static final List<String> DAYS = List.of("MON", "TUE", "WED", "THU", "FRI");
	private static final DateTimeFormatter IN = DateTimeFormatter.ofPattern("H:mm");
	private static final DateTimeFormatter OUT = DateTimeFormatter.ofPattern("HH:mm");

	private final TimetableImageAnalyzer analyzer;
	private final long maxImageBytes;
	private final AiUsageLimiter usageLimiter;

	public TimetableExtractService(TimetableImageAnalyzer analyzer, AiUsageLimiter usageLimiter,
			@Value("${planit.analysis.max-image-bytes:10485760}") long maxImageBytes) {
		this.analyzer = analyzer;
		this.usageLimiter = usageLimiter;
		this.maxImageBytes = maxImageBytes;
	}

	/**
	 * 입력값: 요청한 사용자 id, 이미지 바이트(없으면 null)
	 * 출력값: 읽은 시간표(수업·교시 시간·점심·조회/청소/종례·경고)
	 * 기능: 형식(JPEG·PNG·WEBP)과 크기(10MB)를 검사하고 분석한 뒤 결과를 검증한다.
	 * 형식·크기 검사를 통과하면 하루 사진 분석 횟수(일정 사진 분석과 합산)를 1 센다.
	 * 오류: 400 INVALID_IMAGE, 429 AI_DAILY_LIMIT_REACHED, 504 AI_TIMEOUT, 502 AI_PROVIDER_ERROR, 502 AI_INVALID_RESPONSE
	 */
	public ExtractResponse extract(Long userId, byte[] image) {
		if (image == null || image.length == 0) {
			throw invalidImage("이미지 파일이 비어 있거나 없습니다.");
		}
		if (image.length > maxImageBytes) {
			throw invalidImage("이미지는 " + (maxImageBytes / (1024 * 1024)) + "MB 이하만 올릴 수 있습니다.");
		}
		String contentType = ImageTypes.detect(image).orElseThrow(() -> invalidImage("JPEG, PNG, WEBP 이미지만 올릴 수 있습니다."));
		usageLimiter.acquire(userId);
		TimetableDraft draft;
		try {
			draft = analyzer.analyze(image, contentType);
		}
		catch (ScheduleAnalysisException e) {
			HttpStatus status = "AI_TIMEOUT".equals(e.getCode()) ? HttpStatus.GATEWAY_TIMEOUT : HttpStatus.BAD_GATEWAY;
			throw new ApiException(status, e.getCode(), e.getMessage());
		}
		return validate(draft);
	}

	/**
	 * 입력값: 검증 전 초안 / 출력값: 정리된 응답
	 * 기능: day·period 범위, 시각 형식과 시작<종료, 같은 요일·교시 중복(앞의 것만 남김), 제목 50자 초과(자르지 않고 uncertain)를 검사한다.
	 * 통과하지 못한 항목은 버리고 개수를 경고로 남긴다. 아무것도 읽지 못했으면 안내 경고를 붙인다.
	 */
	static ExtractResponse validate(TimetableDraft draft) {
		List<String> warnings = new ArrayList<>();
		if (draft.warnings() != null) {
			draft.warnings().stream().filter(w -> w != null && !w.isBlank()).map(String::trim).forEach(warnings::add);
		}

		List<ClassResult> classes = new ArrayList<>();
		Set<String> seen = new HashSet<>();
		int dropped = 0;
		int duplicates = 0;
		for (ClassDraft c : nullSafe(draft.classes())) {
			String day = c.day() == null ? "" : c.day().trim().toUpperCase(java.util.Locale.ROOT);
			String title = c.title() == null ? "" : c.title().trim();
			if (!DAYS.contains(day) || c.period() == null || c.period() < 1 || c.period() > 10 || title.isEmpty()) {
				dropped++;
				continue;
			}
			if (!seen.add(day + c.period())) {
				duplicates++;
				continue;
			}
			String teacher = c.teacher() == null ? "" : c.teacher().trim();
			String room = c.room() == null ? "" : c.room().trim();
			boolean uncertain = c.uncertain() || title.length() > TITLE_MAX || teacher.length() > TITLE_MAX || room.length() > TITLE_MAX;
			classes.add(new ClassResult(day, c.period(), title, teacher, room, uncertain));
		}
		classes.sort(Comparator.comparingInt((ClassResult c) -> DAYS.indexOf(c.day())).thenComparingInt(ClassResult::period));
		if (duplicates > 0) {
			warnings.add("같은 요일·교시에 칸이 여러 개로 읽혀 앞의 것만 남기고 " + duplicates + "개는 뺐어요.");
		}

		List<PeriodResult> periods = new ArrayList<>();
		Set<Integer> seenPeriods = new HashSet<>();
		for (PeriodDraft p : nullSafe(draft.periodTimes())) {
			LocalTime start = time(p.start());
			LocalTime end = time(p.end());
			if (p.period() == null || p.period() < 1 || p.period() > 10 || start == null || end == null || !start.isBefore(end)
					|| !seenPeriods.add(p.period())) {
				dropped++;
				continue;
			}
			periods.add(new PeriodResult(p.period(), start.format(OUT), end.format(OUT)));
		}
		periods.sort(Comparator.comparingInt(PeriodResult::period));

		RangeResult lunch = null;
		RangeDraft lunchDraft = draft.lunchTime();
		if (lunchDraft != null && !(isBlank(lunchDraft.start()) && isBlank(lunchDraft.end()))) {
			LocalTime start = time(lunchDraft.start());
			LocalTime end = time(lunchDraft.end());
			if (start != null && end != null && start.isBefore(end)) {
				lunch = new RangeResult(start.format(OUT), end.format(OUT));
			}
			else {
				dropped++;
			}
		}

		RoutineResult morning = routine(draft.morning(), "조회");
		RoutineResult cleaning = routine(draft.cleaning(), "청소");
		RoutineResult homeroom = routine(draft.homeroom(), "종례");
		dropped += droppedRoutine(draft.morning(), morning) + droppedRoutine(draft.cleaning(), cleaning)
				+ droppedRoutine(draft.homeroom(), homeroom);

		if (dropped > 0) {
			warnings.add("읽은 결과 중 형식이 맞지 않는 항목 " + dropped + "개를 뺐어요.");
		}
		if (classes.isEmpty() && warnings.isEmpty()) {
			warnings.add("시간표를 읽지 못했어요. 표 전체가 또렷하게 나온 사진인지 확인해 주세요.");
		}
		return new ExtractResponse(classes, periods, lunch, new RoutineTimesResult(morning, cleaning, homeroom), warnings);
	}

	/** 조회·청소·종례 한 줄을 검증한다. start가 없거나 형식이 틀리면, end가 있는데 형식이 틀리거나 start 이전이면 null. */
	private static RoutineResult routine(RoutineDraft r, String defaultLabel) {
		if (r == null || isBlank(r.start())) {
			return null;
		}
		LocalTime start = time(r.start());
		if (start == null) {
			return null;
		}
		String end = "";
		if (!isBlank(r.end())) {
			LocalTime endTime = time(r.end());
			if (endTime == null || !start.isBefore(endTime)) {
				return null;
			}
			end = endTime.format(OUT);
		}
		String label = isBlank(r.label()) || r.label().trim().length() > 20 ? defaultLabel : r.label().trim();
		String note = r.note() == null ? "" : r.note().trim();
		if (note.length() > 100) {
			note = note.substring(0, 100);
		}
		return new RoutineResult(label, start.format(OUT), end, note);
	}

	/** 읽어 낸 줄이 있었는데(start가 비어 있지 않음) 검증에서 버려졌으면 1. */
	private static int droppedRoutine(RoutineDraft draft, RoutineResult result) {
		return draft != null && !isBlank(draft.start()) && result == null ? 1 : 0;
	}

	private static LocalTime time(String value) {
		if (isBlank(value)) {
			return null;
		}
		try {
			return LocalTime.parse(value.trim(), IN);
		}
		catch (RuntimeException e) {
			return null;
		}
	}

	private static boolean isBlank(String value) {
		return value == null || value.isBlank();
	}

	private static <T> List<T> nullSafe(List<T> list) {
		return list == null ? List.of() : list.stream().filter(java.util.Objects::nonNull).toList();
	}

	private static ApiException invalidImage(String message) {
		return ApiException.badRequest("INVALID_IMAGE", message);
	}

}

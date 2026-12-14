package com.planit.timetable.extract;

import java.util.ArrayList;
import java.util.Deque;
import java.util.List;
import java.util.concurrent.ConcurrentLinkedDeque;
import java.util.function.Supplier;

import com.planit.analysis.analyzer.AnalyzerChoice;
import com.planit.timetable.extract.TimetableDraft.ClassDraft;
import com.planit.timetable.extract.TimetableDraft.PeriodDraft;
import com.planit.timetable.extract.TimetableDraft.RangeDraft;
import com.planit.timetable.extract.TimetableDraft.RoutineDraft;

import org.springframework.context.annotation.Conditional;
import org.springframework.stereotype.Component;

/**
 * 개발·테스트용 가짜 시간표 분석기. 실제 AI를 호출하지 않고, 이미지와 상관없이 고정된 시간표(33개 수업)를 돌려준다.
 * 일정 분석기와 같은 규칙(AI_ANALYZER, auto)으로 fake가 골라졌을 때(키가 없을 때 포함) 등록된다.
 * 테스트는 {@link #enqueue}·{@link #enqueueFailure}로 다음 결과를 정해 둘 수 있다.
 */
@Component
@Conditional(AnalyzerChoice.FakeSelected.class)
public class FakeTimetableAnalyzer implements TimetableImageAnalyzer {

	private static final String[] DAYS = { "MON", "TUE", "WED", "THU", "FRI" };
	/** 요일별 1~7교시 과목. null은 빈 칸. 수요일 6·7교시는 한 칸으로 합쳐진 같은 제목이다. */
	private static final String[][] CLASSES = {
			{ "학급자치", "한국사", "일본어", "MC", "JAVA", "JAVA", null },
			{ "일본어", "공통영어", "한국사", "공통국어(손)", "공통국어(이)", "체육", "기술가정" },
			{ "JAVA", "JAVA", "일본어", "공통수학", "성공적인 직업생활", "동아리·멘토링", "동아리·멘토링" },
			{ "공통영어", "JAVA", "MC", "MC", "공통수학", "체육", "기술가정" },
			{ "공통국어(이)", "공통영어", "기술가정", "공통수학", "성공적인 직업생활", "한국사", null } };
	private static final String[][] PERIODS = { { "08:20", "09:10" }, { "09:20", "10:10" }, { "10:20", "11:10" },
			{ "11:20", "12:10" }, { "13:00", "13:50" }, { "14:00", "14:50" }, { "15:00", "15:50" } };

	private final Deque<Supplier<TimetableDraft>> scripted = new ConcurrentLinkedDeque<>();

	/** 다음 호출 한 번이 돌려줄 결과를 정해 둔다(테스트용). */
	public void enqueue(TimetableDraft draft) {
		scripted.add(() -> draft);
	}

	/** 다음 호출 한 번이 던질 예외를 정해 둔다(테스트용). */
	public void enqueueFailure(RuntimeException failure) {
		scripted.add(() -> {
			throw failure;
		});
	}

	@Override
	public TimetableDraft analyze(byte[] image, String contentType) {
		Supplier<TimetableDraft> next = scripted.poll();
		return next != null ? next.get() : sample();
	}

	/** 출력값: 사용자의 실제 시간표와 같은 고정 초안(수업 33개, 교시 7개, 점심, 조회·청소·종례). */
	static TimetableDraft sample() {
		List<ClassDraft> classes = new ArrayList<>();
		for (int d = 0; d < DAYS.length; d++) {
			for (int p = 0; p < CLASSES[d].length; p++) {
				if (CLASSES[d][p] != null) {
					classes.add(new ClassDraft(DAYS[d], p + 1, CLASSES[d][p], "", "", false));
				}
			}
		}
		List<PeriodDraft> periods = new ArrayList<>();
		for (int p = 0; p < PERIODS.length; p++) {
			periods.add(new PeriodDraft(p + 1, PERIODS[p][0], PERIODS[p][1]));
		}
		return new TimetableDraft(classes, periods, new RangeDraft("12:10", "13:00"),
				new RoutineDraft("조회", "08:05", "08:20", ""), new RoutineDraft("청소", "15:50", "16:00", "14:50~15:00"),
				new RoutineDraft("종례", "16:00", "", "15:00~"),
				List.of("수요일 6~7교시가 한 칸으로 합쳐져 있어요."));
	}

}

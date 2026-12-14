package com.planit.demo;

import java.time.LocalDate;
import java.time.LocalTime;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.List;

import com.planit.auth.AuthDtos.Agreements;
import com.planit.auth.AuthDtos.SignupRequest;
import com.planit.auth.AuthDtos.UserResponse;
import com.planit.auth.AuthService;
import com.planit.event.EventDtos.EventRequest;
import com.planit.event.EventDtos.EventResponse;
import com.planit.event.EventDtos.RecurrenceRequest;
import com.planit.event.EventService;
import com.planit.event.EventShareService;
import com.planit.team.TeamDtos.TeamResponse;
import com.planit.team.TeamService;
import com.planit.timetable.TimetableDtos.ClassItem;
import com.planit.timetable.TimetableDtos.LunchTime;
import com.planit.timetable.TimetableDtos.PeriodTime;
import com.planit.timetable.TimetableDtos.RoutineTime;
import com.planit.timetable.TimetableDtos.RoutineTimes;
import com.planit.timetable.TimetableDtos.TimetableRequest;
import com.planit.timetable.TimetableService;
import com.planit.user.User;
import com.planit.user.UserRepository;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.context.annotation.Profile;
import org.springframework.stereotype.Component;

/**
 * 시연용 데모 데이터 생성기. **local 프로필에서, planit.demo.enabled=true일 때만** 서버 시작 때 한 번 실행된다
 * (운영·dev 프로필에는 이 빈이 아예 만들어지지 않는다). 데모 계정이 이미 있으면 아무것도 하지 않는다.
 * 계정(아이디/비밀번호): demo / demo1234!, friend / demo1234!. 로컬 시연 전용 값이며 운영에 쓰면 안 된다.
 * 만드는 것: 2026-12-14~31의 개인 일정, 두 계정이 속한 그룹과 공유 일정·그룹 일정, demo 계정의 시간표.
 */
@Component
@Profile("local")
@ConditionalOnProperty(name = "planit.demo.enabled", havingValue = "true")
public class DemoDataSeeder implements ApplicationRunner {

	private static final Logger log = LoggerFactory.getLogger(DemoDataSeeder.class);
	static final String DEMO_USERNAME = "demo";
	static final String FRIEND_USERNAME = "friend";
	static final String DEMO_PASSWORD = "demo1234!";
	private static final ZoneOffset KST = ZoneOffset.ofHours(9);

	private final UserRepository users;
	private final AuthService authService;
	private final EventService eventService;
	private final EventShareService shareService;
	private final TeamService teamService;
	private final TimetableService timetableService;

	public DemoDataSeeder(UserRepository users, AuthService authService, EventService eventService,
			EventShareService shareService, TeamService teamService, TimetableService timetableService) {
		this.users = users;
		this.authService = authService;
		this.eventService = eventService;
		this.shareService = shareService;
		this.teamService = teamService;
		this.timetableService = timetableService;
	}

	@Override
	public void run(ApplicationArguments args) {
		seed();
	}

	/** 입력값: 없음 / 출력값: 데이터를 새로 만들었으면 true, 이미 있어서 건너뛰었으면 false / 기능: 데모 계정·일정·그룹·시간표를 만든다. */
	public boolean seed() {
		if (users.existsByUsername(DEMO_USERNAME) || users.existsByUsername(FRIEND_USERNAME)) {
			log.info("데모 계정이 이미 있어 데모 데이터를 만들지 않습니다.");
			return false;
		}
		UserResponse demo = signup(DEMO_USERNAME, "demo@demo.planit", "김데모");
		UserResponse friend = signup(FRIEND_USERNAME, "friend@demo.planit", "이친구");
		setProfile(demo.id(), "김데모");
		setProfile(friend.id(), "이친구");

		seedPersonalEvents(demo.id(), friend.id());
		timetableService.replace(demo.id(), timetable());
		log.info("데모 데이터를 만들었습니다(계정: {}, {}).", DEMO_USERNAME, FRIEND_USERNAME);
		return true;
	}

	private UserResponse signup(String username, String email, String name) {
		return authService.signup(new SignupRequest(email, DEMO_PASSWORD, name, new Agreements(true, true, true), username));
	}

	private void setProfile(Long userId, String name) {
		User user = users.findById(userId).orElseThrow();
		user.updateProfile(name, "한국고등학교", "2학년");
		users.saveAndFlush(user);
	}

	/** 입력값: 데모·친구 사용자 id / 출력값: 없음 / 기능: 개인 일정, 그룹, 공유 일정, 그룹 일정을 만든다. */
	private void seedPersonalEvents(Long demoId, Long friendId) {
		create(demoId, null, "과학 수행평가", at("12-16", "09:00"), at("12-16", "10:00"), "과학실", "실험 보고서 제출",
				"ASSIGNMENT", false, List.of("실험복", "필기구", "계산기"), null);
		create(demoId, null, "영어 발표", at("12-17", "13:00"), at("12-17", "14:00"), "3층 영어실", null,
				"ASSIGNMENT", false, List.of("발표 대본"), null);
		create(demoId, null, "PLANIT 시연 리허설", at("12-17", "16:00"), at("12-17", "17:30"), "컴퓨터실", "노트북 연결 확인",
				"PERSONAL", false, List.of("노트북", "충전기", "발표 자료"), null);
		create(demoId, null, "코딩 동아리", at("12-16", "16:30"), at("12-16", "17:30"), "동아리실", "매주 수요일",
				"GROUP", false, List.of(), new RecurrenceRequest("WEEKLY", 1, "2026-12-30", null, List.of("WE")));
		// 종일 일정은 날짜만 쓴다(종료일은 시각이 00:00이 아니면 그 날짜를 포함).
		create(demoId, null, "겨울방학식", at("12-24", null), at("12-24", null), null, null, "SCHOOL", true, List.of(), null);
		create(demoId, null, "성탄절 연휴", at("12-25", null), at("12-26", "12:00"), null, "이틀 연속 종일 일정 예시",
				"SCHOOL", true, List.of(), null);
		create(demoId, null, "연말 가족 모임", at("12-31", null), at("12-31", null), null, null, "PERSONAL", true, List.of(), null);

		TeamResponse team = teamService.create(demoId, "2학년 3반 프로젝트팀", "PLANIT 시연을 같이 준비하는 팀", "blue");
		teamService.join(friendId, team.inviteCode());
		EventResponse shared = create(demoId, null, "팀 프로젝트 발표 준비", at("12-18", "15:00"), at("12-18", "17:00"),
				"도서관 스터디룸", "그룹에 공유된 개인 일정 예시", "GROUP", false, List.of("발표 슬라이드", "시연 계정"), null);
		shareService.replace(demoId, shared.id(), List.of(team.id()));
		create(friendId, team.id(), "팀 스터디 모임", at("12-20", "14:00"), at("12-20", "16:00"), "학교 앞 카페", "그룹 일정 예시",
				"GROUP", false, List.of(), null);
	}

	private EventResponse create(Long userId, Long teamId, String title, OffsetDateTime startsAt, OffsetDateTime endsAt,
			String location, String description, String category, boolean allDay, List<String> checklist,
			RecurrenceRequest recurrence) {
		EventRequest request = new EventRequest(title, startsAt, endsAt, "Asia/Seoul", description, location, null,
				checklist, recurrence, category, allDay);
		return eventService.create(userId, teamId, request, null).event();
	}

	private static OffsetDateTime at(String monthDay, String time) {
		return OffsetDateTime.of(LocalDate.parse("2026-" + monthDay), LocalTime.parse(time == null ? "00:00" : time), KST);
	}

	/** 입력값: 프론트 state.timetable·periodTimes·lunchTime·routineTimes와 같은 내용 / 출력값: 시간표 요청. */
	private static TimetableRequest timetable() {
		String[] days = { "MON", "TUE", "WED", "THU", "FRI" };
		String[][] rows = {
				{ "학급자치", "일본어", "JAVA", "공통영어", "공통국어(이)" },
				{ "한국사", "공통영어", "JAVA", "JAVA", "공통영어" },
				{ "일본어", "한국사", "일본어", "MC", "기술가정" },
				{ "MC", "공통국어(손)", "공통수학", "MC", "공통수학" },
				{ "JAVA", "공통국어(이)", "성공적인 직업생활", "공통수학", "성공적인 직업생활" },
				{ "JAVA", "체육", "동아리 멘토링", "체육", "한국사" },
				{ null, "기술가정", "동아리 멘토링", "기술가정", null } };
		List<ClassItem> classes = new ArrayList<>();
		for (int period = 0; period < rows.length; period++) {
			for (int day = 0; day < days.length; day++) {
				if (rows[period][day] != null) {
					classes.add(new ClassItem(null, days[day], period + 1, rows[period][day], "", "", null, null));
				}
			}
		}
		List<PeriodTime> periods = List.of(
				new PeriodTime(1, "08:20", "09:10", "1교시", false), new PeriodTime(2, "09:20", "10:10", "2교시", false),
				new PeriodTime(3, "10:20", "11:10", "3교시", false), new PeriodTime(4, "11:20", "12:10", "4교시", false),
				new PeriodTime(5, "13:00", "13:50", "5교시", false), new PeriodTime(6, "14:00", "14:50", "6교시", false),
				new PeriodTime(7, "15:00", "15:50", "7교시", false), new PeriodTime(8, "16:10", "17:00", "방과후", true));
		return new TimetableRequest(classes, periods, new LunchTime("12:10", "13:00"),
				new RoutineTimes(new RoutineTime("조회", "08:05", "08:20", ""),
						new RoutineTime("청소", "15:50", "16:00", "14:50~15:00"),
						new RoutineTime("종례", "16:00", "", "15:00~")));
	}

}

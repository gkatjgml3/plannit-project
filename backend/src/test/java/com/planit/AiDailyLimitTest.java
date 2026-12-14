package com.planit;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.concurrent.atomic.AtomicReference;

import com.planit.common.ApiException;
import com.planit.ratelimit.DbAiUsageLimiter;

import org.junit.jupiter.api.Nested;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpStatus;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.transaction.PlatformTransactionManager;

/** 하루 사진 분석 횟수 제한(사용자별·전체). 날짜는 Asia/Seoul 기준이고 횟수는 DB에 남는다. */
class AiDailyLimitTest {

	/** 한도 계산 자체를 확인한다. 테스트끼리 섞이지 않도록 테스트마다 다른 먼 미래 날짜를 쓴다. */
	@Nested
	class Limiter extends ApiTestSupport {

		@Autowired
		private PlatformTransactionManager tm;

		private DbAiUsageLimiter limiter(int perUser, int total, Clock clock) {
			return new DbAiUsageLimiter(jdbc, tm, perUser, total, clock);
		}

		private DbAiUsageLimiter limiter(int perUser, int total) {
			return limiter(perUser, total, Clock.system(DbAiUsageLimiter.SEOUL));
		}

		private int count(long userId, LocalDate date) {
			Integer value = jdbc.query("select request_count from ai_usage where user_id = ? and usage_date = ?",
					rs -> rs.next() ? rs.getInt(1) : null, userId, date);
			return value == null ? 0 : value;
		}

		private void assertLimit(Runnable call, String messagePart) {
			assertThatThrownBy(call::run).isInstanceOfSatisfying(ApiException.class, e -> {
				assertThat(e.getStatus()).isEqualTo(HttpStatus.TOO_MANY_REQUESTS);
				assertThat(e.getCode()).isEqualTo("AI_DAILY_LIMIT_REACHED");
				assertThat(e.getMessage()).contains(messagePart);
			});
		}

		@Test
		void perUserLimitBlocksTheNextRequestAndOnlyThatUser() throws Exception {
			TestUser a = signupAndLogin("limita");
			TestUser b = signupAndLogin("limitb");
			LocalDate day = LocalDate.of(2031, 1, 10);
			DbAiUsageLimiter limiter = limiter(3, 0);
			for (int i = 0; i < 3; i++) {
				limiter.acquire(a.id(), day);
			}
			assertLimit(() -> limiter.acquire(a.id(), day), "3회");
			assertThat(count(a.id(), day)).isEqualTo(3);
			// 다른 사용자는 영향이 없다.
			limiter.acquire(b.id(), day);
			assertThat(count(b.id(), day)).isEqualTo(1);
		}

		@Test
		void countResetsWhenTheDateChanges() throws Exception {
			TestUser user = signupAndLogin("limitday");
			LocalDate day = LocalDate.of(2031, 2, 10);
			DbAiUsageLimiter limiter = limiter(2, 0);
			limiter.acquire(user.id(), day);
			limiter.acquire(user.id(), day);
			assertLimit(() -> limiter.acquire(user.id(), day), "2회");
			// 다음 날은 처음부터 다시 센다.
			limiter.acquire(user.id(), day.plusDays(1));
			assertThat(count(user.id(), day.plusDays(1))).isEqualTo(1);
		}

		@Test
		void dateBoundaryIsMidnightInSeoul() throws Exception {
			TestUser user = signupAndLogin("limitkst");
			// 2031-03-01 23:59:59 KST = 14:59:59Z, 한 초 뒤는 3월 2일 00:00:00 KST.
			AtomicReference<Instant> now = new AtomicReference<>(Instant.parse("2031-03-01T14:59:59Z"));
			Clock clock = new Clock() {
				@Override
				public ZoneId getZone() {
					return DbAiUsageLimiter.SEOUL;
				}

				@Override
				public Clock withZone(ZoneId zone) {
					return this;
				}

				@Override
				public Instant instant() {
					return now.get();
				}
			};
			DbAiUsageLimiter limiter = limiter(1, 0, clock);
			limiter.acquire(user.id());
			assertLimit(() -> limiter.acquire(user.id()), "1회");
			now.set(Instant.parse("2031-03-01T15:00:00Z"));
			limiter.acquire(user.id());
			assertThat(count(user.id(), LocalDate.of(2031, 3, 1))).isEqualTo(1);
			assertThat(count(user.id(), LocalDate.of(2031, 3, 2))).isEqualTo(1);
		}

		@Test
		void zeroMeansUnlimitedButStillCounts() throws Exception {
			TestUser user = signupAndLogin("limitzero");
			LocalDate day = LocalDate.of(2031, 4, 10);
			DbAiUsageLimiter limiter = limiter(0, 0);
			for (int i = 0; i < 25; i++) {
				limiter.acquire(user.id(), day);
			}
			assertThat(count(user.id(), day)).isEqualTo(25);
		}

		@Test
		void totalLimitBlocksEveryoneAndRollsBackTheUserCount() throws Exception {
			LocalDate day = LocalDate.of(2031, 5, 10);
			DbAiUsageLimiter limiter = limiter(0, 3);
			TestUser u1 = signupAndLogin("limittot1");
			TestUser u2 = signupAndLogin("limittot2");
			TestUser u3 = signupAndLogin("limittot3");
			limiter.acquire(u1.id(), day);
			limiter.acquire(u2.id(), day);
			limiter.acquire(u1.id(), day);
			assertLimit(() -> limiter.acquire(u3.id(), day), "전체");
			// 전체 한도에서 막히면 그 사용자의 횟수는 올라가지 않는다.
			assertThat(count(u3.id(), day)).isZero();
			assertThat(jdbc.queryForObject("select request_count from ai_usage_total where usage_date = ?", Integer.class, day))
					.isEqualTo(3);
			// 다음 날은 전체 횟수도 새로 센다.
			limiter.acquire(u3.id(), day.plusDays(1));
		}

		@Test
		void countsSurviveRestart() throws Exception {
			TestUser user = signupAndLogin("limitrestart");
			LocalDate day = LocalDate.of(2031, 6, 10);
			limiter(2, 0).acquire(user.id(), day);
			limiter(2, 0).acquire(user.id(), day);
			// 서버를 다시 시작한 것처럼 새 객체를 만들어도 DB의 횟수가 남아 있다.
			DbAiUsageLimiter restarted = limiter(2, 0);
			assertLimit(() -> restarted.acquire(user.id(), day), "2회");
		}

	}

	/** 실제 엔드포인트: fake 분석기에서도 세고, 일정 사진 분석과 시간표 사진 읽기가 합산된다. */
	@Nested
	@TestPropertySource(properties = { "planit.ai.daily-limit-per-user=3", "planit.ai.daily-limit-total=0" })
	class Endpoints extends ApiTestSupport {

		private static final byte[] PNG = TimetableExtractTest.IMAGE;

		private ResultActions analysis(TestUser by, byte[] bytes) throws Exception {
			return mvc.perform(multipart("/api/analyses").file(new MockMultipartFile("image", "n.png", "image/png", bytes))
					.header("Authorization", by.bearer()));
		}

		private ResultActions timetable(TestUser by, byte[] bytes) throws Exception {
			return mvc.perform(multipart("/api/timetable/extract")
					.file(new MockMultipartFile("image", "t.png", "image/png", bytes)).header("Authorization", by.bearer()));
		}

		@Test
		void analysisAndTimetableShareOneDailyCountEvenWithFakeAnalyzer() throws Exception {
			TestUser user = signupAndLogin("limitmix");
			TestUser other = signupAndLogin("limitother");
			analysis(user, PNG).andExpect(status().isAccepted());
			timetable(user, PNG).andExpect(status().isOk());
			// 잘못된 이미지는 세지 않는다.
			timetable(user, "텍스트".getBytes()).andExpect(status().isBadRequest());
			analysis(user, "텍스트".getBytes()).andExpect(status().isBadRequest());
			timetable(user, PNG).andExpect(status().isOk());

			// 셋을 모두 썼으므로 어느 쪽이든 429.
			analysis(user, PNG).andExpect(status().isTooManyRequests())
					.andExpect(jsonPath("$.code").value("AI_DAILY_LIMIT_REACHED"))
					.andExpect(jsonPath("$.message").value(org.hamcrest.Matchers.containsString("3회")));
			timetable(user, PNG).andExpect(status().isTooManyRequests())
					.andExpect(jsonPath("$.code").value("AI_DAILY_LIMIT_REACHED"));

			// 다른 사용자는 그대로 쓸 수 있다.
			timetable(other, PNG).andExpect(status().isOk());
		}

	}

}

package com.planit;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.hasItem;
import static org.hamcrest.Matchers.hasSize;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.jayway.jsonpath.JsonPath;
import com.planit.demo.DemoDataSeeder;

import org.junit.jupiter.api.Nested;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.ApplicationContext;
import org.springframework.http.MediaType;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.TestPropertySource;

class DemoDataTest {

	/** 운영(기본) 프로필과 같은 조건: planit.demo.enabled를 켜 놓아도 local 프로필이 아니면 데모 생성기가 만들어지지 않는다. */
	@Nested
	@TestPropertySource(properties = "planit.demo.enabled=true")
	class WhenNotLocalProfile extends ApiTestSupport {

		@Autowired
		private ApplicationContext context;

		@Test
		void seederDoesNotExistOutsideLocalProfile() {
			assertThat(context.getBeanNamesForType(DemoDataSeeder.class)).isEmpty();
		}

	}

	/** local 프로필이어도 설정이 꺼져 있으면(기본값) 만들어지지 않는다. */
	@Nested
	@ActiveProfiles({ "local", "test" })
	// local 프로필은 application-local.yml의 PostgreSQL 주소를 가지므로, 테스트가 내 컴퓨터의 실제 DB에 닿지 않게 메모리 DB로 덮어쓴다.
	@TestPropertySource(properties = { "planit.demo.enabled=false",
			"spring.datasource.url=jdbc:h2:mem:demo_off;MODE=PostgreSQL;DATABASE_TO_LOWER=TRUE;DEFAULT_NULL_ORDERING=HIGH;DB_CLOSE_DELAY=-1",
			"spring.datasource.username=sa", "spring.datasource.password=" })
	class WhenLocalButDisabled extends ApiTestSupport {

		@Autowired
		private ApplicationContext context;

		@Test
		void seederDoesNotExistWhenDisabled() {
			assertThat(context.getBeanNamesForType(DemoDataSeeder.class)).isEmpty();
		}

	}

	/** local 프로필에서 켜면 서버 시작 때 한 번 만들어지고, 다시 실행해도 중복되지 않는다. */
	@Nested
	@ActiveProfiles({ "local", "test" })
	// 위와 같은 이유로 메모리 DB를 쓴다(다른 테스트와 섞이지 않게 이름을 따로 둔다).
	@TestPropertySource(properties = { "planit.demo.enabled=true",
			"spring.datasource.url=jdbc:h2:mem:demo_on;MODE=PostgreSQL;DATABASE_TO_LOWER=TRUE;DEFAULT_NULL_ORDERING=HIGH;DB_CLOSE_DELAY=-1",
			"spring.datasource.username=sa", "spring.datasource.password=" })
	class WhenLocalAndEnabled extends ApiTestSupport {

		@Autowired
		private DemoDataSeeder seeder;

		private String login(String username) throws Exception {
			String json = mvc.perform(post("/api/auth/login").contentType(MediaType.APPLICATION_JSON)
					.content("{\"login\":\"%s\",\"password\":\"demo1234!\"}".formatted(username)))
					.andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
			return "Bearer " + JsonPath.read(json, "$.accessToken");
		}

		@Test
		void demoAccountsCanLoginAndSeeSeededData() throws Exception {
			String demo = login("demo");
			String friend = login("friend");

			mvc.perform(get("/api/users/me").header("Authorization", demo))
					.andExpect(jsonPath("$.username").value("demo")).andExpect(jsonPath("$.school").value("한국고등학교"));

			mvc.perform(get("/api/events").param("from", "2026-12-14").param("to", "2026-12-31")
					.header("Authorization", demo))
					.andExpect(status().isOk())
					.andExpect(jsonPath("$[*].title").value(hasItem("과학 수행평가")))
					.andExpect(jsonPath("$[*].title").value(hasItem("성탄절 연휴")))
					.andExpect(jsonPath("$[?(@.title=='코딩 동아리')]", hasSize(3)))
					.andExpect(jsonPath("$[?(@.title=='겨울방학식')].allDay").value(hasItem(true)))
					.andExpect(jsonPath("$[?(@.title=='영어 발표')].category").value(hasItem("ASSIGNMENT")))
					.andExpect(jsonPath("$[?(@.title=='과학 수행평가')].checklist[0].content").value(hasItem("실험복")));

			// 친구는 그룹에 속해 있고, 공유된 일정을 읽기 전용으로 본다.
			mvc.perform(get("/api/teams").header("Authorization", friend))
					.andExpect(jsonPath("$", hasSize(1))).andExpect(jsonPath("$[0].myRole").value("MEMBER"));
			mvc.perform(get("/api/events").param("from", "2026-12-14").param("to", "2026-12-31")
					.header("Authorization", friend))
					.andExpect(jsonPath("$[?(@.title=='팀 프로젝트 발표 준비')].sharedToMe").value(hasItem(true)))
					.andExpect(jsonPath("$[?(@.title=='팀 스터디 모임')]", hasSize(1)))
					.andExpect(jsonPath("$[?(@.title=='과학 수행평가')]", hasSize(0)));

			mvc.perform(get("/api/timetable").header("Authorization", demo))
					.andExpect(jsonPath("$.classes", hasSize(33)))
					.andExpect(jsonPath("$.periodTimes", hasSize(8)))
					.andExpect(jsonPath("$.periodTimes[7].isAfterSchool").value(true))
					.andExpect(jsonPath("$.lunchTime.start").value("12:10"))
					.andExpect(jsonPath("$.routineTimes.homeroom.note").value("15:00~"));
		}

		@Test
		void runningAgainDoesNotDuplicate() {
			long before = jdbc.queryForObject("select count(*) from events", Long.class);
			assertThat(seeder.seed()).isFalse();
			assertThat(jdbc.queryForObject("select count(*) from events", Long.class)).isEqualTo(before);
			assertThat(jdbc.queryForObject("select count(*) from users where username in ('demo','friend')", Long.class))
					.isEqualTo(2);
		}

	}

}

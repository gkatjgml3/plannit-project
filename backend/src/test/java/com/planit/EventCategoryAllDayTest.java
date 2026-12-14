package com.planit;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.util.UUID;

import com.jayway.jsonpath.JsonPath;

import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.ResultActions;

class EventCategoryAllDayTest extends ApiTestSupport {

	private ResultActions create(TestUser user, String json, String key) throws Exception {
		var request = post("/api/events").header("Authorization", user.bearer()).contentType(MediaType.APPLICATION_JSON)
				.content(json);
		if (key != null) {
			request.header("Idempotency-Key", key);
		}
		return mvc.perform(request);
	}

	private static String body(String extra) {
		return """
				{"title":"행사","startsAt":"2026-12-24T09:00:00+09:00","endsAt":"2026-12-24T10:00:00+09:00","timezone":"Asia/Seoul"%s}
				""".formatted(extra);
	}

	@Test
	void defaultsAreSharedWhenFieldsAreOmitted() throws Exception {
		TestUser user = signupAndLogin("catdefault");
		create(user, body(""), null).andExpect(status().isCreated())
				.andExpect(jsonPath("$.category").value("PERSONAL"))
				.andExpect(jsonPath("$.allDay").value(false))
				.andExpect(jsonPath("$.startsAt").value("2026-12-24T09:00:00+09:00"));
	}

	@Test
	void categoryIsStoredAndReturnedInCalendar() throws Exception {
		TestUser user = signupAndLogin("cat");
		long id = idOf(create(user, body(",\"category\":\"assignment\""), null).andExpect(status().isCreated())
				.andExpect(jsonPath("$.category").value("ASSIGNMENT")).andReturn());
		mvc.perform(get("/api/events").param("from", "2026-12-01").param("to", "2026-12-31")
				.header("Authorization", user.bearer()))
				.andExpect(jsonPath("$[0].id").value(id))
				.andExpect(jsonPath("$[0].category").value("ASSIGNMENT"));
		mvc.perform(get("/api/events/{id}", id).header("Authorization", user.bearer()))
				.andExpect(jsonPath("$.category").value("ASSIGNMENT"));
	}

	@Test
	void unknownCategoryIsRejected() throws Exception {
		TestUser user = signupAndLogin("badcat");
		create(user, body(",\"category\":\"HOBBY\""), null).andExpect(status().isBadRequest())
				.andExpect(jsonPath("$.code").value("INVALID_CATEGORY"));
	}

	@Test
	void allDayIsStoredFromStartDayMidnightToDayAfterEndDay() throws Exception {
		TestUser user = signupAndLogin("allday");
		// 시각 부분은 무시하고 날짜만 쓴다: 12/24 ~ 12/25(포함) -> 12/24 00:00 ~ 12/26 00:00
		create(user, """
				{"title":"방학","startsAt":"2026-12-24T15:30:00+09:00","endsAt":"2026-12-25T08:00:00+09:00",
				 "timezone":"Asia/Seoul","allDay":true,"category":"SCHOOL"}
				""", null).andExpect(status().isCreated())
				.andExpect(jsonPath("$.allDay").value(true))
				.andExpect(jsonPath("$.category").value("SCHOOL"))
				.andExpect(jsonPath("$.startsAt").value("2026-12-24T00:00:00+09:00"))
				.andExpect(jsonPath("$.endsAt").value("2026-12-26T00:00:00+09:00"));
	}

	@Test
	void sameInstantAllDayIsOneDay() throws Exception {
		TestUser user = signupAndLogin("alldayone");
		create(user, """
				{"title":"방학식","startsAt":"2026-12-24T00:00:00+09:00","endsAt":"2026-12-24T00:00:00+09:00",
				 "timezone":"Asia/Seoul","allDay":true}
				""", null).andExpect(status().isCreated())
				.andExpect(jsonPath("$.startsAt").value("2026-12-24T00:00:00+09:00"))
				.andExpect(jsonPath("$.endsAt").value("2026-12-25T00:00:00+09:00"));
	}

	@Test
	void resendingStoredAllDayValuesDoesNotGrowTheEvent() throws Exception {
		TestUser user = signupAndLogin("allroundtrip");
		var created = create(user, """
				{"title":"방학","startsAt":"2026-12-24T00:00:00+09:00","endsAt":"2026-12-25T10:00:00+09:00",
				 "timezone":"Asia/Seoul","allDay":true}
				""", null).andExpect(status().isCreated()).andReturn();
		String json = created.getResponse().getContentAsString();
		long id = idOf(created);
		String startsAt = JsonPath.read(json, "$.startsAt");
		String endsAt = JsonPath.read(json, "$.endsAt");
		assertThat(endsAt).isEqualTo("2026-12-26T00:00:00+09:00");
		mvc.perform(put("/api/events/{id}", id).header("Authorization", user.bearer())
				.contentType(MediaType.APPLICATION_JSON).content("""
						{"title":"방학","startsAt":"%s","endsAt":"%s","timezone":"Asia/Seoul","allDay":true,"version":0}
						""".formatted(startsAt, endsAt)))
				.andExpect(status().isOk())
				.andExpect(jsonPath("$.startsAt").value(startsAt))
				.andExpect(jsonPath("$.endsAt").value(endsAt));
	}

	@Test
	void allDayEndBeforeStartDateIsRejected() throws Exception {
		TestUser user = signupAndLogin("allbad");
		create(user, """
				{"title":"방학","startsAt":"2026-12-25T00:00:00+09:00","endsAt":"2026-12-24T09:00:00+09:00",
				 "timezone":"Asia/Seoul","allDay":true}
				""", null).andExpect(status().isBadRequest())
				.andExpect(jsonPath("$.code").value("INVALID_TIME_RANGE"));
		// 종일이 아니면 기존처럼 종료가 시작보다 늦어야 한다.
		create(user, body("").replace("T10:00:00", "T08:00:00"), null).andExpect(status().isBadRequest())
				.andExpect(jsonPath("$.code").value("INVALID_TIME_RANGE"));
	}

	@Test
	void updateChangesCategoryAndAllDay() throws Exception {
		TestUser user = signupAndLogin("catupdate");
		long id = idOf(create(user, body(",\"category\":\"GROUP\""), null).andReturn());
		mvc.perform(put("/api/events/{id}", id).header("Authorization", user.bearer())
				.contentType(MediaType.APPLICATION_JSON).content("""
						{"title":"행사","startsAt":"2026-12-24T09:00:00+09:00","endsAt":"2026-12-24T10:00:00+09:00",
						 "timezone":"Asia/Seoul","category":"SCHOOL","allDay":true,"version":0}
						"""))
				.andExpect(status().isOk())
				.andExpect(jsonPath("$.category").value("SCHOOL"))
				.andExpect(jsonPath("$.allDay").value(true))
				.andExpect(jsonPath("$.startsAt").value("2026-12-24T00:00:00+09:00"))
				.andExpect(jsonPath("$.endsAt").value("2026-12-25T00:00:00+09:00"));
	}

	@Test
	void idempotencyFingerprintIncludesCategoryAndAllDay() throws Exception {
		TestUser user = signupAndLogin("catkey");
		String key = "key-" + UUID.randomUUID();
		create(user, body(",\"category\":\"GROUP\""), key).andExpect(status().isCreated());
		// 같은 내용이면 처음 일정을 200으로 돌려준다.
		create(user, body(",\"category\":\"GROUP\""), key).andExpect(status().isOk());
		// 분류만 달라도, 종일 여부만 달라도 다른 요청이다.
		create(user, body(",\"category\":\"SCHOOL\""), key).andExpect(status().isConflict())
				.andExpect(jsonPath("$.code").value("IDEMPOTENCY_KEY_REUSED"));
		create(user, body(",\"category\":\"GROUP\",\"allDay\":true"), key).andExpect(status().isConflict())
				.andExpect(jsonPath("$.code").value("IDEMPOTENCY_KEY_REUSED"));
	}

	@Test
	void defaultRequestFingerprintIsUnchangedFromBeforeCategoryExisted() throws Exception {
		TestUser user = signupAndLogin("catlegacy");
		String key = "legacy-" + UUID.randomUUID();
		create(user, body(""), key).andExpect(status().isCreated());
		// category·allDay를 명시적으로 기본값으로 보내도 같은 요청이다.
		create(user, body(",\"category\":\"PERSONAL\",\"allDay\":false"), key).andExpect(status().isOk());
	}

}

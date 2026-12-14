package com.planit;

import static org.hamcrest.Matchers.hasSize;
import static org.hamcrest.Matchers.nullValue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.ResultActions;

class TimetableApiTest extends ApiTestSupport {

	private static final String FULL = """
			{"classes":[
			  {"day":"tue","period":1,"title":" 일본어 ","teacher":"김선생","room":"2-3","color":"blue"},
			  {"day":"MON","period":2,"title":"한국사"},
			  {"day":"MON","period":1,"title":"학급자치","color":"violet"}],
			 "periodTimes":[{"period":2,"start":"09:20","end":"10:10"},{"period":1,"start":"08:20","end":"09:10"}],
			 "lunchTime":{"start":"12:10","end":"13:00"},
			 "routineTimes":{"morning":{"label":"조회","start":"08:05","end":"08:20","note":""},
			                 "homeroom":{"start":"16:00","end":"","note":"15:00~"}}}
			""";

	private ResultActions save(TestUser by, String json) throws Exception {
		return mvc.perform(put("/api/timetable").header("Authorization", by.bearer())
				.contentType(MediaType.APPLICATION_JSON).content(json));
	}

	private static String timetable(String classes, String periods) {
		return "{\"classes\":[%s],\"periodTimes\":[%s]}".formatted(classes, periods);
	}

	@Test
	void emptyTimetableWhenNothingSaved() throws Exception {
		TestUser user = signupAndLogin("ttempty");
		mvc.perform(get("/api/timetable").header("Authorization", user.bearer()))
				.andExpect(status().isOk())
				.andExpect(jsonPath("$.classes", hasSize(0)))
				.andExpect(jsonPath("$.periodTimes", hasSize(0)))
				.andExpect(jsonPath("$.lunchTime").value(nullValue()))
				.andExpect(jsonPath("$.routineTimes.morning").value(nullValue()))
				.andExpect(jsonPath("$.updatedAt").value(nullValue()));
	}

	@Test
	void saveThenGetReturnsNormalizedTimetable() throws Exception {
		TestUser user = signupAndLogin("ttsave");
		save(user, FULL).andExpect(status().isOk())
				// 요일·교시 순으로 정렬되고 id는 1부터 다시 매겨진다.
				.andExpect(jsonPath("$.classes[0].id").value(1))
				.andExpect(jsonPath("$.classes[0].day").value("MON"))
				.andExpect(jsonPath("$.classes[0].period").value(1))
				.andExpect(jsonPath("$.classes[1].title").value("한국사"))
				.andExpect(jsonPath("$.classes[1].color").value("violet"))
				.andExpect(jsonPath("$.classes[1].teacher").value(""))
				.andExpect(jsonPath("$.classes[2].day").value("TUE"))
				.andExpect(jsonPath("$.classes[2].title").value("일본어"))
				.andExpect(jsonPath("$.periodTimes[0].period").value(1))
				.andExpect(jsonPath("$.updatedAt").exists());
		mvc.perform(get("/api/timetable").header("Authorization", user.bearer()))
				.andExpect(status().isOk())
				.andExpect(jsonPath("$.classes", hasSize(3)))
				.andExpect(jsonPath("$.classes[2].room").value("2-3"))
				.andExpect(jsonPath("$.periodTimes", hasSize(2)))
				.andExpect(jsonPath("$.lunchTime.start").value("12:10"))
				.andExpect(jsonPath("$.routineTimes.morning.label").value("조회"))
				.andExpect(jsonPath("$.routineTimes.cleaning").value(nullValue()))
				.andExpect(jsonPath("$.routineTimes.homeroom.label").value("종례"))
				.andExpect(jsonPath("$.routineTimes.homeroom.end").value(""))
				.andExpect(jsonPath("$.routineTimes.homeroom.note").value("15:00~"));
	}

	@Test
	void putReplacesWholeTimetableAndIsPerUser() throws Exception {
		TestUser user = signupAndLogin("ttreplace");
		TestUser other = signupAndLogin("ttother");
		save(user, FULL).andExpect(status().isOk());
		save(user, timetable("{\"day\":\"FRI\",\"period\":3,\"title\":\"체육\"}", ""))
				.andExpect(status().isOk());
		mvc.perform(get("/api/timetable").header("Authorization", user.bearer()))
				.andExpect(jsonPath("$.classes", hasSize(1)))
				.andExpect(jsonPath("$.classes[0].title").value("체육"))
				.andExpect(jsonPath("$.periodTimes", hasSize(0)))
				.andExpect(jsonPath("$.lunchTime").value(nullValue()));
		mvc.perform(get("/api/timetable").header("Authorization", other.bearer()))
				.andExpect(jsonPath("$.classes", hasSize(0)));
	}

	@Test
	void duplicateClassInSameSlotIsRejected() throws Exception {
		TestUser user = signupAndLogin("ttdup");
		save(user, timetable("{\"day\":\"MON\",\"period\":1,\"title\":\"가\"},{\"day\":\"mon\",\"period\":1,\"title\":\"나\"}", ""))
				.andExpect(status().isBadRequest())
				.andExpect(jsonPath("$.code").value("TIMETABLE_DUPLICATE_CLASS"));
	}

	@Test
	void invalidClassValuesAreRejected() throws Exception {
		TestUser user = signupAndLogin("ttbad");
		save(user, timetable("{\"day\":\"SAT\",\"period\":1,\"title\":\"가\"}", "")).andExpect(status().isBadRequest())
				.andExpect(jsonPath("$.code").value("INVALID_DAY"));
		save(user, timetable("{\"day\":\"MON\",\"period\":0,\"title\":\"가\"}", "")).andExpect(status().isBadRequest())
				.andExpect(jsonPath("$.code").value("INVALID_PERIOD"));
		save(user, timetable("{\"day\":\"MON\",\"period\":11,\"title\":\"가\"}", "")).andExpect(status().isBadRequest())
				.andExpect(jsonPath("$.code").value("INVALID_PERIOD"));
		save(user, timetable("{\"day\":\"MON\",\"period\":1,\"title\":\"  \"}", "")).andExpect(status().isBadRequest())
				.andExpect(jsonPath("$.code").value("VALIDATION_FAILED"));
		save(user, timetable("{\"day\":\"MON\",\"period\":1}", "")).andExpect(status().isBadRequest())
				.andExpect(jsonPath("$.code").value("VALIDATION_FAILED"));
		save(user, timetable("{\"day\":\"MON\",\"period\":1,\"title\":\"%s\"}".formatted("가".repeat(51)), ""))
				.andExpect(status().isBadRequest()).andExpect(jsonPath("$.code").value("VALIDATION_FAILED"));
		save(user, timetable("{\"day\":\"MON\",\"period\":1,\"title\":\"%s\"}".formatted("가".repeat(50)), ""))
				.andExpect(status().isOk());
		save(user, timetable("{\"day\":\"MON\",\"period\":1,\"title\":\"가\",\"color\":\"red\"}", ""))
				.andExpect(status().isBadRequest()).andExpect(jsonPath("$.code").value("INVALID_COLOR"));
	}

	@Test
	void startNotBeforeEndIsRejected() throws Exception {
		TestUser user = signupAndLogin("ttrange");
		save(user, timetable("", "{\"period\":1,\"start\":\"09:10\",\"end\":\"08:20\"}")).andExpect(status().isBadRequest())
				.andExpect(jsonPath("$.code").value("INVALID_TIME_RANGE"));
		save(user, timetable("", "{\"period\":1,\"start\":\"09:10\",\"end\":\"09:10\"}")).andExpect(status().isBadRequest())
				.andExpect(jsonPath("$.code").value("INVALID_TIME_RANGE"));
		save(user, "{\"lunchTime\":{\"start\":\"13:00\",\"end\":\"12:10\"}}").andExpect(status().isBadRequest())
				.andExpect(jsonPath("$.code").value("INVALID_TIME_RANGE"));
		save(user, "{\"routineTimes\":{\"cleaning\":{\"start\":\"16:00\",\"end\":\"15:50\"}}}")
				.andExpect(status().isBadRequest()).andExpect(jsonPath("$.code").value("INVALID_TIME_RANGE"));
	}

	@Test
	void malformedTimeIsRejected() throws Exception {
		TestUser user = signupAndLogin("ttformat");
		for (String bad : new String[] { "8:20", "25:00", "08:60", "0820", "abc" }) {
			save(user, timetable("", "{\"period\":1,\"start\":\"%s\",\"end\":\"23:00\"}".formatted(bad)))
					.andExpect(status().isBadRequest()).andExpect(jsonPath("$.code").value("INVALID_TIME"));
		}
	}

	@Test
	void overlappingPeriodsAreRejectedButTouchingOnesAreFine() throws Exception {
		TestUser user = signupAndLogin("ttoverlap");
		save(user, timetable("", "{\"period\":1,\"start\":\"08:20\",\"end\":\"09:10\"},{\"period\":2,\"start\":\"09:00\",\"end\":\"10:00\"}"))
				.andExpect(status().isBadRequest()).andExpect(jsonPath("$.code").value("TIMETABLE_PERIOD_OVERLAP"));
		// 교시 번호 순서와 시각 순서가 달라도 겹침을 잡는다.
		save(user, timetable("", "{\"period\":2,\"start\":\"08:00\",\"end\":\"09:00\"},{\"period\":1,\"start\":\"08:30\",\"end\":\"09:30\"}"))
				.andExpect(status().isBadRequest()).andExpect(jsonPath("$.code").value("TIMETABLE_PERIOD_OVERLAP"));
		save(user, timetable("", "{\"period\":1,\"start\":\"08:20\",\"end\":\"09:10\"},{\"period\":2,\"start\":\"09:10\",\"end\":\"10:00\"}"))
				.andExpect(status().isOk());
		save(user, timetable("", "{\"period\":1,\"start\":\"08:20\",\"end\":\"09:10\"},{\"period\":1,\"start\":\"09:20\",\"end\":\"10:00\"}"))
				.andExpect(status().isBadRequest()).andExpect(jsonPath("$.code").value("TIMETABLE_DUPLICATE_PERIOD"));
	}

	@Test
	void failedSaveKeepsThePreviousTimetable() throws Exception {
		TestUser user = signupAndLogin("ttkeep");
		save(user, FULL).andExpect(status().isOk());
		save(user, timetable("{\"day\":\"MON\",\"period\":1,\"title\":\"가\"},{\"day\":\"MON\",\"period\":1,\"title\":\"나\"}", ""))
				.andExpect(status().isBadRequest());
		mvc.perform(get("/api/timetable").header("Authorization", user.bearer()))
				.andExpect(jsonPath("$.classes", hasSize(3)));
	}

	@Test
	void timetableRequiresLogin() throws Exception {
		mvc.perform(get("/api/timetable")).andExpect(status().isUnauthorized());
		mvc.perform(put("/api/timetable").contentType(MediaType.APPLICATION_JSON).content("{}"))
				.andExpect(status().isUnauthorized());
	}

}

package com.planit;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.hasSize;
import static org.hamcrest.Matchers.nullValue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.nio.charset.StandardCharsets;

import com.jayway.jsonpath.JsonPath;
import com.planit.analysis.analyzer.ScheduleAnalysisException;
import com.planit.timetable.extract.FakeTimetableAnalyzer;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.web.servlet.ResultActions;

/** POST /api/timetable/extract. 테스트 환경은 가짜 분석기(fake)라서 실제 Gemini는 호출하지 않는다. */
class TimetableExtractApiTest extends ApiTestSupport {

	private static final byte[] PNG = TimetableExtractTest.IMAGE;

	@Autowired
	private FakeTimetableAnalyzer fake;

	private ResultActions upload(TestUser by, MockMultipartFile file) throws Exception {
		var request = multipart("/api/timetable/extract");
		if (file != null) {
			request.file(file);
		}
		return mvc.perform(by == null ? request : request.header("Authorization", by.bearer()));
	}

	private static MockMultipartFile image(byte[] bytes) {
		return new MockMultipartFile("image", "timetable.png", "image/png", bytes);
	}

	@Test
	void requiresLogin() throws Exception {
		upload(null, image(PNG)).andExpect(status().isUnauthorized());
	}

	@Test
	void fakeModeReturnsTheAnswerTable() throws Exception {
		TestUser user = signupAndLogin("extfake");
		String json = upload(user, image(PNG)).andExpect(status().isOk())
				.andExpect(jsonPath("$.classes", hasSize(33)))
				.andExpect(jsonPath("$.periodTimes", hasSize(7)))
				.andExpect(jsonPath("$.lunchTime.start").value("12:10"))
				.andExpect(jsonPath("$.routineTimes.morning.label").value("조회"))
				.andExpect(jsonPath("$.routineTimes.cleaning.note").value("14:50~15:00"))
				.andExpect(jsonPath("$.routineTimes.homeroom.end").value(""))
				.andExpect(jsonPath("$.warnings[0]").value("수요일 6~7교시가 한 칸으로 합쳐져 있어요."))
				.andReturn().getResponse().getContentAsString(StandardCharsets.UTF_8);

		java.util.List<String> actual = new java.util.ArrayList<>();
		int count = JsonPath.<java.util.List<?>>read(json, "$.classes").size();
		for (int i = 0; i < count; i++) {
			actual.add(JsonPath.read(json, "$.classes[%d].day".formatted(i)) + "|"
					+ JsonPath.<Integer>read(json, "$.classes[%d].period".formatted(i)) + "|"
					+ JsonPath.read(json, "$.classes[%d].title".formatted(i)));
		}
		assertThat(actual).containsExactlyElementsOf(TimetableExtractTest.expectedClasses());
	}

	@Test
	void doesNotSaveTheTimetable() throws Exception {
		TestUser user = signupAndLogin("extnosave");
		upload(user, image(PNG)).andExpect(status().isOk());
		mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get("/api/timetable")
				.header("Authorization", user.bearer()))
				.andExpect(status().isOk())
				.andExpect(jsonPath("$.classes", hasSize(0)))
				.andExpect(jsonPath("$.updatedAt").value(nullValue()));
	}

	@Test
	void invalidImageIsRejected() throws Exception {
		TestUser user = signupAndLogin("extbad");
		upload(user, image("텍스트".getBytes(StandardCharsets.UTF_8))).andExpect(status().isBadRequest())
				.andExpect(jsonPath("$.code").value("INVALID_IMAGE"));
		upload(user, image(new byte[0])).andExpect(status().isBadRequest())
				.andExpect(jsonPath("$.code").value("INVALID_IMAGE"));
		upload(user, null).andExpect(status().isBadRequest())
				.andExpect(jsonPath("$.code").value("INVALID_IMAGE"));
	}

	@Test
	void aiFailuresMapToGatewayStatuses() throws Exception {
		TestUser user = signupAndLogin("exterr");
		fake.enqueueFailure(new ScheduleAnalysisException("AI_TIMEOUT", "AI 분석 시간이 초과되었습니다. 다시 시도하세요."));
		upload(user, image(PNG)).andExpect(status().isGatewayTimeout())
				.andExpect(jsonPath("$.code").value("AI_TIMEOUT"))
				.andExpect(jsonPath("$.message").exists());
		fake.enqueueFailure(new ScheduleAnalysisException("AI_PROVIDER_ERROR", "AI 분석에 실패했습니다. 잠시 후 다시 시도하세요."));
		upload(user, image(PNG)).andExpect(status().isBadGateway())
				.andExpect(jsonPath("$.code").value("AI_PROVIDER_ERROR"));
		fake.enqueueFailure(new ScheduleAnalysisException("AI_INVALID_RESPONSE", "AI 응답을 해석하지 못했습니다. 다시 시도하세요."));
		upload(user, image(PNG)).andExpect(status().isBadGateway())
				.andExpect(jsonPath("$.code").value("AI_INVALID_RESPONSE"));
	}

}

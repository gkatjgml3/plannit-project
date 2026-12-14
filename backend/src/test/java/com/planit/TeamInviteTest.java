package com.planit;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.hasItem;
import static org.hamcrest.Matchers.hasSize;
import static org.hamcrest.Matchers.matchesPattern;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneOffset;

import com.jayway.jsonpath.JsonPath;
import com.planit.common.ApiException;
import com.planit.team.JoinAttemptLimiter;

import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.MvcResult;

class TeamInviteTest extends ApiTestSupport {

	private ResultActions createTeam(TestUser by, String json) throws Exception {
		return mvc.perform(post("/api/teams").header("Authorization", by.bearer())
				.contentType(MediaType.APPLICATION_JSON).content(json));
	}

	private ResultActions join(TestUser by, String code) throws Exception {
		return mvc.perform(post("/api/teams/join").header("Authorization", by.bearer())
				.contentType(MediaType.APPLICATION_JSON).content("{\"code\":\"%s\"}".formatted(code)));
	}

	private static String codeOf(MvcResult result) throws Exception {
		return JsonPath.read(result.getResponse().getContentAsString(), "$.inviteCode");
	}

	@Test
	void newTeamHasProfileAndUniqueInviteCode() throws Exception {
		TestUser owner = signupAndLogin("profile");
		MvcResult first = createTeam(owner, "{\"name\":\"동아리\",\"description\":\"코딩 동아리\",\"color\":\"Blue\"}")
				.andExpect(status().isCreated())
				.andExpect(jsonPath("$.description").value("코딩 동아리"))
				.andExpect(jsonPath("$.color").value("blue"))
				.andExpect(jsonPath("$.inviteCode").value(matchesPattern("PLN-[A-Z0-9]{8}")))
				.andReturn();
		MvcResult second = createTeam(owner, "{\"name\":\"스터디\"}")
				.andExpect(status().isCreated())
				.andExpect(jsonPath("$.color").value("violet"))
				.andExpect(jsonPath("$.description").doesNotExist())
				.andReturn();
		assertThat(codeOf(first)).isNotEqualTo(codeOf(second));

		mvc.perform(get("/api/teams").header("Authorization", owner.bearer()))
				.andExpect(jsonPath("$", hasSize(2)))
				.andExpect(jsonPath("$[*].inviteCode").value(hasItem(codeOf(first))));
	}

	@Test
	void invalidColorAndLongDescriptionAreRejected() throws Exception {
		TestUser owner = signupAndLogin("badprofile");
		createTeam(owner, "{\"name\":\"팀\",\"color\":\"red\"}").andExpect(status().isBadRequest())
				.andExpect(jsonPath("$.code").value("INVALID_COLOR"));
		createTeam(owner, "{\"name\":\"팀\",\"description\":\"%s\"}".formatted("가".repeat(201)))
				.andExpect(status().isBadRequest())
				.andExpect(jsonPath("$.code").value("VALIDATION_FAILED"));
		createTeam(owner, "{\"name\":\"팀\",\"description\":\"%s\"}".formatted("가".repeat(200)))
				.andExpect(status().isCreated());
	}

	@Test
	void joinWithCodeMakesRegularMember() throws Exception {
		TestUser owner = signupAndLogin("joinowner");
		TestUser joiner = signupAndLogin("joiner");
		MvcResult team = createTeam(owner, "{\"name\":\"1학년 3반\"}").andReturn();
		long teamId = idOf(team);

		// 코드는 소문자·공백이 섞여도 같은 코드로 본다.
		join(joiner, " " + codeOf(team).toLowerCase() + " ").andExpect(status().isCreated())
				.andExpect(jsonPath("$.id").value(teamId))
				.andExpect(jsonPath("$.myRole").value("MEMBER"))
				.andExpect(jsonPath("$.inviteCode").value(codeOf(team)));

		mvc.perform(get("/api/teams/{id}/members", teamId).header("Authorization", joiner.bearer()))
				.andExpect(status().isOk()).andExpect(jsonPath("$", hasSize(2)));
		mvc.perform(get("/api/teams").header("Authorization", joiner.bearer()))
				.andExpect(jsonPath("$[0].inviteCode").value(codeOf(team)));
		// 일반 팀원은 팀원을 추가할 수 없다.
		mvc.perform(post("/api/teams/{id}/members", teamId).header("Authorization", joiner.bearer())
				.contentType(MediaType.APPLICATION_JSON).content("{\"email\":\"x@test.planit\"}"))
				.andExpect(status().isForbidden()).andExpect(jsonPath("$.code").value("NOT_TEAM_OWNER"));
	}

	@Test
	void inviteCodeIsNotVisibleToNonMembers() throws Exception {
		TestUser owner = signupAndLogin("hidecode");
		TestUser outsider = signupAndLogin("hideout");
		MvcResult team = createTeam(owner, "{\"name\":\"비공개\"}").andReturn();
		mvc.perform(get("/api/teams").header("Authorization", outsider.bearer()))
				.andExpect(jsonPath("$", hasSize(0)));
		mvc.perform(get("/api/teams/{id}/members", idOf(team)).header("Authorization", outsider.bearer()))
				.andExpect(status().isForbidden());
	}

	@Test
	void unknownCodeIsNotFound() throws Exception {
		TestUser user = signupAndLogin("nocode");
		join(user, "PLN-ZZZZZZZZ").andExpect(status().isNotFound())
				.andExpect(jsonPath("$.code").value("TEAM_CODE_NOT_FOUND"));
		join(user, "아무거나").andExpect(status().isNotFound())
				.andExpect(jsonPath("$.code").value("TEAM_CODE_NOT_FOUND"));
		mvc.perform(post("/api/teams/join").header("Authorization", user.bearer())
				.contentType(MediaType.APPLICATION_JSON).content("{\"code\":\"\"}"))
				.andExpect(status().isBadRequest()).andExpect(jsonPath("$.code").value("VALIDATION_FAILED"));
	}

	@Test
	void joiningTwiceOrAsOwnerIsConflict() throws Exception {
		TestUser owner = signupAndLogin("dupowner");
		TestUser joiner = signupAndLogin("dupjoiner");
		MvcResult team = createTeam(owner, "{\"name\":\"중복\"}").andReturn();
		join(joiner, codeOf(team)).andExpect(status().isCreated());
		join(joiner, codeOf(team)).andExpect(status().isConflict())
				.andExpect(jsonPath("$.code").value("ALREADY_TEAM_MEMBER"));
		join(owner, codeOf(team)).andExpect(status().isConflict())
				.andExpect(jsonPath("$.code").value("ALREADY_TEAM_MEMBER"));
		// 팀장 권한은 그대로다.
		mvc.perform(get("/api/teams").header("Authorization", owner.bearer()))
				.andExpect(jsonPath("$[0].myRole").value("OWNER"));
	}

	@Test
	void joinRequiresLogin() throws Exception {
		mvc.perform(post("/api/teams/join").contentType(MediaType.APPLICATION_JSON).content("{\"code\":\"PLN-AAAAAAAA\"}"))
				.andExpect(status().isUnauthorized());
	}

	@Test
	void tooManyWrongCodesBlockTheUserEvenForTheRightCode() throws Exception {
		TestUser owner = signupAndLogin("bruteowner");
		TestUser guesser = signupAndLogin("guesser");
		TestUser bystander = signupAndLogin("bystander");
		MvcResult team = createTeam(owner, "{\"name\":\"무차별\"}").andReturn();

		for (int i = 0; i < 5; i++) {
			join(guesser, "PLN-WRONG" + i + "XX").andExpect(status().isNotFound());
		}
		join(guesser, "PLN-WRONG9XX").andExpect(status().isTooManyRequests())
				.andExpect(jsonPath("$.code").value("TOO_MANY_JOIN_ATTEMPTS"));
		join(guesser, codeOf(team)).andExpect(status().isTooManyRequests())
				.andExpect(jsonPath("$.code").value("TOO_MANY_JOIN_ATTEMPTS"));
		// 다른 사용자는 영향이 없다.
		join(bystander, codeOf(team)).andExpect(status().isCreated());
	}

	@Test
	void conflictsAndSuccessesDoNotCountAsWrongAttempts() throws Exception {
		TestUser owner = signupAndLogin("countowner");
		TestUser joiner = signupAndLogin("countjoiner");
		MvcResult team = createTeam(owner, "{\"name\":\"횟수\"}").andReturn();
		join(joiner, codeOf(team)).andExpect(status().isCreated());
		for (int i = 0; i < 8; i++) {
			join(joiner, codeOf(team)).andExpect(status().isConflict());
		}
	}

	@Test
	void limiterForgetsFailuresAfterTheWindow() {
		MutableClock clock = new MutableClock(Instant.parse("2026-12-01T00:00:00Z"));
		JoinAttemptLimiter limiter = new JoinAttemptLimiter(3, Duration.ofMinutes(10), clock);
		for (int i = 0; i < 3; i++) {
			limiter.checkAllowed(1L);
			limiter.recordFailure(1L);
		}
		assertThat(org.assertj.core.api.Assertions.catchThrowableOfType(ApiException.class,
				() -> limiter.checkAllowed(1L)).getCode()).isEqualTo("TOO_MANY_JOIN_ATTEMPTS");
		limiter.checkAllowed(2L);

		clock.advance(Duration.ofMinutes(11));
		limiter.checkAllowed(1L);
	}

	@Test
	void teamWithoutCodeGetsOneWhenListed() throws Exception {
		TestUser owner = signupAndLogin("legacy");
		// 초대 코드 기능 이전에 만든 팀처럼 코드가 비어 있는 팀
		jdbc.update("insert into teams (name, created_by, created_at, updated_at) values (?, ?, now(), now())",
				"옛 팀", owner.id());
		Long legacyId = jdbc.queryForObject("select id from teams where name = '옛 팀' and created_by = ?", Long.class,
				owner.id());
		jdbc.update("insert into team_members (team_id, user_id, role, joined_at) values (?, ?, 'OWNER', now())",
				legacyId, owner.id());

		mvc.perform(get("/api/teams").header("Authorization", owner.bearer()))
				.andExpect(jsonPath("$[0].inviteCode").value(matchesPattern("PLN-[A-Z0-9]{8}")))
				.andExpect(jsonPath("$[0].color").value("violet"));
		assertThat(jdbc.queryForObject("select invite_code from teams where id = ?", String.class, legacyId))
				.matches("PLN-[A-Z0-9]{8}");
	}

	/** 시간을 직접 움직이는 테스트용 시계. */
	private static final class MutableClock extends Clock {

		private Instant now;

		MutableClock(Instant start) {
			this.now = start;
		}

		void advance(Duration duration) {
			now = now.plus(duration);
		}

		@Override
		public ZoneOffset getZone() {
			return ZoneOffset.UTC;
		}

		@Override
		public Clock withZone(java.time.ZoneId zone) {
			return this;
		}

		@Override
		public Instant instant() {
			return now;
		}

	}

}

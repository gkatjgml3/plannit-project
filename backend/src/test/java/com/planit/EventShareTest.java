package com.planit;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.contains;
import static org.hamcrest.Matchers.empty;
import static org.hamcrest.Matchers.hasSize;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.util.List;

import com.jayway.jsonpath.JsonPath;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.ResultActions;

class EventShareTest extends ApiTestSupport {

	private static final String START = "2026-11-05T15:00:00+09:00";
	private static final String END = "2026-11-05T17:00:00+09:00";

	private TestUser author;
	private TestUser classmate;
	private TestUser clubmate;
	private TestUser outsider;
	private long classTeam;
	private long clubTeam;
	private long otherTeam;
	private long eventId;

	@BeforeEach
	void setUp() throws Exception {
		author = signupAndLogin("author");
		classmate = signupAndLogin("classmate");
		clubmate = signupAndLogin("clubmate");
		outsider = signupAndLogin("shareout");

		classTeam = newTeamWith(author, classmate);
		clubTeam = newTeamWith(author, clubmate);
		// author가 속하지 않은 팀
		otherTeam = newTeamWith(outsider, null);

		eventId = idOf(mvc.perform(post("/api/events").header("Authorization", author.bearer())
				.contentType(MediaType.APPLICATION_JSON).content(eventJson("수행평가 준비", START, END)))
				.andExpect(status().isCreated()).andReturn());
	}

	/** owner가 팀을 만들고, member가 있으면 초대 코드로 참여시킨다. */
	private long newTeamWith(TestUser owner, TestUser member) throws Exception {
		var created = mvc.perform(post("/api/teams").header("Authorization", owner.bearer())
				.contentType(MediaType.APPLICATION_JSON).content("{\"name\":\"팀\"}")).andReturn();
		if (member != null) {
			String code = JsonPath.read(created.getResponse().getContentAsString(), "$.inviteCode");
			mvc.perform(post("/api/teams/join").header("Authorization", member.bearer())
					.contentType(MediaType.APPLICATION_JSON).content("{\"code\":\"%s\"}".formatted(code)))
					.andExpect(status().isCreated());
		}
		return idOf(created);
	}

	private ResultActions share(TestUser by, long id, Long... teamIds) throws Exception {
		String ids = String.join(",", java.util.Arrays.stream(teamIds).map(String::valueOf).toList());
		return mvc.perform(put("/api/events/{id}/shares", id).header("Authorization", by.bearer())
				.contentType(MediaType.APPLICATION_JSON).content("{\"teamIds\":[%s]}".formatted(ids)));
	}

	private ResultActions calendar(TestUser by) throws Exception {
		return mvc.perform(get("/api/events").param("from", "2026-11-01").param("to", "2026-11-30")
				.header("Authorization", by.bearer()));
	}

	private long eventRows() {
		return jdbc.queryForObject("select count(*) from events", Long.class);
	}

	@Test
	void sharedEventAppearsReadOnlyForTeammatesOfTheSharedTeam() throws Exception {
		long before = eventRows();
		share(author, eventId, classTeam).andExpect(status().isOk()).andExpect(jsonPath("$.teamIds[0]").value(classTeam));
		// 일정을 복사하지 않는다.
		assertThat(eventRows()).isEqualTo(before);

		calendar(classmate).andExpect(status().isOk()).andExpect(jsonPath("$", hasSize(1)))
				.andExpect(jsonPath("$[0].id").value(eventId))
				.andExpect(jsonPath("$[0].title").value("수행평가 준비"))
				.andExpect(jsonPath("$[0].createdBy").value(author.id()))
				.andExpect(jsonPath("$[0].teamId").doesNotExist())
				.andExpect(jsonPath("$[0].sharedToMe").value(true))
				.andExpect(jsonPath("$[0].sharedTeamIds", contains((int) classTeam)));
		// 다른 그룹 팀원과 상관없는 사람에게는 보이지 않는다.
		calendar(clubmate).andExpect(jsonPath("$", hasSize(0)));
		calendar(outsider).andExpect(jsonPath("$", hasSize(0)));
		// 만든 사람에게는 내 일정이면서 공유 중인 그룹이 표시된다.
		calendar(author).andExpect(jsonPath("$", hasSize(1)))
				.andExpect(jsonPath("$[0].sharedToMe").value(false))
				.andExpect(jsonPath("$[0].sharedTeamIds", contains((int) classTeam)));
	}

	@Test
	void unsharedEventReportsNoSharing() throws Exception {
		calendar(author).andExpect(jsonPath("$[0].sharedToMe").value(false))
				.andExpect(jsonPath("$[0].sharedTeamIds", empty()));
		mvc.perform(get("/api/events/{id}/shares", eventId).header("Authorization", author.bearer()))
				.andExpect(status().isOk()).andExpect(jsonPath("$.teamIds", empty()));
	}

	@Test
	void oneEventCanBeSharedToSeveralTeamsAndListIsReplacedWhole() throws Exception {
		share(author, eventId, clubTeam, classTeam, classTeam).andExpect(status().isOk())
				.andExpect(jsonPath("$.teamIds", contains((int) classTeam, (int) clubTeam)));
		calendar(classmate).andExpect(jsonPath("$", hasSize(1)));
		calendar(clubmate).andExpect(jsonPath("$", hasSize(1)))
				// 공유받은 사람에게는 내가 속하지 않은 다른 그룹을 알려 주지 않는다.
				.andExpect(jsonPath("$[0].sharedTeamIds", contains((int) clubTeam)));
		mvc.perform(get("/api/events/{id}/shares", eventId).header("Authorization", author.bearer()))
				.andExpect(jsonPath("$.teamIds", contains((int) classTeam, (int) clubTeam)));

		// 통째로 바꾼다: class만 남기면 club은 빠진다.
		share(author, eventId, classTeam).andExpect(status().isOk()).andExpect(jsonPath("$.teamIds", contains((int) classTeam)));
		calendar(classmate).andExpect(jsonPath("$", hasSize(1)));
		calendar(clubmate).andExpect(jsonPath("$", hasSize(0)));

		// 빈 목록이면 공유를 푼다.
		share(author, eventId).andExpect(status().isOk()).andExpect(jsonPath("$.teamIds", empty()));
		calendar(classmate).andExpect(jsonPath("$", hasSize(0)));
		assertThat(jdbc.queryForObject("select count(*) from event_shares where event_id = ?", Long.class, eventId)).isZero();
	}

	@Test
	void cannotShareToTeamTheUserDoesNotBelongTo() throws Exception {
		share(author, eventId, classTeam).andExpect(status().isOk());
		share(author, eventId, clubTeam, otherTeam).andExpect(status().isForbidden())
				.andExpect(jsonPath("$.code").value("NOT_TEAM_MEMBER"));
		// 실패하면 아무것도 바뀌지 않는다.
		mvc.perform(get("/api/events/{id}/shares", eventId).header("Authorization", author.bearer()))
				.andExpect(jsonPath("$.teamIds", contains((int) classTeam)));
		share(author, eventId, 999999L).andExpect(status().isForbidden());
		calendar(outsider).andExpect(jsonPath("$", hasSize(0)));
	}

	@Test
	void onlyTheCreatorCanChangeOrReadShares() throws Exception {
		share(author, eventId, classTeam).andExpect(status().isOk());

		// 공유받은 사람: 볼 수는 있지만 공유·수정·삭제는 못 한다.
		share(classmate, eventId, classTeam).andExpect(status().isForbidden())
				.andExpect(jsonPath("$.code").value("NOT_EVENT_EDITOR"));
		mvc.perform(get("/api/events/{id}/shares", eventId).header("Authorization", classmate.bearer()))
				.andExpect(status().isForbidden());
		mvc.perform(put("/api/events/{id}", eventId).header("Authorization", classmate.bearer())
				.contentType(MediaType.APPLICATION_JSON).content("""
						{"title":"바꿈","startsAt":"%s","endsAt":"%s","timezone":"Asia/Seoul","version":0}
						""".formatted(START, END)))
				.andExpect(status().isForbidden()).andExpect(jsonPath("$.code").value("NOT_EVENT_EDITOR"));
		mvc.perform(delete("/api/events/{id}", eventId).header("Authorization", classmate.bearer()))
				.andExpect(status().isForbidden());
		// 공유받은 사람도 한 건 조회는 읽기 전용으로 된다.
		mvc.perform(get("/api/events/{id}", eventId).header("Authorization", classmate.bearer()))
				.andExpect(status().isOk()).andExpect(jsonPath("$.sharedToMe").value(true));

		// 상관없는 사람에게는 존재도 알려 주지 않는다.
		share(outsider, eventId, otherTeam).andExpect(status().isNotFound())
				.andExpect(jsonPath("$.code").value("EVENT_NOT_FOUND"));
		mvc.perform(get("/api/events/{id}", eventId).header("Authorization", outsider.bearer()))
				.andExpect(status().isNotFound());
	}

	@Test
	void teamEventsCannotBeShared() throws Exception {
		long teamEvent = idOf(mvc.perform(post("/api/teams/{id}/events", classTeam)
				.header("Authorization", author.bearer()).contentType(MediaType.APPLICATION_JSON)
				.content(eventJson("팀 일정", START, END))).andExpect(status().isCreated()).andReturn());
		share(author, teamEvent, clubTeam).andExpect(status().isBadRequest())
				.andExpect(jsonPath("$.code").value("TEAM_EVENT_NOT_SHAREABLE"));
	}

	@Test
	void leavingTheTeamHidesSharedEvents() throws Exception {
		share(author, eventId, classTeam).andExpect(status().isOk());
		calendar(classmate).andExpect(jsonPath("$", hasSize(1)));

		// 공유받은 사람이 팀을 떠나면 더 이상 보이지 않는다.
		mvc.perform(delete("/api/teams/{t}/members/{u}", classTeam, classmate.id())
				.header("Authorization", classmate.bearer())).andExpect(status().isNoContent());
		calendar(classmate).andExpect(jsonPath("$", hasSize(0)));
		mvc.perform(get("/api/events/{id}", eventId).header("Authorization", classmate.bearer()))
				.andExpect(status().isNotFound());
	}

	@Test
	void sharingStopsWhenTheCreatorLeavesTheTeam() throws Exception {
		TestUser member = signupAndLogin("sharer");
		long team = newTeamWith(outsider, member);
		long memberEvent = idOf(mvc.perform(post("/api/events").header("Authorization", member.bearer())
				.contentType(MediaType.APPLICATION_JSON).content(eventJson("내 일정", START, END)))
				.andExpect(status().isCreated()).andReturn());
		share(member, memberEvent, team).andExpect(status().isOk());
		calendar(outsider).andExpect(jsonPath("$", hasSize(1)));

		mvc.perform(delete("/api/teams/{t}/members/{u}", team, member.id()).header("Authorization", member.bearer()))
				.andExpect(status().isNoContent());
		calendar(outsider).andExpect(jsonPath("$", hasSize(0)));
		// 다시 들어와도 공유가 저절로 되살아나지 않는다.
		assertThat(jdbc.queryForObject("select count(*) from event_shares where event_id = ?", Long.class, memberEvent))
				.isZero();
	}

	@Test
	void deletingTheEventRemovesItFromSharedCalendars() throws Exception {
		share(author, eventId, classTeam).andExpect(status().isOk());
		mvc.perform(delete("/api/events/{id}", eventId).header("Authorization", author.bearer()))
				.andExpect(status().isNoContent());
		calendar(classmate).andExpect(jsonPath("$", hasSize(0)));
		mvc.perform(get("/api/events/{id}/shares", eventId).header("Authorization", author.bearer()))
				.andExpect(status().isNotFound());
	}

	@Test
	void recurringSharedEventExpandsForTeammates() throws Exception {
		long weekly = idOf(mvc.perform(post("/api/events").header("Authorization", author.bearer())
				.contentType(MediaType.APPLICATION_JSON).content("""
						{"title":"주간 스터디","startsAt":"2026-11-02T09:00:00+09:00","endsAt":"2026-11-02T10:00:00+09:00",
						 "timezone":"Asia/Seoul","recurrence":{"frequency":"WEEKLY","count":3}}
						"""))
				.andExpect(status().isCreated()).andReturn());
		share(author, weekly, classTeam).andExpect(status().isOk());
		List<String> titles = JsonPath.read(calendar(classmate).andReturn().getResponse().getContentAsString(),
				"$[?(@.title=='주간 스터디')].title");
		assertThat(titles).hasSize(3);
	}

	@Test
	void sharedEventStillHonorsPersonalSettings() throws Exception {
		share(author, eventId, classTeam).andExpect(status().isOk());
		// 공유받은 사람이 자기 캘린더에서만 숨길 수 있다.
		mvc.perform(put("/api/events/{id}/settings", eventId).header("Authorization", classmate.bearer())
				.contentType(MediaType.APPLICATION_JSON).content("{\"hidden\":true}"))
				.andExpect(status().isOk()).andExpect(jsonPath("$.sharedToMe").value(true));
		calendar(classmate).andExpect(jsonPath("$", hasSize(0)));
		calendar(author).andExpect(jsonPath("$", hasSize(1)));
	}

	@Test
	void shareRequestIsValidated() throws Exception {
		mvc.perform(put("/api/events/{id}/shares", eventId).header("Authorization", author.bearer())
				.contentType(MediaType.APPLICATION_JSON).content("{}"))
				.andExpect(status().isBadRequest()).andExpect(jsonPath("$.code").value("VALIDATION_FAILED"));
		mvc.perform(put("/api/events/{id}/shares", eventId).header("Authorization", author.bearer())
				.contentType(MediaType.APPLICATION_JSON).content("{\"teamIds\":[null]}"))
				.andExpect(status().isBadRequest());
		mvc.perform(put("/api/events/{id}/shares", eventId)
				.contentType(MediaType.APPLICATION_JSON).content("{\"teamIds\":[]}"))
				.andExpect(status().isUnauthorized());
	}

}

package com.planit.team;

import java.util.List;

import com.planit.common.ApiExamples;
import com.planit.common.CurrentUser;
import com.planit.event.EventController;
import com.planit.event.EventDtos.EventRequest;
import com.planit.event.EventDtos.EventResponse;
import com.planit.event.EventService;
import com.planit.team.TeamDtos.AddMemberRequest;
import com.planit.team.TeamDtos.JoinRequest;
import com.planit.team.TeamDtos.MemberResponse;
import com.planit.team.TeamDtos.TeamRequest;
import com.planit.team.TeamDtos.TeamResponse;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.media.Content;
import io.swagger.v3.oas.annotations.media.ExampleObject;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;

import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/teams")
@Tag(name = "팀", description = "반·동아리·스터디 같은 팀과 팀원, 팀 일정. 모든 팀 API는 요청자가 그 팀의 구성원인지 확인한다.")
public class TeamController {

	private static final String NOT_MEMBER = "403 NOT_TEAM_MEMBER(팀원이 아님)";

	private final TeamService teamService;
	private final EventService eventService;

	public TeamController(TeamService teamService, EventService eventService) {
		this.teamService = teamService;
		this.eventService = eventService;
	}

	@PostMapping
	@ResponseStatus(HttpStatus.CREATED)
	@Operation(summary = "팀 만들기", description = "만든 사람이 팀장(OWNER)이 된다. description(최대 200자)과 "
			+ "color(violet·blue·green·orange·pink·yellow, 기본 violet)는 선택이다. 고유한 초대 코드(inviteCode, PLN-XXXXXXXX)가 발급되며 "
			+ "팀원에게만 보인다.\n\n오류: 400 VALIDATION_FAILED, 400 INVALID_COLOR")
	@io.swagger.v3.oas.annotations.parameters.RequestBody(content = @Content(examples = @ExampleObject(value = ApiExamples.TEAM_REQUEST)))
	@ApiResponse(responseCode = "201", content = @Content(examples = @ExampleObject(value = ApiExamples.TEAM)))
	public TeamResponse create(@AuthenticationPrincipal Jwt jwt, @Valid @RequestBody TeamRequest request) {
		return teamService.create(CurrentUser.id(jwt), request.name(), request.description(), request.color());
	}

	/** 입력값: 초대 코드 / 출력값: 201과 참여한 팀 / 기능: 코드로 일반 팀원으로 참여한다. */
	@PostMapping("/join")
	@ResponseStatus(HttpStatus.CREATED)
	@Operation(summary = "초대 코드로 팀 참여", description = "코드(대소문자 무관)로 일반 팀원(MEMBER)이 되어 참여한다.\n\n"
			+ "무작정 대입 방지: 한 사용자가 10분 안에 틀린 코드를 5번 입력하면 그 사용자는 맞는 코드도 10분 동안 막힌다(429).\n\n"
			+ "오류: 400 VALIDATION_FAILED, 404 TEAM_CODE_NOT_FOUND, 409 ALREADY_TEAM_MEMBER, 429 TOO_MANY_JOIN_ATTEMPTS")
	@io.swagger.v3.oas.annotations.parameters.RequestBody(content = @Content(examples = @ExampleObject(value = ApiExamples.JOIN_REQUEST)))
	@ApiResponse(responseCode = "201", content = @Content(examples = @ExampleObject(value = ApiExamples.TEAM_JOINED)))
	@ApiResponse(responseCode = "404", description = "TEAM_CODE_NOT_FOUND", content = @Content(examples = @ExampleObject(value = """
			{"code": "TEAM_CODE_NOT_FOUND", "message": "초대 코드가 올바르지 않습니다."}""")))
	@ApiResponse(responseCode = "409", description = "ALREADY_TEAM_MEMBER", content = @Content(examples = @ExampleObject(value = """
			{"code": "ALREADY_TEAM_MEMBER", "message": "이미 이 팀의 팀원입니다."}""")))
	@ApiResponse(responseCode = "429", description = "TOO_MANY_JOIN_ATTEMPTS", content = @Content(examples = @ExampleObject(value = """
			{"code": "TOO_MANY_JOIN_ATTEMPTS", "message": "초대 코드를 너무 많이 틀렸습니다. 약 10분 뒤에 다시 시도하세요."}""")))
	public TeamResponse join(@AuthenticationPrincipal Jwt jwt, @Valid @RequestBody JoinRequest request) {
		return teamService.join(CurrentUser.id(jwt), request.code());
	}

	@GetMapping
	@Operation(summary = "내가 속한 팀 목록", description = "각 팀의 description·color·inviteCode(팀원에게만 보임)를 포함한다.")
	@ApiResponse(responseCode = "200", content = @Content(examples = @ExampleObject(value = "[" + ApiExamples.TEAM + "]")))
	public List<TeamResponse> listMine(@AuthenticationPrincipal Jwt jwt) {
		return teamService.listMine(CurrentUser.id(jwt));
	}

	@PostMapping("/{teamId}/members")
	@ResponseStatus(HttpStatus.CREATED)
	@Operation(summary = "팀원 추가", description = "팀장만 가입한 사용자를 이메일로 추가할 수 있다.\n\n오류: " + NOT_MEMBER
			+ ", 403 NOT_TEAM_OWNER, 404 USER_NOT_FOUND, 409 ALREADY_MEMBER")
	@io.swagger.v3.oas.annotations.parameters.RequestBody(content = @Content(examples = @ExampleObject(value = ApiExamples.MEMBER_REQUEST)))
	@ApiResponse(responseCode = "201", content = @Content(examples = @ExampleObject(value = ApiExamples.MEMBER)))
	@ApiResponse(responseCode = "403", content = @Content(examples = @ExampleObject(value = """
			{"code": "NOT_TEAM_OWNER", "message": "팀장만 팀원을 추가할 수 있습니다."}""")))
	public MemberResponse addMember(@AuthenticationPrincipal Jwt jwt, @PathVariable Long teamId,
			@Valid @RequestBody AddMemberRequest request) {
		return teamService.addMember(CurrentUser.id(jwt), teamId, request.email());
	}

	@GetMapping("/{teamId}/members")
	@Operation(summary = "팀원 목록", description = "오류: " + NOT_MEMBER)
	@ApiResponse(responseCode = "200", content = @Content(examples = @ExampleObject(value = "[" + ApiExamples.MEMBER + "]")))
	public List<MemberResponse> listMembers(@AuthenticationPrincipal Jwt jwt, @PathVariable Long teamId) {
		return teamService.listMembers(CurrentUser.id(jwt), teamId);
	}

	/** 입력값: 팀 id, 사용자 id / 출력값: 204 / 기능: 본인 탈퇴 또는 팀장이 팀원을 내보낸다. */
	@DeleteMapping("/{teamId}/members/{userId}")
	@ResponseStatus(HttpStatus.NO_CONTENT)
	@Operation(summary = "팀 탈퇴·내보내기", description = "본인이면 탈퇴, 다른 사람이면 팀장만 내보낼 수 있다. 팀장은 떠날 수 없다. "
			+ "떠난 사람에게 남은 그 팀 일정의 대기 알림은 취소된다.\n\n오류: " + NOT_MEMBER
			+ ", 403 NOT_TEAM_OWNER, 404 MEMBER_NOT_FOUND, 409 OWNER_CANNOT_LEAVE")
	@ApiResponse(responseCode = "204", description = "팀에서 빠짐")
	@ApiResponse(responseCode = "409", content = @Content(examples = @ExampleObject(value = """
			{"code": "OWNER_CANNOT_LEAVE", "message": "팀장은 팀을 떠나거나 내보낼 수 없습니다."}""")))
	public void removeMember(@AuthenticationPrincipal Jwt jwt, @PathVariable Long teamId, @PathVariable Long userId) {
		teamService.removeMember(CurrentUser.id(jwt), teamId, userId);
	}

	@PostMapping("/{teamId}/events")
	@Operation(summary = "팀 일정 만들기", description = "팀원이면 누구나 만들 수 있다. 원본 하나만 저장되고 팀원 캘린더에 함께 보인다. "
			+ "다른 팀원에게 변경 알림이 만들어진다. 요청 형식과 Idempotency-Key 규칙은 개인 일정 만들기와 같다.\n\n오류: "
			+ NOT_MEMBER + ", 400 VALIDATION_FAILED, 400 INVALID_TIME_RANGE, 400 INVALID_RECURRENCE, 409 IDEMPOTENCY_KEY_REUSED")
	@io.swagger.v3.oas.annotations.parameters.RequestBody(content = @Content(examples = @ExampleObject(value = ApiExamples.EVENT_REQUEST)))
	@ApiResponse(responseCode = "201", content = @Content(examples = @ExampleObject(value = ApiExamples.EVENT)))
	@ApiResponse(responseCode = "200", description = "같은 Idempotency-Key·같은 내용으로 이미 만든 일정")
	public ResponseEntity<EventResponse> createEvent(@AuthenticationPrincipal Jwt jwt, @PathVariable Long teamId,
			@Parameter(description = "같은 요청의 중복 저장을 막는 키(100자 이하)")
			@RequestHeader(value = "Idempotency-Key", required = false) String idempotencyKey,
			@Valid @RequestBody EventRequest request) {
		Long userId = CurrentUser.id(jwt);
		teamService.requireMember(teamId, userId);
		return EventController.toCreatedResponse(eventService.create(userId, teamId, request, idempotencyKey));
	}

}

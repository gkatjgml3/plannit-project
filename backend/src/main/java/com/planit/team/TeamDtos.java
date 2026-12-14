package com.planit.team;

import java.time.Instant;

import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

public final class TeamDtos {

	private TeamDtos() {
	}

	/** description(최대 200자)과 color(violet·blue·green·orange·pink·yellow, 기본 violet)는 선택이다. */
	public record TeamRequest(@NotBlank @Size(max = 100) String name, @Size(max = 200) String description,
			@Size(max = 20) String color) {
	}

	/** inviteCode는 팀원에게만 돌려준다(팀 API 응답은 모두 팀원에게만 간다). */
	public record TeamResponse(Long id, String name, String description, String color, String inviteCode,
			TeamMember.Role myRole, Instant createdAt) {
	}

	public record JoinRequest(@NotBlank @Size(max = 30) String code) {
	}

	public record AddMemberRequest(@NotBlank @Email String email) {
	}

	public record MemberResponse(Long userId, String email, String name, TeamMember.Role role, Instant joinedAt) {
	}

}

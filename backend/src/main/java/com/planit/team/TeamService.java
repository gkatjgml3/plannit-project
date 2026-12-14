package com.planit.team;

import java.security.SecureRandom;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.function.Function;
import java.util.stream.Collectors;

import com.planit.common.ApiException;
import com.planit.event.EventShareRepository;
import com.planit.notification.NotificationService;
import com.planit.team.TeamDtos.MemberResponse;
import com.planit.team.TeamDtos.TeamResponse;
import com.planit.user.User;
import com.planit.user.UserRepository;

import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class TeamService {

	private static final String DEFAULT_COLOR = "violet";
	private static final Set<String> COLORS = Set.of("violet", "blue", "green", "orange", "pink", "yellow");
	private static final String CODE_CHARS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";
	private static final SecureRandom RANDOM = new SecureRandom();

	private final TeamRepository teams;
	private final TeamMemberRepository members;
	private final UserRepository users;
	private final NotificationService notifications;
	private final EventShareRepository shares;
	private final JoinAttemptLimiter joinLimiter;

	public TeamService(TeamRepository teams, TeamMemberRepository members, UserRepository users,
			NotificationService notifications, EventShareRepository shares, JoinAttemptLimiter joinLimiter) {
		this.teams = teams;
		this.members = members;
		this.users = users;
		this.notifications = notifications;
		this.shares = shares;
		this.joinLimiter = joinLimiter;
	}

	/**
	 * 입력값: 만드는 사용자, 이름, 선택 설명·색상
	 * 출력값: 만든 팀(초대 코드 포함)
	 * 기능: 팀을 만들고 만든 사람을 팀장으로 넣는다. 색상을 빼면 violet, 모르는 색이면 400 INVALID_COLOR.
	 * 초대 코드는 PLN-과 영문 대문자·숫자 8자로 서버가 고유하게 발급한다.
	 */
	@Transactional
	public TeamResponse create(Long userId, String name, String description, String color) {
		String cleanDescription = description == null || description.isBlank() ? null : description.trim();
		Team team = teams.save(new Team(name.trim(), cleanDescription, parseColor(color), newInviteCode(), userId));
		TeamMember owner = members.save(new TeamMember(team.getId(), userId, TeamMember.Role.OWNER));
		return toResponse(team, owner.getRole());
	}

	/**
	 * 입력값: 사용자 id / 출력값: 내가 속한 팀 / 기능: 초대 코드가 없는 옛 팀은 이때 코드를 발급해 채운다.
	 */
	@Transactional
	public List<TeamResponse> listMine(Long userId) {
		List<TeamMember> memberships = members.findByIdUserId(userId);
		Map<Long, Team> teamById = teams.findAllById(memberships.stream().map(TeamMember::getTeamId).toList())
				.stream().collect(Collectors.toMap(Team::getId, Function.identity()));
		return memberships.stream()
				.map(m -> {
					Team team = teamById.get(m.getTeamId());
					if (team.getInviteCode() == null) {
						team.assignInviteCode(newInviteCode());
						teams.saveAndFlush(team);
					}
					return toResponse(team, m.getRole());
				})
				.toList();
	}

	/**
	 * 입력값: 사용자 id, 초대 코드
	 * 출력값: 참여한 팀(일반 팀원으로)
	 * 기능: 코드로 팀에 참여한다. 없는 코드면 404 TEAM_CODE_NOT_FOUND(틀린 시도로 센다), 이미 팀원이면 409 ALREADY_TEAM_MEMBER.
	 * 틀린 코드를 한 사용자가 짧은 시간에 여러 번 입력하면 429 TOO_MANY_JOIN_ATTEMPTS로 막는다.
	 * 중복 가입 경합을 잡으려고 메서드 전체를 하나의 트랜잭션으로 묶지 않는다.
	 */
	public TeamResponse join(Long userId, String code) {
		joinLimiter.checkAllowed(userId);
		Team team = teams.findByInviteCode(code.trim().toUpperCase(Locale.ROOT)).orElse(null);
		if (team == null) {
			joinLimiter.recordFailure(userId);
			throw ApiException.notFound("TEAM_CODE_NOT_FOUND", "초대 코드가 올바르지 않습니다.");
		}
		if (members.isMember(team.getId(), userId)) {
			throw ApiException.conflict("ALREADY_TEAM_MEMBER", "이미 이 팀의 팀원입니다.");
		}
		try {
			TeamMember member = members.saveAndFlush(new TeamMember(team.getId(), userId, TeamMember.Role.MEMBER));
			return toResponse(team, member.getRole());
		}
		catch (DataIntegrityViolationException e) {
			throw ApiException.conflict("ALREADY_TEAM_MEMBER", "이미 이 팀의 팀원입니다.");
		}
	}

	private static TeamResponse toResponse(Team team, TeamMember.Role role) {
		return new TeamResponse(team.getId(), team.getName(), team.getDescription(), team.getColor(),
				team.getInviteCode(), role, team.getCreatedAt());
	}

	private static String parseColor(String color) {
		if (color == null || color.isBlank()) {
			return DEFAULT_COLOR;
		}
		String normalized = color.trim().toLowerCase(Locale.ROOT);
		if (!COLORS.contains(normalized)) {
			throw ApiException.badRequest("INVALID_COLOR", "color는 violet, blue, green, orange, pink, yellow 중 하나여야 합니다.");
		}
		return normalized;
	}

	/** 출력값: 아직 쓰이지 않은 초대 코드 / 기능: PLN-과 영문 대문자·숫자 8자를 무작위로 만든다. */
	private String newInviteCode() {
		for (int attempt = 0; attempt < 10; attempt++) {
			StringBuilder code = new StringBuilder("PLN-");
			for (int i = 0; i < 8; i++) {
				code.append(CODE_CHARS.charAt(RANDOM.nextInt(CODE_CHARS.length())));
			}
			if (!teams.existsByInviteCode(code.toString())) {
				return code.toString();
			}
		}
		throw new IllegalStateException("초대 코드를 발급하지 못했습니다.");
	}

	@Transactional
	public MemberResponse addMember(Long userId, Long teamId, String email) {
		TeamMember requester = requireMember(teamId, userId);
		if (requester.getRole() != TeamMember.Role.OWNER) {
			throw ApiException.forbidden("NOT_TEAM_OWNER", "팀장만 팀원을 추가할 수 있습니다.");
		}
		User user = users.findByEmail(email.trim().toLowerCase(Locale.ROOT))
				.orElseThrow(() -> ApiException.notFound("USER_NOT_FOUND", "해당 이메일로 가입한 사용자가 없습니다."));
		if (members.isMember(teamId, user.getId())) {
			throw ApiException.conflict("ALREADY_MEMBER", "이미 팀에 속한 사용자입니다.");
		}
		TeamMember member = members.save(new TeamMember(teamId, user.getId(), TeamMember.Role.MEMBER));
		return new MemberResponse(user.getId(), user.getEmail(), user.getName(), member.getRole(), member.getJoinedAt());
	}

	@Transactional(readOnly = true)
	public List<MemberResponse> listMembers(Long userId, Long teamId) {
		requireMember(teamId, userId);
		List<TeamMember> memberships = members.findByIdTeamIdOrderByJoinedAt(teamId);
		Map<Long, User> userById = users.findAllById(memberships.stream().map(TeamMember::getUserId).toList())
				.stream().collect(Collectors.toMap(User::getId, Function.identity()));
		return memberships.stream()
				.map(m -> {
					User user = userById.get(m.getUserId());
					return new MemberResponse(user.getId(), user.getEmail(), user.getName(), m.getRole(), m.getJoinedAt());
				})
				.toList();
	}

	/**
	 * 입력값: 요청한 사용자, 팀 id, 내보낼 사용자 id
	 * 출력값: 없음
	 * 기능: 본인이면 팀을 떠나고, 다른 사람이면 팀장만 내보낼 수 있다. 팀장은 떠나거나 내보낼 수 없다.
	 * 떠난 사람에게 남아 있던 그 팀 일정의 대기 알림은 취소하고, 그 사람이 이 팀에 공유한 일정은 공유를 푼다.
	 */
	@Transactional
	public void removeMember(Long requesterId, Long teamId, Long targetUserId) {
		TeamMember requester = requireMember(teamId, requesterId);
		if (!requesterId.equals(targetUserId) && requester.getRole() != TeamMember.Role.OWNER) {
			throw ApiException.forbidden("NOT_TEAM_OWNER", "팀장만 다른 팀원을 내보낼 수 있습니다.");
		}
		TeamMember target = members.findMembership(teamId, targetUserId)
				.orElseThrow(() -> ApiException.notFound("MEMBER_NOT_FOUND", "이 팀의 구성원이 아닙니다."));
		if (target.getRole() == TeamMember.Role.OWNER) {
			throw ApiException.conflict("OWNER_CANNOT_LEAVE", "팀장은 팀을 떠나거나 내보낼 수 없습니다.");
		}
		members.delete(target);
		notifications.memberLeft(teamId, targetUserId);
		// 떠난 사람이 이 팀에 공유해 둔 일정은 더 이상 공유하지 않는다(다시 들어와도 자동으로 다시 보이지 않음).
		shares.deleteByTeamAndCreator(teamId, targetUserId);
	}

	/** 모든 팀 API는 이 검사를 먼저 통과해야 한다. */
	public TeamMember requireMember(Long teamId, Long userId) {
		return members.findMembership(teamId, userId)
				.orElseThrow(() -> ApiException.forbidden("NOT_TEAM_MEMBER", "이 팀의 구성원이 아닙니다."));
	}

}

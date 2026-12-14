package com.planit.event;

import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;
import java.util.stream.Collectors;

import com.planit.common.ApiException;
import com.planit.event.EventDtos.ShareResponse;
import com.planit.team.TeamMemberRepository;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * 개인 일정을 여러 그룹에 공유한다. 일정을 복사하지 않고 event_shares에 (일정, 그룹) 쌍만 저장한다.
 * 공유를 바꾸거나 조회할 수 있는 사람은 일정을 만든 사람뿐이고, 본인이 속한 그룹에만 공유할 수 있다.
 */
@Service
public class EventShareService {

	private final EventService eventService;
	private final EventShareRepository shares;
	private final TeamMemberRepository members;

	public EventShareService(EventService eventService, EventShareRepository shares, TeamMemberRepository members) {
		this.eventService = eventService;
		this.shares = shares;
		this.members = members;
	}

	/** 입력값: 사용자, 일정 id / 출력값: 공유 중인 그룹 id(오름차순) / 기능: 일정을 만든 사람만 조회할 수 있다. */
	@Transactional(readOnly = true)
	public ShareResponse get(Long userId, Long eventId) {
		Event event = requireShareableOwner(userId, eventId);
		return currentShares(event.getId());
	}

	/**
	 * 입력값: 사용자, 일정 id, 공유할 그룹 id 목록(비우면 공유 해제)
	 * 출력값: 바뀐 공유 목록
	 * 기능: 공유 목록을 통째로 바꾼다. 같은 id가 여러 번 있으면 하나로 본다. 내가 속하지 않은 그룹이 하나라도 있으면 아무것도 바꾸지 않는다.
	 * 이미 공유 중인 그룹은 그대로 두고 빠진 것만 지우며 새로 생긴 것만 더한다.
	 */
	@Transactional
	public ShareResponse replace(Long userId, Long eventId, List<Long> teamIds) {
		Event event = requireShareableOwner(userId, eventId);
		Set<Long> wanted = new LinkedHashSet<>(teamIds);
		for (Long teamId : wanted) {
			if (!members.isMember(teamId, userId)) {
				throw ApiException.forbidden("NOT_TEAM_MEMBER", "속하지 않은 그룹에는 공유할 수 없습니다.");
			}
		}
		List<EventShare> existing = shares.findByIdEventId(event.getId());
		Set<Long> existingIds = existing.stream().map(EventShare::getTeamId).collect(Collectors.toSet());
		shares.deleteAll(existing.stream().filter(s -> !wanted.contains(s.getTeamId())).toList());
		List<EventShare> added = new ArrayList<>();
		for (Long teamId : wanted) {
			if (!existingIds.contains(teamId)) {
				added.add(new EventShare(event.getId(), teamId));
			}
		}
		shares.saveAll(added);
		shares.flush();
		return currentShares(event.getId());
	}

	private ShareResponse currentShares(Long eventId) {
		return new ShareResponse(
				shares.findByIdEventId(eventId).stream().map(EventShare::getTeamId).sorted().toList());
	}

	/** 볼 수 없는 일정은 404, 만든 사람이 아니면 403, 팀 일정이면 400이다. */
	private Event requireShareableOwner(Long userId, Long eventId) {
		Event event = eventService.findVisible(userId, eventId);
		if (!event.getCreatedBy().equals(userId)) {
			throw ApiException.forbidden("NOT_EVENT_EDITOR", "일정을 만든 사람만 공유를 바꿀 수 있습니다.");
		}
		if (event.isTeamEvent()) {
			throw ApiException.badRequest("TEAM_EVENT_NOT_SHAREABLE", "팀 일정은 이미 팀원에게 보이므로 따로 공유할 수 없습니다.");
		}
		return event;
	}

}

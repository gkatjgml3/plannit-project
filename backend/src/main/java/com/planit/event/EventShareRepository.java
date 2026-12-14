package com.planit.event;

import java.util.Collection;
import java.util.List;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface EventShareRepository extends JpaRepository<EventShare, EventShare.Id> {

	List<EventShare> findByIdEventId(Long eventId);

	List<EventShare> findByIdEventIdIn(Collection<Long> eventIds);

	/** 그 일정이 사용자가 지금 속한 팀 중 하나에 공유되어 있는지. 팀을 떠났다면 false다. */
	@Query("""
			select count(s) > 0 from EventShare s
			where s.id.eventId = :eventId
			  and s.id.teamId in (select m.id.teamId from TeamMember m where m.id.userId = :userId)
			""")
	boolean isSharedToMember(@Param("eventId") Long eventId, @Param("userId") Long userId);

	/** 사용자가 팀을 떠날 때, 그 사용자가 만든 일정의 그 팀 공유를 모두 지운다. */
	@Modifying
	@Query("""
			delete from EventShare s
			where s.id.teamId = :teamId
			  and s.id.eventId in (select e.id from Event e where e.createdBy = :userId)
			""")
	int deleteByTeamAndCreator(@Param("teamId") Long teamId, @Param("userId") Long userId);

}

package com.planit.event;

import java.io.Serializable;
import java.time.Instant;

import jakarta.persistence.Column;
import jakarta.persistence.Embeddable;
import jakarta.persistence.EmbeddedId;
import jakarta.persistence.Entity;
import jakarta.persistence.PrePersist;
import jakarta.persistence.Table;

/** 개인 일정 하나를 그룹 하나에 공유한다는 연결. 일정을 복사하지 않는다. */
@Entity
@Table(name = "event_shares")
public class EventShare {

	@Embeddable
	public record Id(@Column(name = "event_id") Long eventId, @Column(name = "team_id") Long teamId)
			implements Serializable {
	}

	@EmbeddedId
	private Id id;

	@Column(name = "created_at", nullable = false)
	private Instant createdAt;

	protected EventShare() {
	}

	public EventShare(Long eventId, Long teamId) {
		this.id = new Id(eventId, teamId);
	}

	@PrePersist
	void onCreate() {
		createdAt = Instant.now();
	}

	public Long getEventId() {
		return id.eventId();
	}

	public Long getTeamId() {
		return id.teamId();
	}

}

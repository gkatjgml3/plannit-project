package com.planit.team;

import java.time.Instant;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.PrePersist;
import jakarta.persistence.PreUpdate;
import jakarta.persistence.Table;

@Entity
@Table(name = "teams")
public class Team {

	@Id
	@GeneratedValue(strategy = GenerationType.IDENTITY)
	private Long id;

	@Column(nullable = false, length = 100)
	private String name;

	@Column(length = 200)
	private String description;

	/** violet·blue·green·orange·pink·yellow 중 하나. */
	@Column(nullable = false, length = 10)
	private String color = "violet";

	/** 팀원에게만 보여 주는 초대 코드(PLN-XXXXXXXX). 이 기능 이전에 만든 팀은 처음 조회될 때 채운다. */
	@Column(name = "invite_code", length = 12, unique = true)
	private String inviteCode;

	@Column(name = "created_by", nullable = false)
	private Long createdBy;

	@Column(name = "created_at", nullable = false)
	private Instant createdAt;

	@Column(name = "updated_at", nullable = false)
	private Instant updatedAt;

	protected Team() {
	}

	public Team(String name, String description, String color, String inviteCode, Long createdBy) {
		this.name = name;
		this.description = description;
		this.color = color;
		this.inviteCode = inviteCode;
		this.createdBy = createdBy;
	}

	public void assignInviteCode(String inviteCode) {
		this.inviteCode = inviteCode;
	}

	@PrePersist
	void onCreate() {
		createdAt = Instant.now();
		updatedAt = createdAt;
	}

	@PreUpdate
	void onUpdate() {
		updatedAt = Instant.now();
	}

	public Long getId() {
		return id;
	}

	public String getName() {
		return name;
	}

	public String getDescription() {
		return description;
	}

	public String getColor() {
		return color;
	}

	public String getInviteCode() {
		return inviteCode;
	}

	public Long getCreatedBy() {
		return createdBy;
	}

	public Instant getCreatedAt() {
		return createdAt;
	}

}

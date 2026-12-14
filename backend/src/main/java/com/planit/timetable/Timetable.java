package com.planit.timetable;

import java.time.Instant;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

/** 사용자 한 명의 시간표. 검증한 내용을 JSON 문자열로 저장한다. */
@Entity
@Table(name = "timetables")
public class Timetable {

	@Id
	@Column(name = "user_id")
	private Long userId;

	@Column(nullable = false, length = 32000)
	private String content;

	@Column(name = "updated_at", nullable = false)
	private Instant updatedAt;

	protected Timetable() {
	}

	public Timetable(Long userId, String content) {
		this.userId = userId;
		replace(content);
	}

	public void replace(String content) {
		this.content = content;
		this.updatedAt = Instant.now();
	}

	public String getContent() {
		return content;
	}

	public Instant getUpdatedAt() {
		return updatedAt;
	}

}

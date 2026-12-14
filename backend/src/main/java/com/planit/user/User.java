package com.planit.user;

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
@Table(name = "users")
public class User {

	@Id
	@GeneratedValue(strategy = GenerationType.IDENTITY)
	private Long id;

	@Column(nullable = false, unique = true)
	private String email;

	@Column(name = "password_hash", nullable = false)
	private String passwordHash;

	@Column(nullable = false, length = 100)
	private String name;

	/** 로그인 아이디. 소문자로 저장하며 없을 수 있다(아이디 기능 이전 사용자). */
	@Column(length = 20, unique = true)
	private String username;

	@Column(length = 50)
	private String school;

	@Column(length = 10)
	private String grade;

	/** 서비스 이용약관·개인정보 처리방침에 동의한 시각. 동의 정보 없이 가입했으면 null. */
	@Column(name = "terms_agreed_at")
	private Instant termsAgreedAt;

	@Column(name = "notification_agreed", nullable = false)
	private boolean notificationAgreed;

	@Column(name = "created_at", nullable = false)
	private Instant createdAt;

	@Column(name = "updated_at", nullable = false)
	private Instant updatedAt;

	protected User() {
	}

	public User(String email, String passwordHash, String name) {
		this.email = email;
		this.passwordHash = passwordHash;
		this.name = name;
	}

	/** 입력값: 아이디(소문자, 없으면 null) / 출력값: 없음 / 기능: 가입할 때 아이디를 정한다. */
	public void assignUsername(String username) {
		this.username = username;
	}

	/** 입력값: 이름, 학교, 학년(없으면 null) / 출력값: 없음 / 기능: 프로필을 바꾼다. */
	public void updateProfile(String name, String school, String grade) {
		this.name = name;
		this.school = school;
		this.grade = grade;
	}

	/** 입력값: 알림 수신 동의 여부 / 출력값: 없음 / 기능: 지금 시각을 약관 동의 시각으로 기록한다. */
	public void agreeToTerms(boolean notificationAgreed) {
		this.termsAgreedAt = Instant.now();
		this.notificationAgreed = notificationAgreed;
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

	public String getEmail() {
		return email;
	}

	public String getPasswordHash() {
		return passwordHash;
	}

	public String getName() {
		return name;
	}

	public String getUsername() {
		return username;
	}

	public String getSchool() {
		return school;
	}

	public String getGrade() {
		return grade;
	}

	public Instant getTermsAgreedAt() {
		return termsAgreedAt;
	}

	public boolean isNotificationAgreed() {
		return notificationAgreed;
	}

}

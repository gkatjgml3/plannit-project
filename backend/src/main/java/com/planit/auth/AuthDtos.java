package com.planit.auth;

import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

public final class AuthDtos {

	private AuthDtos() {
	}

	public record SignupRequest(
			@NotBlank @Email @Size(max = 255) String email,
			@NotBlank @Size(min = 8, max = 100) String password,
			@Size(max = 100) String name,
			Agreements agreements,
			@Size(max = 30) String username) {
	}

	/** 약관 동의. service(이용약관)와 privacy(개인정보)는 필수 동의, notification(알림 수신)은 선택 동의. */
	public record Agreements(Boolean service, Boolean privacy, Boolean notification) {
	}

	/**
	 * 로그인 요청. 아이디나 이메일을 login(아이디·이메일 겸용), username, email 중 하나에 담아 보낸다.
	 * 여러 개를 보내면 login, username, email 순으로 처음 값이 있는 것을 쓴다. @가 있으면 이메일, 없으면 아이디로 본다.
	 */
	public record LoginRequest(@Size(max = 255) String login, @Size(max = 255) String username,
			@Size(max = 255) String email, @NotBlank String password) {
	}

	/** 재발급·로그아웃 요청. 리프레시 토큰은 URL이 아니라 본문으로 받는다. */
	public record RefreshRequest(@NotBlank @Size(max = 200) String refreshToken) {
	}

	/** username·school·grade는 없으면 null. */
	public record UserResponse(Long id, String email, String name, String username, String school, String grade) {

		public static UserResponse of(com.planit.user.User user) {
			return new UserResponse(user.getId(), user.getEmail(), user.getName(), user.getUsername(), user.getSchool(),
					user.getGrade());
		}

	}

	/** expiresIn·refreshExpiresIn은 초 단위. */
	public record TokenResponse(String accessToken, String tokenType, long expiresIn, String refreshToken,
			long refreshExpiresIn) {
	}

}

package com.planit.user;

import com.planit.auth.AuthDtos.UserResponse;
import com.planit.common.ApiException;
import com.planit.common.ApiExamples;
import com.planit.common.CurrentUser;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.media.Content;
import io.swagger.v3.oas.annotations.media.ExampleObject;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/users")
@Tag(name = "사용자", description = "로그인한 내 정보.")
public class UserController {

	private final UserRepository users;

	public UserController(UserRepository users) {
		this.users = users;
	}

	/** 입력값: 액세스 토큰 / 출력값: 내 id·이메일·이름 / 기능: 로그인한 사용자의 정보를 돌려준다. */
	@GetMapping("/me")
	@Operation(summary = "내 정보 조회", description = "id·email·name과 username·school·grade(없으면 null)를 돌려준다.\n\n오류: 401(토큰 없음·만료), 404 USER_NOT_FOUND")
	@ApiResponse(responseCode = "200", content = @Content(examples = @ExampleObject(value = ApiExamples.USER)))
	public UserResponse me(@AuthenticationPrincipal Jwt jwt) {
		User user = users.findById(CurrentUser.id(jwt))
				.orElseThrow(() -> ApiException.notFound("USER_NOT_FOUND", "사용자를 찾을 수 없습니다."));
		return UserResponse.of(user);
	}

	/**
	 * 입력값: 이름(필수), 학교(최대 50자), 학년(최대 10자) / 출력값: 바뀐 내 정보
	 * 기능: 프로필을 통째로 바꾼다. 학교·학년을 비우거나 빼면 지워진다. 이메일·아이디는 바꾸지 않는다.
	 */
	@PutMapping("/me")
	@Transactional
	@Operation(summary = "내 정보 수정", description = "이름·학교·학년을 바꾼다(빈 값은 지워짐).\n\n오류: 400 VALIDATION_FAILED, 404 USER_NOT_FOUND")
	@io.swagger.v3.oas.annotations.parameters.RequestBody(content = @Content(examples = @ExampleObject(value = ApiExamples.PROFILE_REQUEST)))
	@ApiResponse(responseCode = "200", content = @Content(examples = @ExampleObject(value = ApiExamples.USER)))
	public UserResponse updateMe(@AuthenticationPrincipal Jwt jwt, @Valid @RequestBody ProfileRequest request) {
		User user = users.findById(CurrentUser.id(jwt))
				.orElseThrow(() -> ApiException.notFound("USER_NOT_FOUND", "사용자를 찾을 수 없습니다."));
		user.updateProfile(request.name().trim(), blankToNull(request.school()), blankToNull(request.grade()));
		return UserResponse.of(users.saveAndFlush(user));
	}

	private static String blankToNull(String value) {
		return value == null || value.isBlank() ? null : value.trim();
	}

	/** 프로필 수정 요청. */
	public record ProfileRequest(@NotBlank @Size(max = 100) String name, @Size(max = 50) String school,
			@Size(max = 10) String grade) {
	}

}

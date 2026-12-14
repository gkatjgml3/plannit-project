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

import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.GetMapping;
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
	@Operation(summary = "내 정보 조회", description = "오류: 401(토큰 없음·만료), 404 USER_NOT_FOUND")
	@ApiResponse(responseCode = "200", content = @Content(examples = @ExampleObject(value = ApiExamples.USER)))
	public UserResponse me(@AuthenticationPrincipal Jwt jwt) {
		User user = users.findById(CurrentUser.id(jwt))
				.orElseThrow(() -> ApiException.notFound("USER_NOT_FOUND", "사용자를 찾을 수 없습니다."));
		return new UserResponse(user.getId(), user.getEmail(), user.getName());
	}

}

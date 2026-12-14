package com.planit;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.nullValue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.util.UUID;

import com.jayway.jsonpath.JsonPath;

import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.ResultActions;

class UsernameProfileTest extends ApiTestSupport {

	private static String uniqueName() {
		return "u" + UUID.randomUUID().toString().replace("-", "").substring(0, 12);
	}

	private static String email() {
		return "un-" + UUID.randomUUID() + "@test.planit";
	}

	private ResultActions signup(String json) throws Exception {
		return mvc.perform(post("/api/auth/signup").contentType(MediaType.APPLICATION_JSON).content(json));
	}

	private ResultActions login(String json) throws Exception {
		return mvc.perform(post("/api/auth/login").contentType(MediaType.APPLICATION_JSON).content(json));
	}

	@Test
	void signupWithUsernameThenLoginByUsernameOrEmail() throws Exception {
		String username = uniqueName();
		String email = email();
		signup("{\"username\":\"%s\",\"email\":\"%s\",\"password\":\"password123\"}".formatted(username, email))
				.andExpect(status().isCreated())
				// 이름을 빼면 아이디가 이름이 된다.
				.andExpect(jsonPath("$.name").value(username))
				.andExpect(jsonPath("$.username").value(username));

		// login 한 필드에 아이디, 이메일, 대문자 아이디 모두 가능
		login("{\"login\":\"%s\",\"password\":\"password123\"}".formatted(username)).andExpect(status().isOk())
				.andExpect(jsonPath("$.accessToken").exists());
		login("{\"login\":\"%s\",\"password\":\"password123\"}".formatted(email)).andExpect(status().isOk());
		login("{\"login\":\"%s\",\"password\":\"password123\"}".formatted(username.toUpperCase()))
				.andExpect(status().isOk());
		// 기존 형식(email 필드)과 username 필드
		login("{\"email\":\"%s\",\"password\":\"password123\"}".formatted(email)).andExpect(status().isOk());
		login("{\"username\":\"%s\",\"password\":\"password123\"}".formatted(username)).andExpect(status().isOk());
	}

	@Test
	void wrongPasswordOrUnknownIdIsUnauthorized() throws Exception {
		String username = uniqueName();
		signup("{\"username\":\"%s\",\"email\":\"%s\",\"password\":\"password123\"}".formatted(username, email()))
				.andExpect(status().isCreated());
		login("{\"login\":\"%s\",\"password\":\"wrong-password\"}".formatted(username))
				.andExpect(status().isUnauthorized()).andExpect(jsonPath("$.code").value("INVALID_CREDENTIALS"));
		login("{\"login\":\"nobody_here\",\"password\":\"password123\"}")
				.andExpect(status().isUnauthorized()).andExpect(jsonPath("$.code").value("INVALID_CREDENTIALS"));
		login("{\"password\":\"password123\"}").andExpect(status().isBadRequest())
				.andExpect(jsonPath("$.code").value("VALIDATION_FAILED"));
		login("{\"login\":\"   \",\"password\":\"password123\"}").andExpect(status().isBadRequest());
	}

	@Test
	void duplicateUsernameIsConflictEvenWithDifferentCase() throws Exception {
		String username = uniqueName();
		signup("{\"username\":\"%s\",\"email\":\"%s\",\"password\":\"password123\"}".formatted(username, email()))
				.andExpect(status().isCreated());
		signup("{\"username\":\"%s\",\"email\":\"%s\",\"password\":\"password123\"}".formatted(username.toUpperCase(),
				email())).andExpect(status().isConflict()).andExpect(jsonPath("$.code").value("USERNAME_TAKEN"));
	}

	@Test
	void invalidUsernameFormatIsRejected() throws Exception {
		for (String bad : new String[] { "abc", "a".repeat(21), "한글아이디", "has space", "dash-name", "emoji😀name" }) {
			signup("{\"username\":\"%s\",\"email\":\"%s\",\"password\":\"password123\"}".formatted(bad, email()))
					.andExpect(status().isBadRequest()).andExpect(jsonPath("$.code").value("INVALID_USERNAME"));
		}
		signup("{\"username\":\"abcd\",\"email\":\"%s\",\"password\":\"password123\"}".formatted(email()))
				.andExpect(status().isCreated());
		signup("{\"username\":\"%s\",\"email\":\"%s\",\"password\":\"password123\"}".formatted("a_1".repeat(6) + "xy",
				email())).andExpect(status().isCreated());
	}

	@Test
	void signupWithoutUsernameAndWithoutNameIsRejected() throws Exception {
		signup("{\"email\":\"%s\",\"password\":\"password123\"}".formatted(email())).andExpect(status().isBadRequest())
				.andExpect(jsonPath("$.code").value("VALIDATION_FAILED"));
		// 기존 요청(이름만)은 그대로 동작하고 아이디는 비어 있다.
		signup("{\"email\":\"%s\",\"password\":\"password123\",\"name\":\"옛가입\"}".formatted(email()))
				.andExpect(status().isCreated()).andExpect(jsonPath("$.username").value(nullValue()));
	}

	@Test
	void meShowsProfileAndCanBeUpdated() throws Exception {
		TestUser user = signupAndLogin("profile");
		mvc.perform(get("/api/users/me").header("Authorization", user.bearer()))
				.andExpect(jsonPath("$.username").value(nullValue()))
				.andExpect(jsonPath("$.school").value(nullValue()))
				.andExpect(jsonPath("$.grade").value(nullValue()));

		putMe("/api/users/me", user, "{\"name\":\"김플랜\",\"school\":\"한국고등학교\",\"grade\":\"2학년\"}")
				.andExpect(status().isOk())
				.andExpect(jsonPath("$.name").value("김플랜"))
				.andExpect(jsonPath("$.school").value("한국고등학교"))
				.andExpect(jsonPath("$.grade").value("2학년"))
				.andExpect(jsonPath("$.email").value(user.email()));
		mvc.perform(get("/api/users/me").header("Authorization", user.bearer()))
				.andExpect(jsonPath("$.school").value("한국고등학교"));

		// 빈 값은 지워진다
		putMe("/api/users/me", user, "{\"name\":\"김플랜\",\"school\":\"  \"}").andExpect(status().isOk())
				.andExpect(jsonPath("$.school").value(nullValue())).andExpect(jsonPath("$.grade").value(nullValue()));
	}

	@Test
	void profileLengthLimitsAndLoginRequired() throws Exception {
		TestUser user = signupAndLogin("proflimit");
		putMe("/api/users/me", user, "{\"name\":\"a\",\"school\":\"%s\"}".formatted("가".repeat(51)))
				.andExpect(status().isBadRequest()).andExpect(jsonPath("$.code").value("VALIDATION_FAILED"));
		putMe("/api/users/me", user, "{\"name\":\"a\",\"grade\":\"%s\"}".formatted("1".repeat(11)))
				.andExpect(status().isBadRequest());
		putMe("/api/users/me", user, "{\"name\":\"a\",\"school\":\"%s\",\"grade\":\"%s\"}".formatted("가".repeat(50), "1".repeat(10)))
				.andExpect(status().isOk());
		putMe("/api/users/me", user, "{\"name\":\"  \"}").andExpect(status().isBadRequest());
		mvc.perform(put("/api/users/me").contentType(MediaType.APPLICATION_JSON).content("{\"name\":\"a\"}"))
				.andExpect(status().isUnauthorized());
	}

	@Test
	void usernameUserTokenWorksAndNameDoesNotChangeUsername() throws Exception {
		String username = uniqueName();
		signup("{\"username\":\"%s\",\"email\":\"%s\",\"password\":\"password123\",\"name\":\"김아이디\"}"
				.formatted(username, email())).andExpect(status().isCreated());
		String token = JsonPath.read(login("{\"login\":\"%s\",\"password\":\"password123\"}".formatted(username))
				.andReturn().getResponse().getContentAsString(), "$.accessToken");
		mvc.perform(put("/api/users/me").header("Authorization", "Bearer " + token)
				.contentType(MediaType.APPLICATION_JSON).content("{\"name\":\"새이름\"}"))
				.andExpect(jsonPath("$.username").value(username)).andExpect(jsonPath("$.name").value("새이름"));
		assertThat(jdbc.queryForObject("select username from users where username = ?", String.class, username))
				.isEqualTo(username);
	}

	private ResultActions putMe(String url, TestUser user, String json) throws Exception {
		return mvc.perform(put(url).header("Authorization", user.bearer()).contentType(MediaType.APPLICATION_JSON)
				.content(json));
	}

}

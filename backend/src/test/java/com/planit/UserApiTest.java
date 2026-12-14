package com.planit;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.util.Map;
import java.util.UUID;

import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;

class UserApiTest extends ApiTestSupport {

	private String signupBody(String email, String agreements) {
		String extra = agreements == null ? "" : ",\"agreements\":" + agreements;
		return "{\"email\":\"%s\",\"password\":\"password123\",\"name\":\"가입자\"%s}".formatted(email, extra);
	}

	private String newEmail() {
		return "terms-" + UUID.randomUUID() + "@test.planit";
	}

	@Test
	void meReturnsIdEmailAndName() throws Exception {
		TestUser user = signupAndLogin("me");
		mvc.perform(get("/api/users/me").header("Authorization", user.bearer()))
				.andExpect(status().isOk())
				.andExpect(jsonPath("$.id").value(user.id()))
				.andExpect(jsonPath("$.email").value(user.email()))
				.andExpect(jsonPath("$.name").value("me"))
				.andExpect(jsonPath("$.passwordHash").doesNotExist());
	}

	@Test
	void meWithoutTokenIsUnauthorized() throws Exception {
		mvc.perform(get("/api/users/me")).andExpect(status().isUnauthorized());
	}

	@Test
	void signupWithAgreementsStoresTimeAndNotificationChoice() throws Exception {
		String email = newEmail();
		mvc.perform(post("/api/auth/signup").contentType(MediaType.APPLICATION_JSON)
				.content(signupBody(email, "{\"service\":true,\"privacy\":true,\"notification\":true}")))
				.andExpect(status().isCreated());
		Map<String, Object> row = jdbc.queryForMap(
				"select terms_agreed_at, notification_agreed from users where email = ?", email);
		assertThat(row.get("terms_agreed_at")).isNotNull();
		assertThat(row.get("notification_agreed")).isEqualTo(true);
	}

	@Test
	void signupWithoutNotificationAgreementStoresFalse() throws Exception {
		String email = newEmail();
		mvc.perform(post("/api/auth/signup").contentType(MediaType.APPLICATION_JSON)
				.content(signupBody(email, "{\"service\":true,\"privacy\":true}")))
				.andExpect(status().isCreated());
		Map<String, Object> row = jdbc.queryForMap(
				"select terms_agreed_at, notification_agreed from users where email = ?", email);
		assertThat(row.get("terms_agreed_at")).isNotNull();
		assertThat(row.get("notification_agreed")).isEqualTo(false);
	}

	@Test
	void signupWithoutAgreementsStillWorks() throws Exception {
		String email = newEmail();
		mvc.perform(post("/api/auth/signup").contentType(MediaType.APPLICATION_JSON).content(signupBody(email, null)))
				.andExpect(status().isCreated());
		Map<String, Object> row = jdbc.queryForMap(
				"select terms_agreed_at, notification_agreed from users where email = ?", email);
		assertThat(row.get("terms_agreed_at")).isNull();
		assertThat(row.get("notification_agreed")).isEqualTo(false);
	}

	@Test
	void signupRejectedWhenRequiredTermIsNotAgreed() throws Exception {
		for (String agreements : new String[] { "{\"service\":false,\"privacy\":true,\"notification\":true}",
				"{\"service\":true,\"privacy\":false}", "{\"notification\":true}", "{}" }) {
			String email = newEmail();
			mvc.perform(post("/api/auth/signup").contentType(MediaType.APPLICATION_JSON)
					.content(signupBody(email, agreements)))
					.andExpect(status().isBadRequest())
					.andExpect(jsonPath("$.code").value("TERMS_NOT_AGREED"));
			assertThat(jdbc.queryForObject("select count(*) from users where email = ?", Long.class, email)).isZero();
		}
	}

}

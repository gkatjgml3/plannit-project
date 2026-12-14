package com.planit;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.options;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import org.junit.jupiter.api.Test;

class CorsTest extends ApiTestSupport {

	@Test
	void preflightFromAllowedOriginPasses() throws Exception {
		mvc.perform(options("/api/events")
				.header("Origin", "http://localhost:4173")
				.header("Access-Control-Request-Method", "POST")
				.header("Access-Control-Request-Headers", "authorization,idempotency-key,content-type"))
				.andExpect(status().isOk())
				.andExpect(header().string("Access-Control-Allow-Origin", "http://localhost:4173"))
				.andExpect(header().string("Access-Control-Allow-Headers",
						org.hamcrest.Matchers.containsStringIgnoringCase("Idempotency-Key")));
	}

	@Test
	void preflightFromOtherOriginIsRejected() throws Exception {
		mvc.perform(options("/api/events")
				.header("Origin", "http://evil.example")
				.header("Access-Control-Request-Method", "POST")
				.header("Access-Control-Request-Headers", "authorization"))
				.andExpect(status().isForbidden());
	}

	@Test
	void actualRequestFromOtherOriginIsRejected() throws Exception {
		mvc.perform(get("/health").header("Origin", "http://evil.example"))
				.andExpect(status().isForbidden());
	}

	@Test
	void healthFromAllowedOriginGetsCorsHeader() throws Exception {
		mvc.perform(get("/health").header("Origin", "http://localhost:4173"))
				.andExpect(status().isOk())
				.andExpect(header().string("Access-Control-Allow-Origin", "http://localhost:4173"));
	}

}

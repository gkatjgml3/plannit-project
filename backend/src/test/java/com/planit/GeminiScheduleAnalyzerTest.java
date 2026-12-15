package com.planit;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.io.IOException;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.Base64;
import java.util.concurrent.atomic.AtomicReference;

import com.planit.analysis.analyzer.AnalysisInput;
import com.planit.analysis.analyzer.AnalyzerResult;
import com.planit.analysis.analyzer.GeminiProperties;
import com.planit.analysis.analyzer.GeminiScheduleAnalyzer;
import com.planit.analysis.analyzer.ScheduleAnalysisException;
import com.sun.net.httpserver.HttpServer;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.boot.test.context.runner.ApplicationContextRunner;

/** 실제 Gemini를 호출하지 않는다. 이 컴퓨터에서 도는 가짜 HTTP 서버가 고정 응답을 돌려준다. */
class GeminiScheduleAnalyzerTest {

	private static final String SECRET_KEY = "test-key-should-never-leak-123";
	private static final byte[] IMAGE = { (byte) 0x89, 'P', 'N', 'G', 1, 2, 3, 4 };

	private HttpServer server;
	private int status;
	private String responseBody;
	private Duration serverDelay;
	private final AtomicReference<String> lastBody = new AtomicReference<>();
	private final AtomicReference<com.sun.net.httpserver.Headers> lastHeaders = new AtomicReference<>();
	private final AtomicReference<String> lastPath = new AtomicReference<>();

	@BeforeEach
	void startServer() throws IOException {
		status = 200;
		serverDelay = Duration.ZERO;
		server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
		server.createContext("/", exchange -> {
			lastBody.set(new String(exchange.getRequestBody().readAllBytes(), StandardCharsets.UTF_8));
			lastHeaders.set(exchange.getRequestHeaders());
			lastPath.set(exchange.getRequestURI().getPath());
			try {
				Thread.sleep(serverDelay.toMillis());
			}
			catch (InterruptedException e) {
				Thread.currentThread().interrupt();
			}
			byte[] bytes = responseBody.getBytes(StandardCharsets.UTF_8);
			exchange.getResponseHeaders().add("Content-Type", "application/json");
			try {
				exchange.sendResponseHeaders(status, bytes.length);
				exchange.getResponseBody().write(bytes);
			}
			catch (IOException ignored) {
				// 클라이언트가 시간 초과로 먼저 끊은 경우
			}
			finally {
				exchange.close();
			}
		});
		server.start();
	}

	@AfterEach
	void stopServer() {
		server.stop(0);
	}

	private GeminiScheduleAnalyzer analyzer(Duration timeout) {
		return new GeminiScheduleAnalyzer(new GeminiProperties(SECRET_KEY, "gemini-3.8-flash", timeout,
				"http://127.0.0.1:" + server.getAddress().getPort(), null, null, Duration.ofMillis(10)));
	}

	private AnalyzerResult analyze() {
		return analyzer(Duration.ofSeconds(5)).analyze(new AnalysisInput(IMAGE, "image/png", "Asia/Seoul"));
	}

	/** 모델이 낸 JSON 문자열을 Interactions 응답 봉투에 담는다. */
	private static String envelope(String modelJson) {
		String escaped = modelJson.replace("\\", "\\\\").replace("\"", "\\\"").replace("\n", "\\n");
		return "{\"id\":\"v1_x\",\"status\":\"completed\",\"steps\":[{\"type\":\"thought\",\"content\":[{\"type\":\"text\",\"text\":\"생각\"}]},"
				+ "{\"type\":\"model_output\",\"content\":[{\"type\":\"text\",\"text\":\"%s\"}]}]}".formatted(escaped);
	}

	@Test
	void singleCandidateIsMappedToAnalyzerResult() {
		responseBody = envelope("""
				{"candidates":[{"title":"과학 수행평가","startDate":"2026-12-21","startTime":"09:00","endDate":"",
				 "endTime":"10:00","location":"과학실","materials":["실험복","필기구"],"description":"",
				 "recurring":false,"uncertainFields":["location"],"warnings":[]}],"warnings":["표 일부가 흐립니다."]}
				""");
		AnalyzerResult result = analyze();

		assertThat(result.warnings()).containsExactly("표 일부가 흐립니다.");
		assertThat(result.candidates()).hasSize(1);
		var c = result.candidates().get(0);
		assertThat(c.title()).isEqualTo("과학 수행평가");
		assertThat(c.startDate()).isEqualTo("2026-12-21");
		assertThat(c.startTime()).isEqualTo("09:00");
		// 빈 문자열은 "이미지에 없음"으로 보고 null로 둔다.
		assertThat(c.endDate()).isNull();
		assertThat(c.description()).isNull();
		assertThat(c.timezone()).isEqualTo("Asia/Seoul");
		assertThat(c.materials()).containsExactly("실험복", "필기구");
		assertThat(c.uncertainFields()).containsExactly("location");
		assertThat(c.recurring()).isFalse();
		assertThat(c.recurrence()).isNull();
	}

	@Test
	void severalCandidatesAndRecurrenceAreMapped() {
		responseBody = envelope("""
				{"candidates":[
				  {"title":"중간고사","startDate":"2026-12-22","endDate":"2026-12-24","uncertainFields":[]},
				  {"title":"방과후 수학","startDate":"2026-12-15","startTime":"16:00","endTime":"17:00","recurring":true,
				   "recurrenceNote":"매주 월·수","recurrence":{"frequency":"WEEKLY","interval":1,"count":4,"byDays":["MO","WE"]}},
				  {"title":"다음 주 금요일 제출","startDate":"2026-12-25","uncertainFields":["startDate"]}],
				 "warnings":[]}
				""");
		AnalyzerResult result = analyze();

		assertThat(result.candidates()).hasSize(3);
		assertThat(result.candidates().get(0).endDate()).isEqualTo("2026-12-24");
		assertThat(result.candidates().get(0).startTime()).isNull();
		var weekly = result.candidates().get(1);
		assertThat(weekly.recurring()).isTrue();
		assertThat(weekly.recurrence().frequency()).isEqualTo("WEEKLY");
		assertThat(weekly.recurrence().count()).isEqualTo(4);
		assertThat(weekly.recurrence().byDays()).containsExactly("MO", "WE");
		assertThat(result.candidates().get(2).uncertainFields()).containsExactly("startDate");
	}

	@Test
	void emptyResultIsKeptWithItsWarning() {
		responseBody = envelope("{\"candidates\":[],\"warnings\":[\"일정을 찾지 못했습니다.\"]}");
		AnalyzerResult result = analyze();
		assertThat(result.candidates()).isEmpty();
		assertThat(result.warnings()).containsExactly("일정을 찾지 못했습니다.");
	}

	@Test
	void brokenJsonIsInvalidResponse() {
		responseBody = envelope("{\"candidates\":[{\"title\":\"끊긴");
		assertCode("AI_INVALID_RESPONSE");
		responseBody = "이건 JSON이 아님";
		assertCode("AI_INVALID_RESPONSE");
	}

	@Test
	void schemaMismatchIsInvalidResponse() {
		for (String bad : new String[] { "{\"warnings\":[]}", "[]", "{\"candidates\":{}}", "{\"candidates\":[\"문자열\"]}",
				"{\"candidates\":[{\"title\":123}]}", "{\"candidates\":[{\"title\":\"a\",\"materials\":\"책\"}]}",
				"{\"candidates\":[{\"title\":\"a\",\"recurring\":\"yes\"}]}",
				"{\"candidates\":[{\"title\":\"a\",\"recurrence\":{\"frequency\":\"WEEKLY\",\"interval\":\"1\"}}]}" }) {
			responseBody = envelope(bad);
			assertCode("AI_INVALID_RESPONSE");
		}
	}

	@Test
	void responseWithoutModelTextIsInvalid() {
		responseBody = "{\"status\":\"completed\",\"steps\":[]}";
		assertCode("AI_INVALID_RESPONSE");
		responseBody = "{\"status\":\"completed\",\"steps\":[{\"type\":\"model_output\",\"content\":[]}]}";
		assertCode("AI_INVALID_RESPONSE");
	}

	@Test
	void unfinishedInteractionIsProviderError() {
		responseBody = "{\"status\":\"failed\",\"steps\":[]}";
		assertCode("AI_PROVIDER_ERROR");
	}

	@Test
	void quotaAndServerErrorsAreProviderErrors() {
		for (int code : new int[] { 429, 400, 401, 403, 500, 503 }) {
			status = code;
			responseBody = "{\"error\":{\"message\":\"비밀 내용 %s\"}}".formatted(SECRET_KEY);
			assertThatThrownBy(this::analyze).isInstanceOfSatisfying(ScheduleAnalysisException.class, e -> {
				assertThat(e.getCode()).isEqualTo("AI_PROVIDER_ERROR");
				// 업체 응답 본문과 키는 메시지에 넣지 않는다.
				assertThat(e.getMessage()).doesNotContain(SECRET_KEY).doesNotContain("비밀");
			});
		}
	}

	@Test
	void slowResponseIsTimeout() {
		serverDelay = Duration.ofMillis(1500);
		responseBody = envelope("{\"candidates\":[]}");
		assertThatThrownBy(() -> analyzer(Duration.ofMillis(300)).analyze(new AnalysisInput(IMAGE, "image/png", "Asia/Seoul")))
				.isInstanceOfSatisfying(ScheduleAnalysisException.class,
						e -> assertThat(e.getCode()).isEqualTo("AI_TIMEOUT"));
	}

	@Test
	void unreachableServerIsProviderError() {
		GeminiScheduleAnalyzer unreachable = new GeminiScheduleAnalyzer(
				new GeminiProperties(SECRET_KEY, null, Duration.ofSeconds(2), "http://127.0.0.1:1", null, null, Duration.ofMillis(10)));
		assertThatThrownBy(() -> unreachable.analyze(new AnalysisInput(IMAGE, "image/png", "Asia/Seoul")))
				.isInstanceOfSatisfying(ScheduleAnalysisException.class,
						e -> assertThat(e.getCode()).isEqualTo("AI_PROVIDER_ERROR"));
	}

	@Test
	void requestCarriesImageSchemaAndInstructionsWithoutStoring() {
		responseBody = envelope("{\"candidates\":[]}");
		analyze();

		assertThat(lastPath.get()).isEqualTo("/v1beta/interactions");
		// 키는 헤더로만 가고 URL·본문에는 없다.
		assertThat(lastHeaders.get().getFirst("x-goog-api-key")).isEqualTo(SECRET_KEY);
		assertThat(lastHeaders.get().getFirst("Api-Revision")).isEqualTo("2026-05-20");
		String body = lastBody.get();
		assertThat(body).doesNotContain(SECRET_KEY);
		assertThat(body).contains("\"model\":\"gemini-3.8-flash\"").contains("\"store\":false");
		assertThat(body).contains(Base64.getEncoder().encodeToString(IMAGE)).contains("\"mime_type\":\"image/png\"");
		assertThat(body).contains("\"mime_type\":\"application/json\"").contains("uncertainFields").contains("\"enum\"");
		// 프롬프트 규칙
		assertThat(body).contains("지어내지 말고 비워").contains("uncertainFields에 필드 이름")
				.contains("다음 주 금요일").contains("Asia/Seoul").contains("여러 개이면 모두");
	}

	@Test
	void missingKeyStopsStartupWithClearMessage() {
		new ApplicationContextRunner()
				.withUserConfiguration(GeminiScheduleAnalyzer.class)
				.withBean(GeminiProperties.class, () -> new GeminiProperties("", null, null, null, null))
				.withPropertyValues("planit.ai.analyzer=gemini")
				.run(context -> {
					assertThat(context).hasFailed();
					assertThat(rootMessage(context.getStartupFailure())).contains("GEMINI_API_KEY");
				});
		// fake(기본)일 때는 이 분석기가 등록되지 않는다.
		new ApplicationContextRunner()
				.withUserConfiguration(GeminiScheduleAnalyzer.class)
				.withBean(GeminiProperties.class, () -> new GeminiProperties("", null, null, null, null))
				.run(context -> assertThat(context).doesNotHaveBean(GeminiScheduleAnalyzer.class));
	}

	@Test
	void propertiesNeverPrintTheKey() {
		GeminiProperties properties = new GeminiProperties(SECRET_KEY, null, null, null, null);
		assertThat(properties.toString()).doesNotContain(SECRET_KEY);
		assertThat(properties.model()).isEqualTo("gemini-3.5-flash-lite");
		assertThat(properties.timeout()).isEqualTo(Duration.ofSeconds(60));
	}

	private void assertCode(String code) {
		assertThatThrownBy(this::analyze).isInstanceOfSatisfying(ScheduleAnalysisException.class,
				e -> assertThat(e.getCode()).isEqualTo(code));
	}

	private static String rootMessage(Throwable t) {
		while (t.getCause() != null) {
			t = t.getCause();
		}
		return String.valueOf(t.getMessage());
	}

}

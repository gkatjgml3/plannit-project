package com.planit;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.io.IOException;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.atomic.AtomicReference;

import com.planit.analysis.analyzer.GeminiProperties;
import com.planit.common.ApiException;
import com.planit.timetable.extract.FakeTimetableAnalyzer;
import com.planit.timetable.extract.GeminiTimetableAnalyzer;
import com.planit.timetable.extract.TimetableExtractDtos.ClassResult;
import com.planit.timetable.extract.TimetableExtractDtos.ExtractResponse;
import com.planit.timetable.extract.TimetableExtractService;
import com.sun.net.httpserver.HttpServer;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.boot.test.context.runner.ApplicationContextRunner;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.ComponentScan;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.HttpStatus;

/** 시간표 사진 읽기. 실제 Gemini를 호출하지 않고, 이 컴퓨터에서 도는 가짜 HTTP 서버가 정해 둔 응답을 돌려준다. */
class TimetableExtractTest {

	static final String SECRET_KEY = "test-key-should-never-leak-456";
	static final byte[] IMAGE = { (byte) 0x89, 'P', 'N', 'G', '\r', '\n', 0x1A, '\n', 1, 2, 3 };

	/** 사용자의 실제 시간표(정답표). null은 빈 칸. 수요일 6~7교시는 한 칸으로 합쳐진 동아리·멘토링. */
	static final String[] DAYS = { "MON", "TUE", "WED", "THU", "FRI" };
	static final String[][] TABLE = {
			{ "학급자치", "한국사", "일본어", "MC", "JAVA", "JAVA", null },
			{ "일본어", "공통영어", "한국사", "공통국어(손)", "공통국어(이)", "체육", "기술가정" },
			{ "JAVA", "JAVA", "일본어", "공통수학", "성공적인 직업생활", "동아리·멘토링", "동아리·멘토링" },
			{ "공통영어", "JAVA", "MC", "MC", "공통수학", "체육", "기술가정" },
			{ "공통국어(이)", "공통영어", "기술가정", "공통수학", "성공적인 직업생활", "한국사", null } };

	/** 정답표를 Gemini가 낸 JSON처럼 만든다(시간 정보 포함). */
	static String answerJson() {
		StringBuilder classes = new StringBuilder();
		for (int d = 0; d < DAYS.length; d++) {
			for (int p = 0; p < TABLE[d].length; p++) {
				if (TABLE[d][p] != null) {
					classes.append(classes.length() > 0 ? "," : "")
							.append("{\"day\":\"%s\",\"period\":%d,\"title\":\"%s\",\"teacher\":\"\",\"room\":\"\",\"uncertain\":false}"
									.formatted(DAYS[d], p + 1, TABLE[d][p]));
				}
			}
		}
		return """
				{"classes":[%s],
				 "periodTimes":[{"period":1,"start":"08:20","end":"09:10"},{"period":2,"start":"09:20","end":"10:10"},
				   {"period":3,"start":"10:20","end":"11:10"},{"period":4,"start":"11:20","end":"12:10"},
				   {"period":5,"start":"13:00","end":"13:50"},{"period":6,"start":"14:00","end":"14:50"},
				   {"period":7,"start":"15:00","end":"15:50"}],
				 "lunchTime":{"start":"12:10","end":"13:00"},
				 "routineTimes":{"morning":{"label":"조회","start":"08:05","end":"08:20","note":""},
				   "cleaning":{"label":"청소","start":"15:50","end":"16:00","note":"14:50~15:00"},
				   "homeroom":{"label":"종례","start":"16:00","end":"","note":"15:00~"}},
				 "warnings":["수요일 6~7교시가 한 칸으로 합쳐져 있어요"]}
				""".formatted(classes);
	}

	/** 정답표에서 기대하는 "요일|교시|제목" 목록(요일·교시 순). */
	static List<String> expectedClasses() {
		List<String> expected = new ArrayList<>();
		for (int d = 0; d < DAYS.length; d++) {
			for (int p = 0; p < TABLE[d].length; p++) {
				if (TABLE[d][p] != null) {
					expected.add(DAYS[d] + "|" + (p + 1) + "|" + TABLE[d][p]);
				}
			}
		}
		return expected;
	}

	static List<String> summary(List<ClassResult> classes) {
		return classes.stream().map(c -> c.day() + "|" + c.period() + "|" + c.title()).toList();
	}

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

	private TimetableExtractService service(Duration timeout, long maxBytes) {
		GeminiProperties properties = new GeminiProperties(SECRET_KEY, "gemini-3.5-flash-lite", timeout,
				"http://127.0.0.1:" + server.getAddress().getPort(), null);
		return new TimetableExtractService(new GeminiTimetableAnalyzer(properties), maxBytes);
	}

	private ExtractResponse extract() {
		return service(Duration.ofSeconds(5), 10 * 1024 * 1024).extract(IMAGE);
	}

	/** 모델이 낸 JSON 문자열을 Interactions 응답 봉투에 담는다. */
	private static String envelope(String modelJson) {
		String escaped = modelJson.replace("\\", "\\\\").replace("\"", "\\\"").replace("\n", "\\n");
		return "{\"id\":\"v1_x\",\"status\":\"completed\",\"steps\":[{\"type\":\"thought\",\"content\":[{\"type\":\"text\",\"text\":\"생각\"}]},"
				+ "{\"type\":\"model_output\",\"content\":[{\"type\":\"text\",\"text\":\"%s\"}]}]}".formatted(escaped);
	}

	private void respond(String modelJson) {
		responseBody = envelope(modelJson);
	}

	private void assertApiError(Runnable call, HttpStatus expectedStatus, String code) {
		assertThatThrownBy(call::run).isInstanceOfSatisfying(ApiException.class, e -> {
			assertThat(e.getStatus()).isEqualTo(expectedStatus);
			assertThat(e.getCode()).isEqualTo(code);
			assertThat(e.getMessage()).doesNotContain(SECRET_KEY);
		});
	}

	@Test
	void fullAnswerTableIsParsedExactly() {
		respond(answerJson());
		ExtractResponse result = extract();

		// 33개 수업을 요일·교시·제목까지 정확히 비교한다(월6 화7 수7 목7 금6).
		assertThat(result.classes()).hasSize(33);
		assertThat(summary(result.classes())).containsExactlyElementsOf(expectedClasses());
		assertThat(result.classes()).noneMatch(ClassResult::uncertain);
		// 빈 칸(월·금 7교시)은 항목이 없다.
		assertThat(result.classes()).noneMatch(c -> (c.day().equals("MON") || c.day().equals("FRI")) && c.period() == 7);
		// 병합 칸은 두 항목으로 들어가고 경고가 남는다.
		assertThat(result.classes()).filteredOn(c -> c.day().equals("WED") && c.period() >= 6)
				.extracting(ClassResult::title).containsExactly("동아리·멘토링", "동아리·멘토링");
		assertThat(result.warnings()).containsExactly("수요일 6~7교시가 한 칸으로 합쳐져 있어요");

		assertThat(result.periodTimes()).hasSize(7);
		assertThat(result.periodTimes().get(0).start()).isEqualTo("08:20");
		assertThat(result.periodTimes().get(4).start()).isEqualTo("13:00");
		assertThat(result.periodTimes().get(6).end()).isEqualTo("15:50");
		assertThat(result.lunchTime().start()).isEqualTo("12:10");
		assertThat(result.lunchTime().end()).isEqualTo("13:00");
		assertThat(result.routineTimes().morning().label()).isEqualTo("조회");
		assertThat(result.routineTimes().morning().start()).isEqualTo("08:05");
		assertThat(result.routineTimes().cleaning().note()).isEqualTo("14:50~15:00");
		assertThat(result.routineTimes().homeroom().start()).isEqualTo("16:00");
		assertThat(result.routineTimes().homeroom().end()).isEmpty();
		assertThat(result.routineTimes().homeroom().note()).isEqualTo("15:00~");
	}

	@Test
	void requestUsesInteractionsApiWithSchemaAndKeyHeaderOnly() {
		respond(answerJson());
		extract();

		assertThat(lastPath.get()).isEqualTo("/v1beta/interactions");
		assertThat(lastHeaders.get().getFirst("x-goog-api-key")).isEqualTo(SECRET_KEY);
		String body = lastBody.get();
		assertThat(body).contains("\"model\":\"gemini-3.5-flash-lite\"").contains("\"store\":false")
				.contains("\"mime_type\":\"image/png\"").contains("\"response_format\"").contains("\"schema\"")
				.contains("uncertain").contains("병합").contains("추측").contains("위치");
		assertThat(body).doesNotContain(SECRET_KEY);
	}

	@Test
	void missingTimesAreNullOrEmptyAndNotInvented() {
		respond("""
				{"classes":[{"day":"MON","period":1,"title":"국어","uncertain":false}],"periodTimes":[],"warnings":[]}
				""");
		ExtractResponse result = extract();

		assertThat(result.classes()).hasSize(1);
		assertThat(result.classes().get(0).teacher()).isEmpty();
		assertThat(result.periodTimes()).isEmpty();
		assertThat(result.lunchTime()).isNull();
		assertThat(result.routineTimes().morning()).isNull();
		assertThat(result.routineTimes().cleaning()).isNull();
		assertThat(result.routineTimes().homeroom()).isNull();
		assertThat(result.warnings()).isEmpty();
	}

	@Test
	void duplicateCellKeepsFirstAndWarns() {
		respond("""
				{"classes":[{"day":"MON","period":1,"title":"국어","uncertain":false},
				            {"day":"MON","period":1,"title":"수학","uncertain":false},
				            {"day":"TUE","period":2,"title":"영어","uncertain":false}],"periodTimes":[],"warnings":[]}
				""");
		ExtractResponse result = extract();

		assertThat(summary(result.classes())).containsExactly("MON|1|국어", "TUE|2|영어");
		assertThat(result.warnings()).hasSize(1);
		assertThat(result.warnings().get(0)).contains("1개");
	}

	@Test
	void outOfRangeItemsAreDroppedWithCount() {
		respond("""
				{"classes":[{"day":"MON","period":0,"title":"범위 밖","uncertain":false},
				            {"day":"MON","period":11,"title":"범위 밖","uncertain":false},
				            {"day":"SAT","period":1,"title":"토요일","uncertain":false},
				            {"day":"MON","period":1,"title":"   ","uncertain":false},
				            {"day":"fri","period":10,"title":"열 번째","uncertain":false}],
				 "periodTimes":[{"period":1,"start":"09:10","end":"08:20"},{"period":12,"start":"08:00","end":"09:00"},
				                {"period":2,"start":"25:00","end":"26:00"},{"period":3,"start":"10:20","end":"11:10"}],
				 "lunchTime":{"start":"13:00","end":"12:10"},
				 "warnings":[]}
				""");
		ExtractResponse result = extract();

		// 정상인 것만 남는다: 금요일 10교시(소문자 day는 대문자로), 3교시 시간.
		assertThat(summary(result.classes())).containsExactly("FRI|10|열 번째");
		assertThat(result.periodTimes()).hasSize(1);
		assertThat(result.periodTimes().get(0).period()).isEqualTo(3);
		assertThat(result.lunchTime()).isNull();
		// 버린 개수: 수업 4 + 교시 시간 3 + 점심 1 = 8
		assertThat(result.warnings()).containsExactly("읽은 결과 중 형식이 맞지 않는 항목 8개를 뺐어요.");
	}

	@Test
	void longTitleIsKeptAndMarkedUncertain() {
		String longTitle = "가".repeat(51);
		respond("""
				{"classes":[{"day":"MON","period":1,"title":"%s","uncertain":false},
				            {"day":"MON","period":2,"title":"%s","uncertain":false}],"periodTimes":[],"warnings":[]}
				""".formatted(longTitle, "나".repeat(50)));
		ExtractResponse result = extract();

		assertThat(result.classes().get(0).title()).isEqualTo(longTitle);
		assertThat(result.classes().get(0).uncertain()).isTrue();
		assertThat(result.classes().get(1).uncertain()).isFalse();
	}

	@Test
	void modelUncertainFlagIsPassedThrough() {
		respond("""
				{"classes":[{"day":"MON","period":1,"title":"흐린 글자","uncertain":true}],"periodTimes":[],"warnings":[]}
				""");
		assertThat(extract().classes().get(0).uncertain()).isTrue();
	}

	@Test
	void notATableReturnsEmptyClassesWithWarning() {
		respond("""
				{"classes":[],"periodTimes":[],"warnings":["시간표가 아닌 사진으로 보여요."]}
				""");
		ExtractResponse result = extract();
		assertThat(result.classes()).isEmpty();
		assertThat(result.periodTimes()).isEmpty();
		assertThat(result.lunchTime()).isNull();
		assertThat(result.warnings()).containsExactly("시간표가 아닌 사진으로 보여요.");

		// 모델이 경고를 안 적어도 읽지 못했다는 안내가 붙는다.
		respond("{\"classes\":[],\"periodTimes\":[],\"warnings\":[]}");
		ExtractResponse silent = extract();
		assertThat(silent.classes()).isEmpty();
		assertThat(silent.warnings()).hasSize(1);
	}

	@Test
	void brokenJsonIsInvalidResponse() {
		respond("{\"classes\": [ {\"day\": ");
		assertApiError(this::extract, HttpStatus.BAD_GATEWAY, "AI_INVALID_RESPONSE");
		responseBody = "이건 JSON이 아님";
		assertApiError(this::extract, HttpStatus.BAD_GATEWAY, "AI_INVALID_RESPONSE");
	}

	@Test
	void wrongStructureIsInvalidResponse() {
		respond("{\"periodTimes\":[]}");
		assertApiError(this::extract, HttpStatus.BAD_GATEWAY, "AI_INVALID_RESPONSE");
		respond("{\"classes\":{\"day\":\"MON\"}}");
		assertApiError(this::extract, HttpStatus.BAD_GATEWAY, "AI_INVALID_RESPONSE");
		respond("{\"classes\":[{\"day\":\"MON\",\"period\":\"하나\",\"title\":\"국어\"}]}");
		assertApiError(this::extract, HttpStatus.BAD_GATEWAY, "AI_INVALID_RESPONSE");
		respond("[]");
		assertApiError(this::extract, HttpStatus.BAD_GATEWAY, "AI_INVALID_RESPONSE");
		// 모델 출력이 아예 없는 응답
		responseBody = "{\"status\":\"completed\",\"steps\":[]}";
		assertApiError(this::extract, HttpStatus.BAD_GATEWAY, "AI_INVALID_RESPONSE");
	}

	@Test
	void quotaAndServerErrorsAreProviderErrors() {
		responseBody = "{\"error\":{\"message\":\"quota " + SECRET_KEY + "\"}}";
		status = 429;
		assertApiError(this::extract, HttpStatus.BAD_GATEWAY, "AI_PROVIDER_ERROR");
		status = 500;
		assertApiError(this::extract, HttpStatus.BAD_GATEWAY, "AI_PROVIDER_ERROR");
		status = 503;
		assertApiError(this::extract, HttpStatus.BAD_GATEWAY, "AI_PROVIDER_ERROR");
		status = 403;
		assertApiError(this::extract, HttpStatus.BAD_GATEWAY, "AI_PROVIDER_ERROR");
		// 완료되지 않은 응답
		status = 200;
		responseBody = "{\"status\":\"failed\",\"steps\":[]}";
		assertApiError(this::extract, HttpStatus.BAD_GATEWAY, "AI_PROVIDER_ERROR");
	}

	@Test
	void slowResponseIsTimeout() {
		respond(answerJson());
		serverDelay = Duration.ofSeconds(2);
		assertApiError(() -> service(Duration.ofMillis(300), 1024 * 1024).extract(IMAGE), HttpStatus.GATEWAY_TIMEOUT, "AI_TIMEOUT");
	}

	@Test
	void badImagesAreRejectedBeforeCallingGemini() {
		respond(answerJson());
		TimetableExtractService service = service(Duration.ofSeconds(5), 20);
		assertApiError(() -> service.extract(null), HttpStatus.BAD_REQUEST, "INVALID_IMAGE");
		assertApiError(() -> service.extract(new byte[0]), HttpStatus.BAD_REQUEST, "INVALID_IMAGE");
		assertApiError(() -> service.extract("텍스트 파일입니다".getBytes(StandardCharsets.UTF_8)), HttpStatus.BAD_REQUEST, "INVALID_IMAGE");
		assertApiError(() -> service.extract(new byte[21]), HttpStatus.BAD_REQUEST, "INVALID_IMAGE");
		// 가짜 서버에는 한 번도 요청이 가지 않았다.
		assertThat(lastBody.get()).isNull();
	}

	@Test
	void jpegAndWebpAreAccepted() {
		respond(answerJson());
		TimetableExtractService service = service(Duration.ofSeconds(5), 1024);
		byte[] jpeg = { (byte) 0xFF, (byte) 0xD8, (byte) 0xFF, (byte) 0xE0, 0, 0 };
		byte[] webp = "RIFF....WEBPVP8 ".getBytes(StandardCharsets.US_ASCII);
		assertThat(service.extract(jpeg).classes()).hasSize(33);
		assertThat(lastBody.get()).contains("image/jpeg");
		assertThat(service.extract(webp).classes()).hasSize(33);
		assertThat(lastBody.get()).contains("image/webp");
	}


	@Configuration
	@ComponentScan("com.planit.timetable.extract")
	@EnableConfigurationProperties(GeminiProperties.class)
	static class ScanConfig {

		@Bean
		TimetableExtractService extractService(com.planit.timetable.extract.TimetableImageAnalyzer analyzer) {
			return new TimetableExtractService(analyzer, 1024);
		}

	}

	/** 분석기 선택은 일정 분석기와 같은 규칙이다(AI_ANALYZER=fake|gemini|auto, auto는 키가 있으면 gemini). */
	@Test
	void analyzerChoiceFollowsTheSameRuleAsScheduleAnalyzer() {
		ApplicationContextRunner runner = new ApplicationContextRunner().withUserConfiguration(ScanConfig.class);
		runner.withPropertyValues("planit.ai.analyzer=fake", "planit.ai.gemini.api-key=FAKE-KEY-1111")
				.run(c -> assertThat(c).hasSingleBean(FakeTimetableAnalyzer.class).doesNotHaveBean(GeminiTimetableAnalyzer.class));
		runner.withPropertyValues("planit.ai.analyzer=gemini", "planit.ai.gemini.api-key=FAKE-KEY-1111")
				.run(c -> assertThat(c).hasSingleBean(GeminiTimetableAnalyzer.class).doesNotHaveBean(FakeTimetableAnalyzer.class));
		runner.withPropertyValues("planit.ai.analyzer=auto", "planit.ai.gemini.api-key=FAKE-KEY-1111")
				.run(c -> assertThat(c).hasSingleBean(GeminiTimetableAnalyzer.class));
		runner.withPropertyValues("planit.ai.analyzer=auto")
				.run(c -> assertThat(c).hasSingleBean(FakeTimetableAnalyzer.class).doesNotHaveBean(GeminiTimetableAnalyzer.class));
		runner.run(c -> assertThat(c).hasSingleBean(FakeTimetableAnalyzer.class));
		// gemini인데 키가 없으면 시작 실패, 메시지에 안내가 있다.
		runner.withPropertyValues("planit.ai.analyzer=gemini").run(c -> assertThat(c).hasFailed());
	}

}

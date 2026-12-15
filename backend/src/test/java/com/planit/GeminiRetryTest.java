package com.planit;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.io.IOException;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.concurrent.atomic.AtomicInteger;

import com.planit.analysis.analyzer.AnalysisInput;
import com.planit.analysis.analyzer.GeminiProperties;
import com.planit.analysis.analyzer.GeminiScheduleAnalyzer;
import com.planit.analysis.analyzer.ScheduleAnalysisException;
import com.planit.common.ApiException;
import com.planit.timetable.extract.GeminiTimetableAnalyzer;
import com.planit.timetable.extract.TimetableExtractService;
import com.sun.net.httpserver.HttpServer;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import org.springframework.http.HttpStatus;

/** Gemini 호출 일시 오류 자동 재시도. 실제 Gemini를 부르지 않고, 정해 둔 순서대로 응답하는 가짜 HTTP 서버를 쓴다. */
@ExtendWith(OutputCaptureExtension.class)
class GeminiRetryTest {

	private static final String SECRET_KEY = "retry-test-key-should-never-leak-789";
	private static final byte[] IMAGE = { (byte) 0x89, 'P', 'N', 'G', '\r', '\n', 0x1A, '\n', 1, 2, 3 };
	private static final String OK_TIMETABLE = envelope("{\"classes\":[{\"day\":\"MON\",\"period\":1,\"title\":\"국어\",\"uncertain\":false}],"
			+ "\"periodTimes\":[],\"warnings\":[]}");
	private static final String OK_SCHEDULE = envelope("{\"candidates\":[{\"title\":\"시험\",\"startDate\":\"2026-12-21\"}],\"warnings\":[]}");

	/** 순서대로 돌려줄 응답: {상태 코드, 본문}. 끝나면 마지막 응답을 반복한다. */
	private final List<Object[]> script = new ArrayList<>();
	private final AtomicInteger requests = new AtomicInteger();
	private final List<Long> arrivals = new CopyOnWriteArrayList<>();
	private HttpServer server;

	@BeforeEach
	void start() throws IOException {
		server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
		server.createContext("/", exchange -> {
			exchange.getRequestBody().readAllBytes();
			arrivals.add(System.nanoTime());
			Object[] next = script.get(Math.min(requests.getAndIncrement(), script.size() - 1));
			byte[] bytes = ((String) next[1]).getBytes(StandardCharsets.UTF_8);
			exchange.getResponseHeaders().add("Content-Type", "application/json");
			exchange.sendResponseHeaders((Integer) next[0], bytes.length);
			exchange.getResponseBody().write(bytes);
			exchange.close();
		});
		server.start();
	}

	@AfterEach
	void stop() {
		server.stop(0);
	}

	private static String envelope(String modelJson) {
		String escaped = modelJson.replace("\\", "\\\\").replace("\"", "\\\"");
		return "{\"status\":\"completed\",\"steps\":[{\"type\":\"model_output\",\"content\":[{\"type\":\"text\",\"text\":\"" + escaped
				+ "\"}]}]}";
	}

	private void respond(Object... statusAndBody) {
		for (int i = 0; i < statusAndBody.length; i += 2) {
			script.add(new Object[] { statusAndBody[i], statusAndBody[i + 1] });
		}
	}

	private GeminiProperties properties(Duration timeout, Duration retryBase) {
		return new GeminiProperties(SECRET_KEY, null, timeout, "http://127.0.0.1:" + server.getAddress().getPort(), null, null,
				retryBase);
	}

	private TimetableExtractService timetable(AtomicInteger limiterCalls) {
		return new TimetableExtractService(new GeminiTimetableAnalyzer(properties(Duration.ofSeconds(10), Duration.ofMillis(20))),
				userId -> limiterCalls.incrementAndGet(), 1024 * 1024);
	}

	@Test
	void transientErrorsThenSuccessSucceeds(CapturedOutput output) {
		respond(503, "{\"error\":\"overloaded\"}", 503, "{\"error\":\"overloaded\"}", 200, OK_TIMETABLE);
		AtomicInteger limiterCalls = new AtomicInteger();

		var result = timetable(limiterCalls).extract(1L, IMAGE);

		assertThat(result.classes()).hasSize(1);
		assertThat(requests.get()).isEqualTo(3);
		// 사용자 요청 한 번은 재시도해도 하루 한도를 한 번만 쓴다.
		assertThat(limiterCalls.get()).isEqualTo(1);
		// 실패한 두 번은 WARN으로 남고, 키는 어디에도 없다.
		assertThat(output.getOut()).contains("Gemini 호출 실패 attempt=1 status=503").contains("Gemini 호출 실패 attempt=2 status=503")
				.doesNotContain("최종 실패").doesNotContain(SECRET_KEY);
	}

	@Test
	void everyRetryableStatusIsRetried() {
		for (int status : new int[] { 429, 500, 502, 503, 504 }) {
			script.clear();
			requests.set(0);
			respond(status, "{}", 200, OK_TIMETABLE);
			assertThat(timetable(new AtomicInteger()).extract(1L, IMAGE).classes()).as("status " + status).hasSize(1);
			assertThat(requests.get()).as("status " + status).isEqualTo(2);
		}
	}

	@Test
	void threeTransientFailuresEndAsProviderError(CapturedOutput output) {
		respond(503, "{\"error\":\"overloaded\"}");
		AtomicInteger limiterCalls = new AtomicInteger();

		assertThatThrownBy(() -> timetable(limiterCalls).extract(1L, IMAGE)).isInstanceOfSatisfying(ApiException.class, e -> {
			assertThat(e.getStatus()).isEqualTo(HttpStatus.BAD_GATEWAY);
			assertThat(e.getCode()).isEqualTo("AI_PROVIDER_ERROR");
		});

		assertThat(requests.get()).isEqualTo(3);
		assertThat(limiterCalls.get()).isEqualTo(1);
		assertThat(output.getOut()).contains("attempt=3 status=503").contains("Gemini 호출 최종 실패 attempts=3 오류=AI_PROVIDER_ERROR")
				.doesNotContain(SECRET_KEY);
	}

	@Test
	void keyOrRequestProblemsAreNotRetried(CapturedOutput output) {
		for (int status : new int[] { 400, 401, 403, 404 }) {
			script.clear();
			requests.set(0);
			respond(status, "{\"error\":\"nope\"}");
			assertThatThrownBy(() -> timetable(new AtomicInteger()).extract(1L, IMAGE)).isInstanceOfSatisfying(ApiException.class,
					e -> assertThat(e.getCode()).isEqualTo("AI_PROVIDER_ERROR"));
			assertThat(requests.get()).as("status " + status).isEqualTo(1);
		}
		assertThat(output.getOut()).contains("attempt=1 status=403").contains("Gemini 호출 최종 실패 attempts=1");
	}

	@Test
	void backoffWaitsBeforeEachRetry() {
		respond(503, "{}", 503, "{}", 200, OK_TIMETABLE);
		GeminiTimetableAnalyzer analyzer = new GeminiTimetableAnalyzer(properties(Duration.ofSeconds(10), Duration.ofMillis(200)));
		new TimetableExtractService(analyzer, userId -> { }, 1024).extract(1L, IMAGE);

		// 첫 대기는 기본 대기(200ms), 두 번째는 2.5배(500ms).
		long first = Duration.ofNanos(arrivals.get(1) - arrivals.get(0)).toMillis();
		long second = Duration.ofNanos(arrivals.get(2) - arrivals.get(1)).toMillis();
		assertThat(first).isBetween(190L, 450L);
		assertThat(second).isBetween(490L, 900L);
	}

	@Test
	void retriesNeverExceedTheOverallTimeout() {
		respond(503, "{}");
		// 전체 제한 1초인데 재시도 대기는 5초 → 다시 시도할 시간이 없으므로 한 번만 부르고 끝낸다.
		GeminiTimetableAnalyzer analyzer = new GeminiTimetableAnalyzer(properties(Duration.ofSeconds(1), Duration.ofSeconds(5)));
		long started = System.nanoTime();
		assertThatThrownBy(() -> new TimetableExtractService(analyzer, userId -> { }, 1024).extract(1L, IMAGE))
				.isInstanceOfSatisfying(ApiException.class, e -> assertThat(e.getCode()).isEqualTo("AI_PROVIDER_ERROR"));
		assertThat(requests.get()).isEqualTo(1);
		assertThat(Duration.ofNanos(System.nanoTime() - started)).isLessThan(Duration.ofSeconds(3));
	}

	@Test
	void malformedJsonIsRetriedOnlyOnce() {
		respond(200, envelope("{\"classes\": [ {"));
		assertThatThrownBy(() -> timetable(new AtomicInteger()).extract(1L, IMAGE)).isInstanceOfSatisfying(ApiException.class,
				e -> assertThat(e.getCode()).isEqualTo("AI_INVALID_RESPONSE"));
		assertThat(requests.get()).isEqualTo(2);

		// 첫 응답이 깨졌어도 두 번째가 정상이면 성공한다.
		script.clear();
		requests.set(0);
		respond(200, envelope("{\"classes\": [ {"), 200, OK_TIMETABLE);
		assertThat(timetable(new AtomicInteger()).extract(1L, IMAGE).classes()).hasSize(1);
	}

	@Test
	void connectionFailureIsRetriedThenFails(CapturedOutput output) {
		GeminiScheduleAnalyzer analyzer = new GeminiScheduleAnalyzer(
				new GeminiProperties(SECRET_KEY, null, Duration.ofSeconds(5), "http://127.0.0.1:1", null, null, Duration.ofMillis(10)));
		assertThatThrownBy(() -> analyzer.analyze(new AnalysisInput(IMAGE, "image/png", "Asia/Seoul")))
				.isInstanceOfSatisfying(ScheduleAnalysisException.class, e -> assertThat(e.getCode()).isEqualTo("AI_PROVIDER_ERROR"));
		assertThat(output.getOut()).contains("attempt=1 status=- 오류=I/O 오류").contains("attempt=3 status=- 오류=I/O 오류")
				.contains("최종 실패 attempts=3").doesNotContain(SECRET_KEY);
	}

	@Test
	void scheduleAnalyzerRetriesToo() {
		respond(429, "{}", 200, OK_SCHEDULE);
		GeminiScheduleAnalyzer analyzer = new GeminiScheduleAnalyzer(properties(Duration.ofSeconds(10), Duration.ofMillis(20)));
		var result = analyzer.analyze(new AnalysisInput(IMAGE, "image/png", "Asia/Seoul"));
		assertThat(result.candidates()).hasSize(1);
		assertThat(requests.get()).isEqualTo(2);
	}

	@Test
	void logOnlyKeepsTheFirst200CharactersOfTheResponse(CapturedOutput output) {
		String longBody = "{\"error\":\"" + "가".repeat(500) + "ZZZEND\"}";
		respond(403, longBody);
		assertThatThrownBy(() -> timetable(new AtomicInteger()).extract(1L, IMAGE)).isInstanceOf(ApiException.class);
		assertThat(output.getOut()).contains("가".repeat(150)).doesNotContain("가".repeat(300)).doesNotContain("ZZZEND");
	}

}

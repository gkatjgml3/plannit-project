package com.planit;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;

import com.planit.analysis.analyzer.FakeScheduleAnalyzer;
import com.planit.analysis.analyzer.GeminiProperties;
import com.planit.analysis.analyzer.GeminiScheduleAnalyzer;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.boot.WebApplicationType;
import org.springframework.boot.builder.SpringApplicationBuilder;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import org.springframework.context.ConfigurableApplicationContext;
import org.springframework.context.annotation.ComponentScan;
import org.springframework.context.annotation.Configuration;

/**
 * Gemini 키를 찾는 순서(키 파일 → 환경변수)와 분석기 선택을 확인한다.
 * 임시 폴더를 사용자 폴더(user.home)처럼 쓰고 가짜 키 값만 쓰며, 실제 사용자 폴더의 파일은 읽지 않는다.
 * 실제 설정 파일(application.yml)의 spring.config.import와 ${user.home} 풀이를 그대로 거친다.
 */
@ExtendWith(OutputCaptureExtension.class)
class GeminiKeyFileTest {

	private static final String FILE_KEY = "FAKE-FILE-KEY-aaaa1111";
	private static final String ENV_KEY = "FAKE-ENV-KEY-bbbb2222";

	@Configuration
	@EnableConfigurationProperties(GeminiProperties.class)
	@ComponentScan("com.planit.analysis.analyzer")
	static class Cfg {
	}

	/** 키 파일을 임시 사용자 폴더에 만든다(내용은 가짜 키). value가 null이면 파일을 만들지 않는다. */
	private static Path home(Path dir, String fileLine) throws IOException {
		if (fileLine != null) {
			Path file = dir.resolve(".planit").resolve("gemini.local.properties");
			Files.createDirectories(file.getParent());
			Files.writeString(file, fileLine + System.lineSeparator(), StandardCharsets.UTF_8);
		}
		return dir;
	}

	/** 같은 설정을 거쳐 최소한의 앱을 띄운다. env는 환경변수 GEMINI_API_KEY 값처럼 쓰는 가짜 값. */
	private static ConfigurableApplicationContext start(Path userHome, String env, String analyzer, String profile) {
		List<String> args = new ArrayList<>();
		args.add("--user.home=" + userHome);
		args.add("--planit.ai.gemini.env-api-key=" + (env == null ? "" : env));
		if (analyzer != null) {
			args.add("--AI_ANALYZER=" + analyzer);
			args.add("--planit.ai.analyzer=" + analyzer);
		}
		if (profile != null) {
			args.add("--spring.profiles.active=" + profile);
		}
		return new SpringApplicationBuilder(Cfg.class).web(WebApplicationType.NONE).run(args.toArray(String[]::new));
	}

	@Test
	void keyFileIsUsed(@TempDir Path dir) throws Exception {
		try (var context = start(home(dir, "planit.ai.gemini.api-key=" + FILE_KEY), null, "gemini", null)) {
			assertThat(context.getBean(GeminiProperties.class).apiKey()).isEqualTo(FILE_KEY);
			assertThat(context.getBeansOfType(GeminiScheduleAnalyzer.class)).hasSize(1);
		}
	}

	@Test
	void environmentVariableIsUsedWhenFileIsMissingAndServerStillStarts(@TempDir Path dir) {
		try (var context = start(dir, ENV_KEY, "gemini", null)) {
			assertThat(context.getBean(GeminiProperties.class).apiKey()).isEqualTo(ENV_KEY);
		}
	}

	@Test
	void fileKeyWinsOverEnvironmentVariable(@TempDir Path dir) throws Exception {
		try (var context = start(home(dir, "planit.ai.gemini.api-key=" + FILE_KEY), ENV_KEY, "gemini", null)) {
			assertThat(context.getBean(GeminiProperties.class).apiKey()).isEqualTo(FILE_KEY);
		}
	}

	@Test
	void blankFileValueFallsBackToEnvironmentVariable(@TempDir Path dir) throws Exception {
		try (var context = start(home(dir, "planit.ai.gemini.api-key="), ENV_KEY, "gemini", null)) {
			assertThat(context.getBean(GeminiProperties.class).apiKey()).isEqualTo(ENV_KEY);
		}
	}

	@Test
	void noKeyWithGeminiFailsStartupWithClearMessageWithoutAnyKey(@TempDir Path dir) {
		assertThatThrownBy(() -> start(dir, null, "gemini", null).close()).satisfies(e -> {
			Throwable root = e;
			while (root.getCause() != null) {
				root = root.getCause();
			}
			assertThat(root.getMessage()).contains(".planit/gemini.local.properties").contains("planit.ai.gemini.api-key=")
					.contains("GEMINI_API_KEY").doesNotContain(FILE_KEY).doesNotContain(ENV_KEY);
		});
	}

	@Test
	void localProfileWithoutAnalyzerChoosesGeminiWhenKeyFileExists(@TempDir Path dir, CapturedOutput output) throws Exception {
		try (var context = start(home(dir, "planit.ai.gemini.api-key=" + FILE_KEY), null, null, "local")) {
			assertThat(context.getBeansOfType(GeminiScheduleAnalyzer.class)).hasSize(1);
			assertThat(context.getBeansOfType(FakeScheduleAnalyzer.class)).isEmpty();
		}
		assertThat(output.getAll()).contains("AI 분석기: gemini").doesNotContain(FILE_KEY);
	}

	@Test
	void localProfileWithoutAnalyzerChoosesGeminiWhenOnlyEnvironmentKeyExists(@TempDir Path dir) {
		try (var context = start(dir, ENV_KEY, null, "local")) {
			assertThat(context.getBeansOfType(GeminiScheduleAnalyzer.class)).hasSize(1);
		}
	}

	@Test
	void localProfileWithoutAnyKeyUsesFakeAndStillStarts(@TempDir Path dir, CapturedOutput output) {
		try (var context = start(dir, null, null, "local")) {
			assertThat(context.getBeansOfType(FakeScheduleAnalyzer.class)).hasSize(1);
			assertThat(context.getBeansOfType(GeminiScheduleAnalyzer.class)).isEmpty();
		}
		assertThat(output.getAll()).contains("AI 분석기: fake");
	}

	@Test
	void explicitFakeBeatsKeyInLocalProfile(@TempDir Path dir) throws Exception {
		try (var context = start(home(dir, "planit.ai.gemini.api-key=" + FILE_KEY), null, "fake", "local")) {
			assertThat(context.getBeansOfType(FakeScheduleAnalyzer.class)).hasSize(1);
			assertThat(context.getBeansOfType(GeminiScheduleAnalyzer.class)).isEmpty();
		}
	}

	@Test
	void defaultProfileKeepsFakeEvenWhenKeyExists(@TempDir Path dir) throws Exception {
		try (var context = start(home(dir, "planit.ai.gemini.api-key=" + FILE_KEY), ENV_KEY, null, null)) {
			assertThat(context.getBeansOfType(FakeScheduleAnalyzer.class)).hasSize(1);
			assertThat(context.getBeansOfType(GeminiScheduleAnalyzer.class)).isEmpty();
		}
	}


	/**
	 * 입력값: 없음(application.yml을 읽는다).
	 * 출력값: 없음.
	 * 기능: 기본 모델·제한 시간이 gemini-3.5-flash-lite / 60초로 설정 파일과 코드에 같이 들어 있는지 확인한다.
	 */
	@Test
	void defaultModelAndTimeoutAreInSyncBetweenYamlAndCode() {
		org.springframework.beans.factory.config.YamlPropertiesFactoryBean yaml = new org.springframework.beans.factory.config.YamlPropertiesFactoryBean();
		yaml.setResources(new org.springframework.core.io.ClassPathResource("application.yml"));
		java.util.Properties props = yaml.getObject();
		assertThat(props.getProperty("planit.ai.gemini.model")).isEqualTo("${GEMINI_MODEL:gemini-3.5-flash-lite}");
		assertThat(props.getProperty("planit.ai.gemini.timeout")).isEqualTo("${GEMINI_TIMEOUT:60s}");
		assertThat(GeminiProperties.DEFAULT_MODEL).isEqualTo("gemini-3.5-flash-lite");
		assertThat(GeminiProperties.DEFAULT_TIMEOUT).isEqualTo(java.time.Duration.ofSeconds(60));
	}
}

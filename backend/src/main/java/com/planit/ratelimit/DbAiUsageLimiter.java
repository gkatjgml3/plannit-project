package com.planit.ratelimit;

import java.time.Clock;
import java.time.LocalDate;
import java.time.ZoneId;

import com.planit.common.ApiException;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * 하루 사진 분석 횟수 제한. 횟수는 DB(ai_usage, ai_usage_total)에 적어 서버를 다시 시작해도 유지된다.
 * 사용자별 한도(planit.ai.daily-limit-per-user, 기본 10)와 전체 한도(planit.ai.daily-limit-total, 기본 200)를 함께 지키며, 0이면 그 한도는 없다.
 * 한도가 없어도(0) 횟수는 센다. 날짜는 Asia/Seoul 기준이라 한국 시간 자정에 새로 시작한다.
 * 올리기는 "한도 미만일 때만 올리는" UPDATE 한 문장이라 동시에 요청해도 한도를 넘지 않는다. 두 한도 중 하나라도 막히면 둘 다 되돌린다.
 */
@Component
public class DbAiUsageLimiter implements AiUsageLimiter {

	public static final ZoneId SEOUL = ZoneId.of("Asia/Seoul");

	private final JdbcTemplate jdbc;
	private final TransactionTemplate tx;
	private final int perUserLimit;
	private final int totalLimit;
	private final Clock clock;

	@Autowired
	public DbAiUsageLimiter(JdbcTemplate jdbc, PlatformTransactionManager transactionManager,
			@Value("${planit.ai.daily-limit-per-user:10}") int perUserLimit,
			@Value("${planit.ai.daily-limit-total:200}") int totalLimit) {
		this(jdbc, transactionManager, perUserLimit, totalLimit, Clock.system(SEOUL));
	}

	public DbAiUsageLimiter(JdbcTemplate jdbc, PlatformTransactionManager transactionManager, int perUserLimit, int totalLimit,
			Clock clock) {
		this.jdbc = jdbc;
		// 부르는 쪽 트랜잭션과 따로 확정한다(분석 요청이 나중에 실패해도 이미 쓴 호출로 센다).
		this.tx = new TransactionTemplate(transactionManager);
		this.tx.setPropagationBehavior(TransactionDefinition.PROPAGATION_REQUIRES_NEW);
		this.perUserLimit = Math.max(perUserLimit, 0);
		this.totalLimit = Math.max(totalLimit, 0);
		this.clock = clock;
	}

	@Override
	public void acquire(Long userId) {
		acquire(userId, LocalDate.now(clock));
	}

	/** 입력값: 사용자 id, 센 날짜 / 기능: acquire와 같지만 날짜를 직접 정한다(테스트에서 날짜 경계를 확인할 때 쓴다). */
	public void acquire(Long userId, LocalDate date) {
		tx.executeWithoutResult(status -> {
			jdbc.update("insert into ai_usage (user_id, usage_date, request_count) values (?, ?, 0) on conflict do nothing",
					userId, date);
			jdbc.update("insert into ai_usage_total (usage_date, request_count) values (?, 0) on conflict do nothing", date);
			int user = jdbc.update("update ai_usage set request_count = request_count + 1 "
					+ "where user_id = ? and usage_date = ? and (? = 0 or request_count < ?)", userId, date, perUserLimit,
					perUserLimit);
			if (user == 0) {
				throw new ApiException(HttpStatus.TOO_MANY_REQUESTS, "AI_DAILY_LIMIT_REACHED",
						"오늘 사진 분석 가능 횟수(" + perUserLimit + "회)를 모두 썼어요. 내일 다시 시도해 주세요.");
			}
			int total = jdbc.update("update ai_usage_total set request_count = request_count + 1 "
					+ "where usage_date = ? and (? = 0 or request_count < ?)", date, totalLimit, totalLimit);
			if (total == 0) {
				// 예외로 트랜잭션이 되돌려지므로 위에서 올린 사용자 횟수도 함께 취소된다.
				throw new ApiException(HttpStatus.TOO_MANY_REQUESTS, "AI_DAILY_LIMIT_REACHED",
						"오늘은 서비스 전체 사진 분석 가능 횟수에 도달했어요. 내일 다시 시도해 주세요.");
			}
		});
	}

}

package com.planit.team;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayDeque;
import java.util.Deque;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ConcurrentMap;

import com.planit.common.ApiException;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;

/**
 * 초대 코드를 무작정 대입해 보는 시도를 막는 장치.
 * 사용자마다 최근 {@code window} 동안 틀린 코드 입력 횟수를 세고, {@code maxFailures}번에 이르면
 * 가장 오래된 실패로부터 {@code window}가 지날 때까지 그 사용자의 참여 시도를 429로 막는다(맞는 코드도 막음).
 * 기록은 서버 메모리에만 있어서 서버를 다시 켜면 비워지고, 서버가 여러 대면 대수만큼 시도가 늘어난다(간단한 방어).
 */
@Component
public class JoinAttemptLimiter {

	private final int maxFailures;
	private final Duration window;
	private final Clock clock;
	private final ConcurrentMap<Long, Deque<Instant>> failures = new ConcurrentHashMap<>();

	@Autowired
	public JoinAttemptLimiter(TeamProperties properties) {
		this(properties.joinMaxFailures(), properties.joinFailureWindow(), Clock.systemUTC());
	}

	public JoinAttemptLimiter(int maxFailures, Duration window, Clock clock) {
		this.maxFailures = maxFailures;
		this.window = window;
		this.clock = clock;
	}

	/** 입력값: 사용자 id / 출력값: 없음 / 기능: 이미 막힌 사용자면 429 TOO_MANY_JOIN_ATTEMPTS. */
	public void checkAllowed(Long userId) {
		Deque<Instant> recent = failures.get(userId);
		if (recent == null) {
			return;
		}
		synchronized (recent) {
			prune(recent);
			if (recent.size() >= maxFailures) {
				long minutes = Math.max(1, Duration.between(clock.instant(), recent.peekFirst().plus(window)).toMinutes() + 1);
				throw new ApiException(HttpStatus.TOO_MANY_REQUESTS, "TOO_MANY_JOIN_ATTEMPTS",
						"초대 코드를 너무 많이 틀렸습니다. 약 " + minutes + "분 뒤에 다시 시도하세요.");
			}
		}
	}

	/** 입력값: 사용자 id / 출력값: 없음 / 기능: 틀린 코드 입력 한 번을 기록한다. */
	public void recordFailure(Long userId) {
		Deque<Instant> recent = failures.computeIfAbsent(userId, id -> new ArrayDeque<>());
		synchronized (recent) {
			prune(recent);
			recent.addLast(clock.instant());
		}
	}

	private void prune(Deque<Instant> recent) {
		Instant cutoff = clock.instant().minus(window);
		while (!recent.isEmpty() && !recent.peekFirst().isAfter(cutoff)) {
			recent.pollFirst();
		}
	}

}

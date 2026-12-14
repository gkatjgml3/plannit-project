package com.planit.team;

import java.time.Duration;

/**
 * joinMaxFailures: 한 사용자가 failureWindow 안에 틀린 초대 코드를 입력할 수 있는 횟수. 넘으면 그 사용자의 참여 시도를 잠시 막는다.
 * failureWindow: 틀린 시도를 세는 기간이자 막는 기간.
 */
@org.springframework.boot.context.properties.ConfigurationProperties("planit.teams")
public record TeamProperties(Integer joinMaxFailures, Duration joinFailureWindow) {

	public TeamProperties {
		joinMaxFailures = joinMaxFailures == null ? 5 : joinMaxFailures;
		joinFailureWindow = joinFailureWindow == null ? Duration.ofMinutes(10) : joinFailureWindow;
	}

}

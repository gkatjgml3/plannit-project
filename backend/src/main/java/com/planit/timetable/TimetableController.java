package com.planit.timetable;

import com.planit.common.ApiExamples;
import com.planit.common.CurrentUser;
import com.planit.timetable.TimetableDtos.TimetableRequest;
import com.planit.timetable.TimetableDtos.TimetableResponse;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.media.Content;
import io.swagger.v3.oas.annotations.media.ExampleObject;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;

import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/timetable")
@Tag(name = "시간표", description = "내 개인 시간표 하나. 수업, 교시별 시각, 점심시간, 조회·청소·종례 시각을 저장한다.")
public class TimetableController {

	private final TimetableService timetableService;

	public TimetableController(TimetableService timetableService) {
		this.timetableService = timetableService;
	}

	/** 입력값: 액세스 토큰 / 출력값: 내 시간표(없으면 빈 시간표) / 기능: 저장된 시간표를 돌려준다. */
	@GetMapping
	@Operation(summary = "내 시간표 조회", description = "저장된 시간표가 없으면 classes·periodTimes가 빈 목록인 빈 시간표를 돌려준다(404 아님).")
	@ApiResponse(responseCode = "200", content = @Content(examples = {
			@ExampleObject(name = "저장된 시간표", value = ApiExamples.TIMETABLE),
			@ExampleObject(name = "저장 전(빈 시간표)", value = ApiExamples.TIMETABLE_EMPTY) }))
	public TimetableResponse get(@AuthenticationPrincipal Jwt jwt) {
		return timetableService.get(CurrentUser.id(jwt));
	}

	/** 입력값: 시간표 전체 / 출력값: 저장한 시간표 / 기능: 시간표를 통째로 교체한다. */
	@PutMapping
	@Operation(summary = "내 시간표 교체", description = "수업·교시 시간·점심·조회/청소/종례를 통째로 바꾼다(빠진 항목은 비어 있는 것으로 저장). "
			+ "요일은 MON~FRI, 교시는 1~10, 수업 id는 서버가 요일·교시 순으로 1부터 다시 매긴다. 시각은 HH:mm.\n\n"
			+ "오류: 400 VALIDATION_FAILED(과목명 없음·50자 초과 등), 400 INVALID_DAY, 400 INVALID_PERIOD, 400 INVALID_COLOR, "
			+ "400 INVALID_TIME, 400 TIMETABLE_DUPLICATE_CLASS(같은 요일·교시에 수업 둘), 400 TIMETABLE_DUPLICATE_PERIOD, "
			+ "400 INVALID_TIME_RANGE(시작이 종료보다 늦거나 같음), 400 TIMETABLE_PERIOD_OVERLAP(교시 시간이 겹침)")
	@io.swagger.v3.oas.annotations.parameters.RequestBody(content = @Content(examples = @ExampleObject(value = ApiExamples.TIMETABLE_REQUEST)))
	@ApiResponse(responseCode = "200", content = @Content(examples = @ExampleObject(value = ApiExamples.TIMETABLE)))
	@ApiResponse(responseCode = "400", content = @Content(examples = @ExampleObject(value = """
			{"code": "TIMETABLE_DUPLICATE_CLASS", "message": "MON요일 1교시에 수업이 둘 이상입니다."}""")))
	public TimetableResponse replace(@AuthenticationPrincipal Jwt jwt, @Valid @RequestBody TimetableRequest request) {
		return timetableService.replace(CurrentUser.id(jwt), request);
	}

}

package com.planit.timetable.extract;

import java.io.IOException;
import java.io.UncheckedIOException;

import com.planit.common.ApiException;
import com.planit.common.ApiExamples;
import com.planit.common.CurrentUser;
import com.planit.timetable.extract.TimetableExtractDtos.ExtractResponse;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.media.Content;
import io.swagger.v3.oas.annotations.media.ExampleObject;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.tags.Tag;

import org.springframework.http.MediaType;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestPart;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

@RestController
@RequestMapping("/api/timetable")
@Tag(name = "시간표", description = "내 개인 시간표 하나. 수업, 교시별 시각, 점심시간, 조회·청소·종례 시각을 저장한다.")
public class TimetableExtractController {

	private final TimetableExtractService extractService;

	public TimetableExtractController(TimetableExtractService extractService) {
		this.extractService = extractService;
	}

	/**
	 * 입력값: multipart의 image 파일(JPEG·PNG·WEBP, 10MB 이하)
	 * 출력값: 200과 읽은 시간표(저장하지 않음)
	 * 기능: 시간표 사진을 AI로 읽어 수업·교시 시간·점심·조회/청소/종례를 돌려준다. 이미지는 저장하지 않고 메모리에서만 쓴다.
	 */
	@PostMapping(path = "/extract", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
	@Operation(summary = "시간표 사진 읽기(저장 안 함)", description = "시간표 사진을 AI(Gemini)로 읽어 수업·교시 시간·점심시간·조회/청소/종례 시각을 돌려준다. "
			+ "시간표를 저장하지 않으므로 사용자가 확인한 뒤 PUT /api/timetable로 저장한다. 이미지는 저장하지 않는다. 동기 응답이며 최대 AI 제한 시간(기본 60초)까지 걸릴 수 있다.\n\n"
			+ "day는 MON~FRI, period는 1~10. 비어 있는 칸은 classes에 없다. 읽지 못한 값은 비우거나 uncertain=true로 표시한다. "
			+ "여러 교시에 걸친 병합 칸은 걸친 교시마다 같은 title로 한 항목씩 들어 있고 warnings로 알린다. 같은 요일·교시 중복은 앞의 것만 남는다. "
			+ "제목이 50자를 넘으면 자르지 않고 uncertain=true로 표시한다. 표가 아니거나 아무것도 못 읽으면 200으로 classes=[]와 warnings 안내를 돌려준다.\n\n"
			+ "일정 사진 분석과 합쳐 사용자별·전체 하루 횟수 제한이 있다.\n\n"
			+ "오류: 400 INVALID_IMAGE(없음·형식·용량), 429 AI_DAILY_LIMIT_REACHED, 504 AI_TIMEOUT, 502 AI_PROVIDER_ERROR, 502 AI_INVALID_RESPONSE")
	@ApiResponse(responseCode = "200", content = @Content(examples = {
			@ExampleObject(name = "읽은 시간표", value = ApiExamples.TIMETABLE_EXTRACT),
			@ExampleObject(name = "표가 아닌 사진", value = ApiExamples.TIMETABLE_EXTRACT_NOT_A_TABLE) }))
	@ApiResponse(responseCode = "400", content = @Content(examples = @ExampleObject(value = """
			{"code": "INVALID_IMAGE", "message": "JPEG, PNG, WEBP 이미지만 올릴 수 있습니다."}""")))
	@ApiResponse(responseCode = "504", content = @Content(examples = @ExampleObject(value = """
			{"code": "AI_TIMEOUT", "message": "AI 분석 시간이 초과되었습니다. 다시 시도하세요."}""")))
	@ApiResponse(responseCode = "502", content = @Content(examples = @ExampleObject(value = """
			{"code": "AI_PROVIDER_ERROR", "message": "AI 분석에 실패했습니다. 잠시 후 다시 시도하세요."}""")))
	public ExtractResponse extract(@AuthenticationPrincipal Jwt jwt, @Parameter(description = "시간표 사진 파일") @RequestPart(name = "image", required = false) MultipartFile image) {
		if (image == null) {
			throw ApiException.badRequest("INVALID_IMAGE", "image 파일을 보내 주세요.");
		}
		try {
			return extractService.extract(CurrentUser.id(jwt), image.getBytes());
		}
		catch (IOException e) {
			throw new UncheckedIOException("업로드한 이미지를 읽지 못했습니다.", e);
		}
	}

}

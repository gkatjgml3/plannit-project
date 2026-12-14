package com.planit.config;

import java.util.List;

import org.springframework.boot.context.properties.ConfigurationProperties;

/**
 * allowedOrigins: 브라우저에서 API를 호출할 수 있는 주소 목록(CORS_ALLOWED_ORIGINS, 쉼표로 구분).
 * 비어 있으면 어떤 주소도 허용하지 않는다(운영 기본값).
 */
@ConfigurationProperties("planit.cors")
public record CorsProperties(List<String> allowedOrigins) {

	public CorsProperties {
		allowedOrigins = allowedOrigins == null ? List.of()
				: allowedOrigins.stream().map(String::trim).filter(origin -> !origin.isEmpty()).toList();
	}

}

# PLANIT 백엔드 컨테이너 이미지. Render 등에서 root directory를 backend로 두고 빌드한다.
# 비밀값(DB 비밀번호, JWT_SECRET, Gemini 키)은 이미지에 넣지 않고 실행할 때 환경변수로 넘긴다.

# 1단계: jar 만들기 (JDK 17)
FROM eclipse-temurin:17-jdk AS build
WORKDIR /app
COPY gradlew settings.gradle build.gradle ./
COPY gradle ./gradle
RUN chmod +x gradlew
# 소스보다 먼저 받아 두면 소스만 바뀐 재빌드에서 의존성 내려받기를 건너뛴다.
RUN ./gradlew --no-daemon dependencies > /dev/null 2>&1 || true
COPY src ./src
RUN ./gradlew --no-daemon bootJar -x test \
    && cp build/libs/*.jar app.jar \
    && rm -f build/libs/*-plain.jar

# 2단계: 실행 (JRE 17, 가벼운 이미지)
FROM eclipse-temurin:17-jre
WORKDIR /app
RUN useradd --system --no-create-home planit \
    && mkdir -p /app/data && chown planit /app/data
COPY --from=build /app/app.jar app.jar
USER planit

# 무료 호스팅(메모리 512MB)에서 뜨도록 기본 JVM 옵션을 둔다. 환경변수 JAVA_TOOL_OPTIONS로 덮어쓸 수 있다.
ENV JAVA_TOOL_OPTIONS="-XX:MaxRAMPercentage=65 -XX:+UseSerialGC -Xss512k"
# 호스팅이 정해 주는 포트는 환경변수 PORT로 들어온다(application.yml의 server.port=${PORT:8080}).
EXPOSE 8080
# 프로필을 따로 정하지 않으면 운영(기본) 설정으로 뜬다.
ENTRYPOINT ["java", "-jar", "/app/app.jar"]

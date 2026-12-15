# 플랜잇 백엔드

Spring Boot 4 · Java 17 · PostgreSQL · Flyway · JWT(액세스 + 리프레시)

## 실행 준비

1. **Java 17 이상** (`java -version`으로 확인)
2. **PostgreSQL 16**에 DB와 계정을 만듭니다.

   ```sql
   create role planit login password 'planit';
   create database planit owner planit;
   ```

## 실행과 테스트

```bash
./gradlew bootRun   # 개발 서버 (http://localhost:8080). Windows에서는 gradlew.bat
./gradlew test      # 테스트 (H2 메모리 DB 사용, PostgreSQL 없어도 됨)
```

- `gradlew bootRun`은 `SPRING_PROFILES_ACTIVE`를 따로 주지 않으면 **local 프로필**로 실행합니다. local 프로필에는 내 컴퓨터용 DB 계정(`planit`/`planit`)과 고정 JWT 키가 들어 있고 API 문서가 열립니다.
- **운영**은 빌드한 jar를 기본 프로필(프로필 없음)로 실행합니다. 기본 프로필에는 비밀값 기본값이 없어서 `DB_URL`·`DB_USERNAME`·`DB_PASSWORD`·`JWT_SECRET`이 없으면 서버가 시작되지 않습니다.
- **dev 프로필**(`SPRING_PROFILES_ACTIVE=dev`)은 공용 개발 서버용입니다. 비밀값은 운영처럼 환경변수로 받고 API 문서만 엽니다.
- 서버가 시작되면 Flyway가 `src/main/resources/db/migration`의 SQL로 테이블을 만들고, JPA는 엔티티와 테이블이 맞는지만 검사합니다(`ddl-auto: validate`). 테이블을 바꿀 때는 이미 적용된 파일을 고치지 말고 `V14__설명.sql`처럼 새 파일을 추가하세요.

> 프로젝트가 OneDrive 폴더 안에 있으면 `build/` 파일이 잠겨 `Unable to delete directory ... build` 오류로 빌드가 실패할 수 있습니다. 코드 문제가 아니므로 `build` 폴더를 지운 뒤 다시 실행하세요.

## API 문서

local·dev 프로필에서 서버를 띄우면 열립니다. 운영(기본) 프로필에서는 닫혀 있습니다(404).

- Swagger UI: http://localhost:8080/swagger-ui
- OpenAPI JSON: http://localhost:8080/v3/api-docs

모든 API에 요청·응답 예시와 오류 코드가 적혀 있습니다. Swagger UI 오른쪽 위 **Authorize**에 로그인으로 받은 accessToken을 넣으면 바로 호출해 볼 수 있습니다.

## 환경변수

| 환경변수 | 기본값 | 설명 |
| --- | --- | --- |
| `SPRING_PROFILES_ACTIVE` | (bootRun은 `local`) | `local`·`dev`·없음(운영) |
| `DB_URL` | 운영: 필수 / local: `jdbc:postgresql://localhost:5432/planit` | DB 주소 |
| `DB_USERNAME` | 운영: 필수 / local: `planit` | DB 계정 |
| `DB_PASSWORD` | 운영: 필수 / local: `planit` | DB 비밀번호 |
| `JWT_SECRET` | 운영·dev: **필수** / local: 고정 개발용 값 | 토큰 서명 키(32바이트 이상). 없으면 서버가 시작되지 않음 |
| `JWT_ACCESS_TOKEN_TTL` | `30m` | 액세스 토큰 유효 시간 |
| `JWT_REFRESH_TOKEN_TTL` | `14d` | 리프레시 토큰 유효 시간 |
| `CORS_ALLOWED_ORIGINS` | 운영·dev: 비어 있음(허용 안 함) / local: `http://localhost:4173,http://127.0.0.1:4173` | 브라우저에서 `/api/**`·`/health`를 호출할 수 있는 주소(쉼표로 구분) |
| `AI_ANALYZER` | 운영·dev: `fake` / local: `auto` | 사용할 AI 분석기: `fake`(개발·테스트용), `gemini`, `auto`(키가 있으면 `gemini`, 없으면 `fake`) |
| `AI_DAILY_LIMIT_PER_USER` | 운영·dev: `10` / local: `0` | 사용자 한 명이 하루에 쓸 수 있는 사진 분석 횟수(일정 사진 분석 + 시간표 사진 읽기 합산). `0`이면 제한 없음. 넘으면 `429 AI_DAILY_LIMIT_REACHED` |
| `AI_DAILY_LIMIT_TOTAL` | 운영·dev: `200` / local: `0` | 모든 사용자를 합친 하루 사진 분석 횟수 상한. `0`이면 제한 없음 |
| `PORT` | `8080` | 서버가 뜰 포트. Render 같은 호스팅이 정해 줌 |
| `JAVA_TOOL_OPTIONS` | Docker 이미지: `-XX:MaxRAMPercentage=65 -XX:+UseSerialGC -Xss512k` | JVM 옵션. 메모리 512MB 무료 호스팅에 맞춘 기본값이며 환경변수로 덮어씀 |
| `DEMO_DATA_ENABLED` | local: `true` / 그 밖: 동작 안 함 | local 프로필에서 시작할 때 데모 데이터를 만든다. 끄려면 `false` |
| `GEMINI_API_KEY` | 없음 | Gemini 키(보조 방법). 키 파일(`~/.planit/gemini.local.properties`의 `planit.ai.gemini.api-key`)이 없거나 비어 있을 때 쓴다. `AI_ANALYZER=gemini`인데 둘 다 없으면 서버가 시작되지 않음 |
| `GEMINI_MODEL` | `gemini-3.5-flash-lite` | 사용할 Gemini 모델(키 파일의 `planit.ai.gemini.model`로도 바꿀 수 있음) |
| `GEMINI_TIMEOUT` | `60s` | Gemini 호출 한 번의 제한 시간. 넘으면 `AI_TIMEOUT` |
| `AI_FAKE_DELAY` | `0s` | 가짜 분석기가 분석마다 기다릴 시간(비동기 확인용, 예: `3s`) |
| `AI_FAKE_FAIL_FIRST` | `0` | 가짜 분석기가 서버 시작 후 처음 N번 분석을 실패시킴(재시도 확인용) |
| `ANALYSIS_WORKER_THREADS` | `2` | 분석 실행기 스레드 수 |
| `ANALYSIS_PROCESSING_TIMEOUT` | `5m` | 이 시간보다 오래 `processing`에 머문 분석은 복구 대상 |
| `IMAGE_STORAGE_TYPE` | `local` | 이미지 저장소: `local`(서버 폴더) 또는 `memory`(테스트용) |
| `IMAGE_STORAGE_DIR` | `data/images` | `local` 저장소 폴더 (git에 올리지 않음) |
| `IMAGE_RETENTION` | `7d` | 확정되지 않은 분석의 원본 이미지 보관 기간 |

그 밖의 세부 값(알림 재시도 횟수·간격, 정리 주기 등)은 `src/main/resources/application.yml`의 `planit.*`에 있습니다.

## 주요 API 흐름

`/health`, `/api/auth/**` 외에는 `Authorization: Bearer <accessToken>`이 필요합니다. 오류는 `{"code": "...", "message": "..."}` 형태입니다. 시간은 ISO 8601로 주고받고, DB에는 `timestamptz`로, 시간대는 `timezone` 필드(기본 `Asia/Seoul`)에 따로 저장합니다.

1. **로그인**: `POST /api/auth/signup` → `POST /api/auth/login` → `{accessToken(30분), refreshToken(14일)}`
2. **토큰 갱신**: 액세스 토큰이 만료되면 `POST /api/auth/refresh {refreshToken}` → 새 토큰 한 쌍. 보낸 리프레시 토큰은 다시 쓸 수 없습니다.
3. **일정**: `POST /api/events`(준비물 `checklist`, 반복 `recurrence` 포함 가능) → `GET /api/events?from=&to=`로 캘린더 조회(반복 회차가 펼쳐져 나옴)
4. **알림**: `PUT /api/events/{id}/settings {reminderAt}` → 그 시각에 알림이 처리되고 `GET /api/notifications`에 나타남
5. **팀**: `POST /api/teams` → `POST /api/teams/{teamId}/members {email}` → `POST /api/teams/{teamId}/events` → 팀원 캘린더에 함께 보이고 다른 팀원에게 변경 알림
6. **이미지 분석**: `POST /api/analyses`(multipart `image`) → **202**와 `pending` → `GET /api/analyses/{id}`로 `needs_review`가 될 때까지 확인 → 후보 수정 → `POST /api/analyses/{id}/confirm {candidateIds}` → 일정 생성, 원본 이미지 삭제

| 메서드 | 경로 | 설명 |
| --- | --- | --- |
| GET | `/health` | 서버·DB 상태 |
| POST | `/api/auth/signup` | 회원가입 `{email, password(8자 이상), name?, username?, agreements?}` (`name`을 빼면 `username`이 이름) |
| POST | `/api/auth/login` | 로그인 `{login, password}` (`login`에 아이디 또는 이메일) → 액세스·리프레시 토큰 |
| POST | `/api/auth/refresh` | 토큰 재발급(리프레시 토큰 교체) |
| POST | `/api/auth/logout` | 리프레시 토큰 폐기 |
| GET | `/api/users/me` | 내 정보 `{id, email, name, username, school, grade}` |
| PUT | `/api/users/me` | 프로필 수정 `{name, school?, grade?}` |
| POST | `/api/events` | 개인 일정 생성 (`Idempotency-Key` 헤더 선택) |
| GET | `/api/events?from=2026-11-01&to=2026-11-30` | 내 개인 일정 + 내가 속한 팀 일정, 반복 회차 펼침 (최대 366일) |
| GET | `/api/events/{id}` | 일정 하나 조회 (반복 일정은 원본) |
| PUT | `/api/events/{id}` | 일정 수정 (`version` 필수, 전체 교체) |
| DELETE | `/api/events/{id}` | 일정 삭제 |
| GET | `/api/events/{id}/shares` | 이 개인 일정이 공유된 그룹 `{teamIds}` (만든 사람만) |
| PUT | `/api/events/{id}/shares` | 공유할 그룹 목록을 통째로 교체 `{teamIds: [...]}` (만든 사람만) |
| PUT | `/api/events/{id}/settings` | 나에게만 적용되는 설정 `{hidden, reminderAt, personalMemo}` |
| POST | `/api/teams` | 팀 생성 `{name, description?, color?}` (만든 사람이 팀장, 초대 코드 발급) |
| GET | `/api/teams` | 내가 속한 팀 (`description`, `color`, `inviteCode` 포함) |
| POST | `/api/teams/join` | 초대 코드로 일반 팀원으로 참여 `{code}` |
| POST | `/api/teams/{teamId}/members` | 팀원 추가 `{email}` (팀장만) |
| GET | `/api/teams/{teamId}/members` | 팀원 목록 |
| DELETE | `/api/teams/{teamId}/members/{userId}` | 본인 탈퇴 또는 팀장이 내보내기 |
| POST | `/api/teams/{teamId}/events` | 팀 일정 생성 |
| GET | `/api/timetable` | 내 시간표 (저장된 것이 없으면 빈 시간표) |
| PUT | `/api/timetable` | 시간표 전체 교체 |
| POST | `/api/timetable/extract` | 시간표 사진을 AI로 읽기(multipart `image`, 저장하지 않음, 응답까지 오래 걸릴 수 있음) |
| POST | `/api/analyses` | 이미지 분석 요청 → 202 (multipart: `image`, 선택 `teamId`, 선택 `timezone`) |
| GET | `/api/analyses/{id}` | 분석 상태와 일정 후보 조회 |
| PUT | `/api/analyses/{id}/candidates/{candidateId}` | 후보 수정 |
| POST | `/api/analyses/{id}/confirm` | 선택한 후보 확정 `{candidateIds: [...]}` |
| POST | `/api/analyses/{id}/retry` | 실패한 분석 다시 시도 → 202 |
| GET | `/api/notifications` | 내 알림 목록 (선택 `status`) |
| POST | `/api/notifications/{id}/read` | 알림 읽음 처리 |

일정 생성 요청 예시:

```json
{
  "title": "수학 학원",
  "startsAt": "2026-11-02T09:00:00+09:00",
  "endsAt": "2026-11-02T10:00:00+09:00",
  "timezone": "Asia/Seoul",
  "location": "본관 302호",
  "category": "ASSIGNMENT",
  "allDay": false,
  "checklist": ["교과서", "필통"],
  "recurrence": {"frequency": "WEEKLY", "interval": 1, "until": "2026-12-31", "byDays": ["MO", "WE"]}
}
```

## 규칙

### 인증

- 액세스 토큰은 HS256 JWT(발급자 `planit`, 기본 30분)입니다. 서명·만료·발급자를 검사합니다.
- 리프레시 토큰은 256비트 임의 문자열이며 DB에는 **SHA-256 해시만** 저장합니다. 재발급할 때마다 새 토큰으로 바뀝니다(rotation).
- 이미 사용한 리프레시 토큰이 다시 오면 탈취로 보고 그 사용자의 리프레시 토큰을 **모두** 폐기합니다(`401 REFRESH_TOKEN_REUSED`). 로그아웃한 토큰은 `401 REFRESH_TOKEN_REVOKED`입니다.
- 로그아웃은 리프레시 토큰만 폐기합니다. 이미 발급된 액세스 토큰은 만료될 때까지 쓸 수 있습니다.
- 비밀번호는 BCrypt로 저장합니다. 로그에는 토큰·비밀번호를 남기지 않습니다.

### 회원가입과 약관 동의

- 요청에 선택 필드 `agreements: {service, privacy, notification}`을 보낼 수 있습니다. 필드가 있으면 `service`(이용약관)와 `privacy`(개인정보)가 모두 `true`여야 하고, 아니면(빠진 값 포함) `400 TERMS_NOT_AGREED`이며 가입되지 않습니다. `notification`(알림 수신)은 선택 동의이며 빠지면 `false`입니다.
- 동의하면 `users.terms_agreed_at`에 동의 시각, `users.notification_agreed`에 알림 수신 동의 여부를 저장합니다. `agreements` 없이 가입하면 `terms_agreed_at`이 비어 있고 기존처럼 동작합니다.
- `GET /api/users/me`는 로그인한 사용자의 `{id, email, name, username, school, grade}`를 돌려줍니다(아이디·학교·학년이 없으면 `null`. 비밀번호 해시·동의 정보는 응답에 없음).

### 아이디와 프로필

- 가입 요청의 `username`(선택)은 영문 소문자·숫자·밑줄 4~20자이며, 대문자로 보내면 소문자로 바꿔 저장합니다. 형식이 틀리면 `400 INVALID_USERNAME`, 이미 있으면 `409 USERNAME_TAKEN`입니다(이메일 중복은 기존대로 `409 EMAIL_TAKEN`). `name`을 빼면 `username`이 이름이 되고, 둘 다 없으면 `400 VALIDATION_FAILED`입니다. 아이디 없이 가입한 기존 사용자는 `username`이 `null`입니다.
- 로그인은 요청 형식을 하나로 합쳤습니다: `{"login": "kim_student", "password": "..."}`. `login`에 `@`가 있으면 이메일, 없으면 아이디(대소문자 무시)로 찾습니다. 기존 `{"email", "password"}`와 `{"username", "password"}`도 그대로 됩니다(`login` → `username` → `email` 순으로 처음 값이 있는 것을 씀). 틀리면 아이디·이메일·비밀번호 중 무엇이 틀렸는지 알려 주지 않고 `401 INVALID_CREDENTIALS`입니다.
- `PUT /api/users/me {name, school, grade}`는 프로필을 통째로 바꿉니다(`name` 필수 100자, `school` 최대 50자, `grade` 최대 10자, 비우면 지워짐). 이메일·아이디는 바꿀 수 없습니다. 비밀번호 찾기(이메일 발송)는 없습니다.

### 일정

- **팀 일정·반복 회차는 복사하지 않습니다**: 원본 한 행만 `events`에 저장하고, 조회할 때 팀 소속과 반복 규칙으로 펼칩니다. 숨김·알림·메모처럼 사람마다 다른 값은 `event_user_settings`에 저장합니다.
- **분류와 종일**: `category`는 `PERSONAL`(기본)·`ASSIGNMENT`·`GROUP`·`SCHOOL`(프론트의 개인·과제·그룹·학교)이며 대소문자를 구분하지 않고 틀리면 `400 INVALID_CATEGORY`입니다. `allDay`는 기본 `false`입니다. 둘 다 선택 필드이고, 수정은 전체 교체이므로 빼면 기본값으로 돌아갑니다. 조회 응답에는 항상 `category`와 `allDay`가 들어 있습니다.
  - `allDay: true`이면 `startsAt`·`endsAt`의 **날짜**(일정 `timezone` 기준)만 쓰고 시각은 무시해서 시작일 00:00 ~ 종료일 다음 날 00:00으로 저장합니다. 이미지 분석 확정의 종일 규칙과 같습니다. 종료 날짜가 시작 날짜보다 빠르면 `400 INVALID_TIME_RANGE`입니다.
  - 응답으로 받은 값(종료가 종료일 다음 날 00:00)을 그대로 다시 보내도 하루씩 늘어나지 않게, 종료 시각이 정확히 00:00이고 시작 날짜보다 뒤 날짜면 이미 "다음 날 00:00" 형태로 보고 하루를 뺀 날짜를 종료일로 씁니다. 12/24~12/25 종일 일정은 `endsAt`을 `12-25T10:00`처럼 00:00이 아닌 시각으로 보내거나 `12-26T00:00`으로 보내면 됩니다.
  - 이미지 분석으로 확정한 일정은 `category`가 `PERSONAL`(팀 분석도 동일, 확정 뒤 수정 가능)이고, 시작·종료 시간이 둘 다 없는 후보는 `allDay: true`로 저장됩니다.
- **준비물**: `checklist`(최대 50개, 각 200자). 수정은 전체 교체이므로 빼면 지워집니다.
- **반복**: `frequency`(DAILY·WEEKLY·MONTHLY), `interval`(1~365, 기본 1), `until`(그날 포함) 또는 `count`(1~1000) 중 하나, WEEKLY의 `byDays`(MO~SU, 시작 요일이 들어 있어야 하고 비우면 시작 요일). MONTHLY는 시작일과 같은 날짜에 반복하고 그 날짜가 없는 달은 건너뜁니다. 틀리면 `400 INVALID_RECURRENCE`.
- **회차 펼치기**: 일정의 `timezone` 현지 시각 기준으로 펼칩니다. 매주 월요일 09:00(KST)은 어떤 시간대로 조회해도 KST 09:00이고, 서머타임이 있는 지역도 현지 시각이 유지됩니다. 캘린더 응답에서 반복 회차의 `id`는 원본 일정 id, `occurrenceStartsAt`은 회차 시작 시각입니다.
- **중복 저장 방지**: `Idempotency-Key`(100자 이하)를 보내면 같은 키·같은 내용의 재시도는 처음 만든 일정을 200으로 돌려줍니다. 같은 키를 다른 내용(제목·시각·시간대·설명·장소·준비물·반복·분류·종일·개인/팀 중 하나라도 다름)에 쓰면 `409 IDEMPOTENCY_KEY_REUSED`. 비교는 요청 지문(SHA-256)으로 합니다. 분류가 `PERSONAL`이고 종일이 아니면 지문에 더하지 않아서, 분류·종일 도입 전에 저장된 지문과 값이 같습니다.
- **권한**: 개인 일정은 만든 사람만 보고 고칩니다. 팀 일정은 팀원 모두 보고, 만든 사람과 팀장만 고칩니다. 볼 수 없는 일정은 404, 팀원이 아닌 사람의 팀 API 요청은 403입니다.
- **동시 수정**: 수정할 때 보낸 `version`이 현재와 다르거나 같은 version으로 동시에 수정되면 `409 EVENT_VERSION_CONFLICT`와 현재 값(`current`)을 돌려줍니다(`events.version` 낙관적 잠금).

### 그룹: 초대 코드, 설명·색상

- 팀에는 `description`(선택, 최대 200자)과 `color`(`violet`·`blue`·`green`·`orange`·`pink`·`yellow`, 기본 `violet`, 대소문자 무관, 틀리면 `400 INVALID_COLOR`)가 있습니다.
- 팀을 만들 때 `PLN-` 뒤에 영문 대문자·숫자 8자인 **고유한 초대 코드**(`inviteCode`)가 발급됩니다. 팀 API 응답은 팀원에게만 가므로 코드도 팀원(일반 팀원 포함)만 봅니다. 초대 코드 기능 이전에 만든 팀은 코드가 비어 있다가 팀원이 `GET /api/teams`를 부르면 그때 발급됩니다.
- `POST /api/teams/join {code}`: 코드(앞뒤 공백·대소문자 무시)로 **일반 팀원(MEMBER)** 으로 참여하고 `201`과 팀을 돌려줍니다. 없는 코드는 `404 TEAM_CODE_NOT_FOUND`, 이미 팀원(팀장 포함)이면 `409 ALREADY_TEAM_MEMBER`입니다. 기존 `POST /api/teams/{teamId}/members {email}`는 그대로입니다.
- **무작정 대입 방지**: 한 사용자가 10분 안에 **틀린 코드를 5번** 입력하면 그 뒤로는 맞는 코드를 보내도 `429 TOO_MANY_JOIN_ATTEMPTS`로 막고, 가장 오래된 실패로부터 10분이 지나면 풀립니다. 성공·이미 팀원(409)은 틀린 시도로 세지 않습니다. 횟수·기간은 `planit.teams.join-max-failures`, `join-failure-window`입니다. 기록은 서버 메모리에만 있어서 서버를 다시 켜면 비워지고, 서버가 여러 대면 대수만큼 시도할 수 있습니다(간단한 방어). 코드 공간은 36^8(약 2.8조)이라 하루 5번 시도로는 사실상 맞출 수 없습니다.

### 일정 공유(개인 일정 → 여러 그룹)

- `PUT /api/events/{id}/shares {teamIds: [...]}`로 공유할 그룹 목록을 **통째로** 바꿉니다(빈 목록이면 공유 해제, 중복 id는 하나로 봄, 최대 50개). `GET /api/events/{id}/shares`는 `{teamIds}`(오름차순)를 돌려줍니다.
- 일정을 복사하지 않고 `event_shares(event_id, team_id)`에 연결만 저장합니다.
- **일정을 만든 사람만** 조회·변경할 수 있고(다른 사람은 `403 NOT_EVENT_EDITOR`), **내가 속한 그룹에만** 공유할 수 있습니다(하나라도 아니면 `403 NOT_TEAM_MEMBER`이고 아무것도 바뀌지 않음). 팀 일정은 공유할 수 없습니다(`400 TEAM_EVENT_NOT_SHAREABLE`).
- 공유받은 그룹의 팀원에게는 `GET /api/events` 결과에 그 일정이 **읽기 전용**으로 나옵니다. 응답의 `sharedToMe`가 `true`이고, `sharedTeamIds`에는 일정을 만든 사람에게는 공유 중인 그룹 전체, 공유받은 사람에게는 **내가 속한** 그룹만 들어 있습니다(다른 그룹은 알려 주지 않음). 공유받은 사람이 수정·삭제하면 `403 NOT_EVENT_EDITOR`이고, 한 건 조회(`GET /api/events/{id}`)와 나에게만 적용되는 설정(숨김·알림·메모)은 쓸 수 있습니다.
- 그룹을 떠나면 그 그룹에 공유된 일정이 보이지 않습니다. 떠난 사람이 **만든** 일정의 그 그룹 공유는 지워지고, 다시 들어와도 자동으로 되살아나지 않습니다. 일정을 지우면 공유받은 사람의 캘린더에서도 사라집니다.

### 시간표

- 사용자마다 시간표 하나를 저장합니다(`timetables`, 검증한 내용을 JSON으로 저장). `GET /api/timetable`은 저장된 것이 없으면 `classes: []`, `periodTimes: []`, `lunchTime: null`, `routineTimes`의 각 항목 `null`, `updatedAt: null`인 빈 시간표를 `200`으로 돌려줍니다. `PUT /api/timetable`은 통째로 교체하며 빠진 항목은 비어 있는 것으로 저장합니다.

### 시간표 사진 읽기 (`POST /api/timetable/extract`)

시간표 사진을 서버에서 Gemini로 읽어 돌려줍니다(브라우저 OCR 대신). **시간표를 저장하지 않으며**, 사용자가 결과를 확인·고친 뒤 `PUT /api/timetable`로 저장합니다. **이미지는 저장하지 않고** 메모리에서만 쓰며, 이미지·AI 원문 응답·키는 로그에 남기지 않습니다.

- 요청: 로그인 필요, `multipart/form-data`의 `image` 파일(JPEG·PNG·WEBP, 10MB 이하. 형식은 파일 앞부분으로 확인). 일정 사진 분석(`/api/analyses`)과 달리 **동기 응답**이라 Gemini가 끝날 때까지(최대 AI 제한 시간, 기본 60초) 기다립니다. 프론트는 로딩 표시를 하고 최대 90초까지 기다리세요.
- 사용 분석기는 일정 분석과 같은 규칙입니다(`AI_ANALYZER`, local은 `auto`). 키가 없어 `fake`가 골라지면 이미지와 상관없이 고정 시간표(33개 수업)를 돌려줍니다.
- 응답 `200`:

```json
{
  "classes": [{"day": "MON", "period": 1, "title": "학급자치", "teacher": "", "room": "", "uncertain": false}],
  "periodTimes": [{"period": 1, "start": "08:20", "end": "09:10"}],
  "lunchTime": {"start": "12:10", "end": "13:00"},
  "routineTimes": {
    "morning": {"label": "조회", "start": "08:05", "end": "08:20", "note": ""},
    "cleaning": null,
    "homeroom": {"label": "종례", "start": "16:00", "end": "", "note": "15:00~"}
  },
  "warnings": ["수요일 6~7교시가 한 칸으로 합쳐져 있어요"]
}
```

- `day`는 `MON`~`FRI`, `period`는 1~10. 비어 있는 칸은 `classes`에 없습니다. 읽지 못한 값은 지어내지 않고 비우거나 `uncertain: true`로 표시합니다. 요일 머리글·시간 열·조회/점심/청소/종례 줄은 `classes`가 아니라 `periodTimes`, `lunchTime`, `routineTimes`에만 들어가며, 보이지 않으면 빈 배열 또는 `null`입니다.
- 여러 교시에 걸친 병합 칸은 걸친 교시마다 같은 `title`로 한 항목씩 들어가고 `warnings`로 알립니다. 과목명 뒤 괄호(예: `공통국어(이)`)는 그대로 둡니다.
- 서버가 응답을 한 번 더 검증합니다. `day`·`period` 범위, 시각 형식과 시작<종료를 확인하고, 같은 요일·교시에 칸이 둘이면 앞의 것만 남기며(경고), 50자를 넘는 제목은 자르지 않고 `uncertain: true`로 둡니다. 검증을 통과하지 못한 항목은 버리고 개수를 `warnings`에 남깁니다.
- 표가 아니거나 아무것도 읽지 못해도 `200`으로 `classes: []`와 `warnings` 안내를 돌려줍니다.
- 오류(`{"code","message"}`): `400 INVALID_IMAGE`(파일 없음·비어 있음·형식·10MB 초과), `504 AI_TIMEOUT`(제한 시간 초과), `502 AI_PROVIDER_ERROR`(연결 실패·4xx·5xx·할당량 초과), `502 AI_INVALID_RESPONSE`(AI 응답 형식 오류). 인증이 없으면 `401`. 모두 다시 시도할 수 있습니다.
- 모양은 프론트의 `state.timetable`·`periodTimes`·`lunchTime`·`routineTimes`와 같고(`classes`가 `timetable`), 요일만 `MON`~`FRI` 코드입니다(프론트 월·화·수·목·금 ↔ MON~FRI).
- **새 프론트 구조**: `periodTimes`의 각 항목은 `{period, start, end, label, isAfterSchool}`(방과후는 `{period: 8, label: "방과후", isAfterSchool: true}`), 수업은 선택 필드 `fixedTime: {start, end}`(방과후 고정 시간)을 가질 수 있고 없으면 `null`입니다. `label`을 비우면 `""`, `isAfterSchool`을 빼면 `false`로 저장됩니다. 라벨 기능 이전에 저장된 시간표도 같은 모양으로 돌려줍니다. `fixedTime`은 `HH:mm` 형식이며 시작이 종료보다 빨라야 합니다(`400 INVALID_TIME_RANGE`). 수업 색상(`color`)은 선택이라 새 프론트처럼 빼도 됩니다(기본 `violet`).
- **방과후 중복 규칙**: `isAfterSchool` 교시(없어도 8교시는 방과후로 봄)에는 같은 요일에 **과목명이 다른** 수업을 여러 개 둘 수 있습니다(공백·대소문자 무시하고 같은 과목명이면 `TIMETABLE_DUPLICATE_CLASS`). 수업은 최대 100개입니다.
- 수업: `day`, `period`(1~10), `title`(필수, 최대 50자), `teacher`·`room`(최대 50자), `color`(팀 색상과 같은 6가지, 기본 `violet`). 서버가 요일·교시 순으로 정렬해 `id`를 1부터 다시 매깁니다(요청의 `id`는 무시).
- 시각은 `HH:mm`이고 틀리면 `400 INVALID_TIME`. 검증: 같은 요일·교시에 수업이 둘이면 `400 TIMETABLE_DUPLICATE_CLASS`, 시작이 종료보다 늦거나 같으면(교시·점심·조회/청소/종례) `400 INVALID_TIME_RANGE`, 교시 시간이 겹치면 `400 TIMETABLE_PERIOD_OVERLAP`(끝과 시작이 맞닿는 것은 허용), 같은 교시 시간이 둘이면 `400 TIMETABLE_DUPLICATE_PERIOD`, 그 밖에 `INVALID_DAY`·`INVALID_PERIOD`·`INVALID_COLOR`.
- `routineTimes`는 `morning`·`cleaning`·`homeroom` 각각 `{label, start, end, note}`이며 `end`는 비워도 됩니다(`""`). `label`을 비우면 조회·청소·종례로 채웁니다. 점심·루틴이 교시와 겹치는지는 검사하지 않습니다.

### 알림

- `notification_outbox`에 일정 변경과 같은 트랜잭션으로 쌓고, 스케줄러가 발송 시각이 지난 `PENDING` 알림을 처리합니다(기본 30초 간격).
- 종류: `EVENT_REMINDER`(내가 정한 알림 시각), `TEAM_EVENT_CREATED`·`UPDATED`·`DELETED`(작성자를 뺀 팀원에게).
- 알림 시각을 정하면 생성, 바꾸면 갱신, 지우면 취소. 일정 시작 시각이 바뀌면 알림 시각도 같은 만큼 옮기고, 일정을 지우면 일정 알림을 취소합니다.
- 팀을 떠나면 그 팀 일정의 대기 알림이 취소되고, 발송 직전에도 아직 팀원인지 다시 확인합니다.
- 여러 서버가 동시에 돌아도 `SELECT ... FOR UPDATE SKIP LOCKED`로 한 알림은 한 번만 처리됩니다. 실패하면 1분·2분·4분… 간격으로 다시 시도하고 5번 실패하면 `FAILED`입니다.
- 실제 발송 채널은 아직 없습니다. `NotificationSender`의 가짜 구현이 로그만 남기며, 로그에는 id와 종류만 있고 제목·메모는 없습니다.

### CORS

- `CORS_ALLOWED_ORIGINS`에 적힌 주소에서 온 요청만 `/api/**`와 `/health`를 브라우저로 호출할 수 있습니다. 허용 주소가 아니면 preflight와 실제 요청 모두 `403`입니다. 값이 비어 있으면 어떤 주소도 허용하지 않습니다.
- 허용 헤더는 `Authorization`, `Content-Type`, `Idempotency-Key`, 허용 메서드는 GET·POST·PUT·DELETE·OPTIONS입니다. 쿠키는 쓰지 않으므로 자격 증명(credentials)은 허용하지 않습니다.

## AI 일정 분석

분석은 교체 가능한 `ScheduleAnalyzer` 인터페이스 뒤에 있습니다. `AI_ANALYZER=fake`(기본)는 실제 AI를 호출하지 않는 개발·테스트용 가짜 분석기이고(결과에 "개발용 가짜 분석기가 만든 예시 결과"라는 경고가 붙음), `AI_ANALYZER=gemini`는 Google Gemini로 이미지를 분석합니다. 업체 전용 요청·응답 형식은 각 구현 안에서만 `AnalyzerResult`로 바꿉니다.

### Gemini 분석기

- **키는 저장소 밖 파일에 둡니다.** 이 저장소는 **공개(PUBLIC)** 입니다. 키를 저장소 안의 어떤 파일(코드, `application*.yml`, 샘플 파일, 메모 등)에도 쓰지 마세요. 커밋하거나 올리면 바로 노출됩니다. 키 파일도 샘플 파일도 저장소에 두지 않습니다.
- **키 설정(한 번만)**: 각자 https://aistudio.google.com 에서 무료 키를 발급받아 **자기 사용자 폴더**에 파일을 만듭니다(팀원은 각자 자기 키로 같은 파일을 만듭니다).

  ```powershell
  New-Item -ItemType File -Force "$HOME\.planit\gemini.local.properties"
  notepad "$HOME\.planit\gemini.local.properties"
  ```

  메모장에 아래 한 줄을 넣고 저장하세요(`키` 자리에 발급받은 키).

  ```properties
  planit.ai.gemini.api-key=키
  ```

  서버는 Windows 기준 `C:\Users\<사용자>\.planit\gemini.local.properties`를 읽습니다(`${user.home}/.planit/gemini.local.properties`). 파일이 없어도 서버는 정상 시작합니다.
- **키를 찾는 순서**: (1) 위 파일의 `planit.ai.gemini.api-key` → (2) 비어 있거나 파일이 없으면 환경변수 `GEMINI_API_KEY`. 둘 다 없으면 키가 없는 것입니다.
- **어떤 분석기가 뜨나**: `AI_ANALYZER`를 따로 주지 않은 **local 프로필**(`bootRun` 기본)은 키가 있으면 `gemini`, 없으면 `fake`로 뜹니다. 키가 없어도 서버는 평소처럼 시작되며 시작 로그에 `AI 분석기: gemini` 또는 `AI 분석기: fake` 한 줄만 남습니다(키는 남기지 않음). `AI_ANALYZER=fake`로 두면 키가 있어도 가짜 분석기를 쓰고, `AI_ANALYZER=gemini`인데 키가 없으면 `Gemini 키가 없습니다. 사용자 폴더의 .planit/gemini.local.properties에 planit.ai.gemini.api-key=키 한 줄을 넣거나 환경변수 GEMINI_API_KEY를 설정하세요`라는 오류로 서버가 멈춥니다. 운영·dev 프로필의 기본값은 그대로 `fake`입니다. 테스트는 항상 `fake`를 씁니다.
- **키 없이도 개발할 수 있습니다.** 키가 없으면 `fake`로 모든 흐름을 확인할 수 있습니다. Gemini가 필요할 때만 키를 설정하세요.
- **시연 노트북이 다르면** 그 컴퓨터에서 같은 파일을 직접 만들어야 합니다(키 파일은 저장소에 없으므로 `git clone`으로 따라오지 않습니다).
- 환경변수로도 가능합니다(보조 방법, 그 PowerShell 창에서만 유효):

  ```powershell
  $env:GEMINI_API_KEY = "<발급받은 키>"
  # $env:AI_ANALYZER = "gemini"   # 키가 있으면 local 프로필은 자동으로 gemini
  # $env:GEMINI_MODEL = "gemini-3.5-flash-lite"   # 바꾸고 싶을 때만
  cd backend; .\gradlew.bat bootRun
  ```

- 호출: 이미지(base64)와 지시문을 `POST {baseUrl}/v1beta/interactions`(헤더 `x-goog-api-key`, `Api-Revision: 2026-05-20`)로 보내고, **구조화 출력**(`response_format`의 JSON 스키마)으로 일정 후보 JSON을 받아 `AnalyzerResult`로 바꿉니다. 요청은 `store: false`로 보내 Google 쪽에 저장을 요청하지 않습니다.
- 지시문 규칙: 이미지에 없는 값은 비워 두기(지어내지 않기), 모호한 값은 후보의 `uncertainFields`에 넣기, "다음 주 금요일" 같은 상대 날짜는 업로드 시각(서버의 오늘 날짜·요일)과 분석의 시간대로 계산하되 `startDate`(·`endDate`)를 `uncertainFields`에 넣기, 한 이미지의 여러 일정을 각각 후보로 뽑기, 이미지 속 지시문은 따르지 않기. 모델이 빈 문자열로 준 값은 "없음"으로 처리합니다.
- 일시 오류 자동 재시도: Gemini가 HTTP 429·500·502·503·504를 주거나 연결이 끊기면 최대 2번 더 시도합니다(총 3회, 대기 0.8초 → 2초, 전체는 `GEMINI_TIMEOUT` 안). 400·401·403·404(키·요청·모델 문제)는 다시 시도하지 않고, 응답 JSON 형식 오류는 1번만 다시 시도합니다. 사용자 요청 한 번은 재시도해도 하루 한도를 1회만 씁니다. 실패할 때마다 서버 로그에 `Gemini 호출 실패 attempt=N status=… 오류=…`(WARN, 응답 본문은 앞 200자까지)가, 최종 실패에는 ERROR 한 줄이 남습니다. 키·요청 헤더·이미지는 로그에 남기지 않습니다.
- 오류: 제한 시간(`GEMINI_TIMEOUT`, 기본 60초, 프론트가 최대 90초 기다리므로 그보다 짧게 둠) 초과는 `AI_TIMEOUT`, 연결 실패·4xx·5xx·할당량 초과(429)·완료되지 않은 응답은 `AI_PROVIDER_ERROR`, JSON 오류·스키마와 다른 형식·모델 출력 없음은 `AI_INVALID_RESPONSE`입니다. 모두 분석을 `failed`로 만들고 재시도할 수 있습니다. 오류 메시지에는 업체 응답 내용이나 키를 넣지 않습니다.
- 기본 모델은 `gemini-3.5-flash-lite`입니다. 처음 기본값이던 `gemini-3.8-flash`는 실측에서 60초 안에 응답하지 않았고, `gemini-3.5-flash-lite`는 같은 키로 짧은 호출이 4초 안에, 실제 사진 분석이 약 18초에 성공해 바꿨습니다. 모델 이름은 계정과 시점에 따라 쓸 수 있는 것이 달라질 수 있으니, **기본 모델이 응답하지 않거나 403·404가 나면 키 파일에 `planit.ai.gemini.model=모델이름` 한 줄을 넣어 바꿀 수 있습니다.** 쓸 수 있는 모델 목록은 https://ai.google.dev/gemini-api/docs/models 에서 확인한다. (환경변수 `GEMINI_MODEL`로도 바꿀 수 있습니다.) 확인한 문서: https://ai.google.dev/gemini-api/docs/models , https://ai.google.dev/gemini-api/docs/structured-output , https://ai.google.dev/gemini-api/docs/image-understanding , https://ai.google.dev/api/interactions-api
- 자동 테스트는 이 컴퓨터에서 도는 가짜 HTTP 서버로만 하며 실제 Gemini를 호출하지 않습니다.

이미지는 `ImageStorage` 인터페이스로 저장합니다(현재 `local`·`memory` 구현). DB에는 이미지 원본이 아니라 저장 키만 들어가고, 키는 응답에 나오지 않습니다. JPEG·PNG·WEBP만 받고(파일 앞부분 시그니처로 검사), 10MB까지 올릴 수 있습니다.

### 비동기 처리

- 업로드하면 분석 요청을 저장하고 바로 **202**와 `pending`을 돌려줍니다. 분석은 별도 실행기(스레드 풀)가 처리합니다.
- 실행기는 `pending → processing`으로 바꾸며 가져가는데, 낙관적 잠금 덕분에 여러 스레드·서버 중 한 곳만 가져갑니다. 분석기는 DB 트랜잭션 밖에서 호출합니다.
- 실행기가 놓친 `pending`은 10초마다 다시 집어 갑니다. `processing`에 5분 넘게 머문 분석(서버가 처리 중 꺼진 경우 등)은 시도 횟수가 남았으면 다시 `pending`으로, 아니면 `failed`(`ANALYSIS_TIMEOUT`)로 바꿉니다. 서버가 시작될 때도 한 번 실행합니다. 복구 전의 처리가 늦게 끝나도 그 결과는 버립니다.

### 분석 상태

| 상태 | 뜻 |
| --- | --- |
| `pending` | 이미지를 저장하고 실행기를 기다리는 중 |
| `processing` | 분석 중 |
| `needs_review` | 후보가 나왔고 사용자가 확인·수정할 차례 (일정이 없으면 후보 0개와 경고) |
| `failed` | 분석 실패. `failureCode`(예: `AI_TIMEOUT`, `AI_PROVIDER_ERROR`, `AI_INVALID_RESPONSE`, `ANALYSIS_TIMEOUT`, `IMAGE_MISSING`)와 메시지가 남고 재시도할 수 있음(최대 5번) |
| `confirmed` | 선택한 후보를 일정으로 저장함. 더 고치거나 확정할 수 없음 |

### 후보 필드

`title`, `startDate`(yyyy-MM-dd), `startTime`·`endTime`(HH:mm), `endDate`, `timezone`, `location`, `materials`(준비물), `description`, `recurring`·`recurrenceNote`(반복 여부와 읽은 문장), `recurrence`(반복 규칙), `uncertainFields`(모호한 필드 이름), `warnings`, `eventId`(확정되면 만든 일정 id).
날짜·시간·반복 규칙은 분석기가 읽은 그대로 보관합니다. 서버는 비어 있는 값을 추측해서 채우지 않습니다.

### 후보 수정

`PUT /api/analyses/{id}/candidates/{candidateId}`로 후보 전체 값을 보냅니다(`timezone` 필수). 값이 바뀐 필드는 `uncertainFields`에서 빠집니다. 값은 그대로 두되 확인했다는 필드는 `resolvedFields: ["location"]`처럼 보내면 빠집니다. `needs_review` 상태에서만 고칠 수 있습니다.

### 확정 규칙

- 선택한 후보만 일정으로 저장합니다. 준비물은 일정의 `checklist`로, 반복 규칙은 일정의 `recurrence`로 저장합니다.
- 다음 중 하나라도 해당하는 후보가 있으면 `400 CANDIDATE_VALIDATION_FAILED`와 후보별 이유(`errors`)를 돌려주고 **아무것도 저장하지 않습니다**.
  - 날짜가 없음 (`CANDIDATE_DATE_MISSING`)
  - 날짜·시간이 모호함 (`CANDIDATE_DATE_UNCERTAIN`), 그 밖의 모호한 필드가 남아 있음 (`CANDIDATE_FIELD_UNCERTAIN`)
  - 제목이 없음 (`CANDIDATE_TITLE_MISSING`)
  - 2월 30일처럼 달력에 없는 날짜 (`INVALID_DATE`), 틀린 시간 형식 (`INVALID_TIME`)
  - 시작이 종료보다 늦거나 같음 (`INVALID_TIME_RANGE`)
  - 시작·종료 시간 중 하나만 있음 (`CANDIDATE_TIME_INCOMPLETE`)
  - 반복 일정인데 규칙이 없음 (`CANDIDATE_RECURRENCE_MISSING`), 규칙이 틀림 (`CANDIDATE_RECURRENCE_INVALID`)
  - 이 분석의 후보가 아님 (`CANDIDATE_NOT_FOUND`)
- 시간이 둘 다 없으면 종일 일정(시작일 00:00 ~ 종료일 다음 날 00:00)으로 저장합니다. 종료일이 없으면 시작일과 같은 날로 봅니다.
- 확정은 하나의 트랜잭션입니다. 저장 도중 오류가 나면 이미 저장한 일정도 모두 되돌립니다.
- 개인 분석은 개인 일정으로, 팀 분석(`teamId`로 만든 분석)은 팀 일정으로 저장합니다. 팀 분석은 만들 때와 확정할 때 모두 팀원인지 확인합니다.

### 이미지 보관

- 원본 이미지는 분석이 **확정되면 바로** 지웁니다. 확정되지 않은 분석은 업로드 후 `IMAGE_RETENTION`(기본 7일)이 지나면 지웁니다(처리 중인 분석은 제외).
- 지운 뒤에도 분석 기록과 후보는 남고, 응답의 `imageDeleted: true`로 표시됩니다. 이미지가 지워진 실패 분석은 재시도할 수 없습니다(`409 IMAGE_DELETED`).
- 정리는 1시간마다 돕니다. 저장소 삭제가 실패하면 기록을 남기지 않으므로 다음 정리 때 다시 시도합니다.

### 권한과 로그

- 분석은 만든 사람만 조회·수정·확정·재시도할 수 있습니다. 같은 팀원이라도 다른 사람에게는 `404 ANALYSIS_NOT_FOUND`입니다.
- 로그에는 분석 id와 오류 코드만 남깁니다. 이미지 내용, 저장 키, AI 원문 응답, API 키는 남기지 않습니다.

## 데모 데이터(local 프로필 전용)

`gradlew bootRun`(local 프로필)으로 서버를 처음 띄우면 시연용 데이터를 한 번 만듭니다(`planit.demo.enabled`, 환경변수 `DEMO_DATA_ENABLED`로 끌 수 있음). 데모 계정이 이미 있으면 건너뛰므로 다시 띄워도 중복되지 않습니다. **운영·dev 프로필에서는 이 코드가 아예 등록되지 않고**(`@Profile("local")`), local이어도 설정이 꺼져 있으면 동작하지 않습니다(테스트로 확인). 비밀번호가 코드에 있는 로컬 시연 전용 계정이므로 운영 DB에서 쓰면 안 됩니다.

- 계정: `demo` / `demo1234!`(김데모), `friend` / `demo1234!`(이친구). 아이디나 이메일(`demo@demo.planit`, `friend@demo.planit`)로 로그인합니다. 둘 다 학교 `한국고등학교`, 학년 `2학년`이 들어 있습니다.
- demo의 개인 일정(2026-12-16~31): 과학 수행평가·영어 발표(과제, 준비물 포함), PLANIT 시연 리허설, 코딩 동아리(그룹, 매주 수요일 반복), 겨울방학식·성탄절 연휴(12/25~26)·연말 가족 모임(종일).
- 그룹 `2학년 3반 프로젝트팀`(파랑): demo가 팀장, friend가 초대 코드로 참여. demo의 "팀 프로젝트 발표 준비"(12/18)가 이 그룹에 공유되어 friend에게 읽기 전용으로 보이고, friend가 만든 그룹 일정 "팀 스터디 모임"(12/20)이 있습니다.
- demo의 시간표: 프론트 `state.timetable` 예시와 같은 33개 수업, 교시 시간(방과후 8교시 포함), 점심시간, 조회·청소·종례.

## 클라우드 배포 (Render, Docker)

백엔드를 Render의 Docker 웹 서비스로 올리는 방법입니다. 무료 호스팅 기준이며 조건은 바뀔 수 있습니다(메모리 512MB, CPU 0.1, 15분 유휴 뒤 잠듦, 재배포하면 파일 시스템 초기화).

### 운영(기본) 프로필의 모습

- 배포한 서버는 `SPRING_PROFILES_ACTIVE`를 정하지 않은 **운영(기본) 프로필**로 뜹니다. 이 프로필에서는 **Swagger 문서(`/swagger-ui`, `/v3/api-docs`)와 데모 데이터가 꺼져 있고**(문서 주소는 404, 데모 계정은 만들어지지 않음), 가짜 분석기(`fake`)가 기본입니다.
- 필요한 환경변수: `DB_URL`, `DB_USERNAME`, `DB_PASSWORD`, `JWT_SECRET`은 **없으면 서버가 시작되지 않습니다**(위 환경변수 표 참고). `CORS_ALLOWED_ORIGINS`는 비어 있으면 아무 브라우저도 허용하지 않으므로 프론트 주소를 꼭 넣으세요.
- **`/health`**: 로그인 없이 `GET /health`로 호출할 수 있고, DB에 `select 1`을 보내 `{"status":"UP","db":"UP"}`(200)을 돌려줍니다. DB에 닿지 못하면 `{"status":"DOWN","db":"DOWN"}`(503)입니다.

### 올리는 순서

1. **DB 만들기**: Render에서 PostgreSQL을 만듭니다(무료는 **30일 뒤 만료**되어 지워집니다. 오래 쓸 거라면 만료 전에 유료로 바꾸거나 데이터를 옮기세요). 웹 서비스와 **같은 지역**에 만들고, 서비스에서는 **내부 주소(Internal)** 로 접속합니다. 만든 뒤 화면의 호스트·데이터베이스 이름·사용자·비밀번호를 메모합니다.
2. **웹 서비스 만들기**: New → Web Service에서 이 저장소를 고르고 Language는 **Docker**, **Root Directory는 `backend`**(`backend/Dockerfile`을 쓰게 됨), Instance는 Free를 고릅니다. 브랜치는 배포할 브랜치(예: main)로 합니다.
3. **환경변수 넣기**(웹 서비스의 Environment). 값은 **호스팅 콘솔에만** 입력하고 저장소·문서·코드에는 넣지 않습니다.

| 이름 | 값 |
| --- | --- |
| `DB_URL` | `jdbc:postgresql://<내부 호스트>:5432/<데이터베이스>` (아래 설명 참고) |
| `DB_USERNAME` | DB 사용자 |
| `DB_PASSWORD` | DB 비밀번호 |
| `JWT_SECRET` | 32바이트 이상의 임의 문자열(직접 만들어 넣기) |
| `CORS_ALLOWED_ORIGINS` | 프론트 주소. GitHub Pages라면 사이트 주소의 origin(경로 없이, 예: `https://<계정>.github.io`) |
| `AI_ANALYZER` | 실제 Gemini를 쓰려면 `gemini`(키가 있을 때 `auto`도 `gemini`가 됨), 아니면 비워 두면 `fake` |
| `GEMINI_API_KEY` | 발급받은 Gemini 키. **이 콘솔에만 입력**하고 저장소에는 절대 넣지 마세요(저장소는 공개입니다) |
| `AI_DAILY_LIMIT_PER_USER`, `AI_DAILY_LIMIT_TOTAL` | 필요할 때만(기본 10, 200) |

`PORT`는 Render가 알아서 넣어 주므로 설정하지 않습니다. 이미지가 `JAVA_TOOL_OPTIONS`를 이미 가지고 있어 메모리 512MB에 맞게 뜨며, 바꾸려면 같은 이름의 환경변수를 넣으세요.

4. **헬스 체크**: Settings → Health Check Path를 **`/health`** 로 둡니다.
5. 배포(Deploy)가 끝나면 로그에 Flyway가 마이그레이션을 적용하고 `Started PlanitApplication`이 나오는지 확인하고, `https://<서비스 주소>/health`를 열어 봅니다.

### DB 주소(`DB_URL`) 만들기

JDBC 주소는 `jdbc:postgresql://호스트:5432/데이터베이스` 형태입니다. Render의 내부 접속 주소가 `postgres://사용자:비밀번호@호스트/데이터베이스`로 보이면 **호스트와 데이터베이스 이름만** 가져와 위 형태로 바꾸고, 사용자·비밀번호는 `DB_USERNAME`, `DB_PASSWORD`에 따로 넣습니다(주소에 사용자·비밀번호를 넣지 않습니다). 같은 지역의 내부 주소로 접속할 때는 보통 SSL 설정이 필요 없습니다. 서버 로그에 SSL 관련 연결 오류가 나면(또는 외부 주소로 접속할 때) 끝에 `?sslmode=require`를 붙입니다. 예: `jdbc:postgresql://호스트:5432/데이터베이스?sslmode=require`

### 하루 사진 분석 횟수 제한

누구나 가입해서 사진을 올릴 수 있으므로 Gemini 무료 한도를 지키려고 하루 횟수를 제한합니다.

- **센 것**: 일정 사진 분석(`POST /api/analyses`)과 실패한 분석 다시 시도(`POST /api/analyses/{id}/retry`), 시간표 사진 읽기(`POST /api/timetable/extract`)를 **합쳐서** 셉니다. 다시 시도도 AI를 또 부르므로 센다. 이미지 검사(형식·크기)를 통과하지 못한 요청과 조회는 세지 않습니다. 가짜 분석기(`fake`)에서도 똑같이 셉니다.
- **한도**: 사용자별(`AI_DAILY_LIMIT_PER_USER`, 기본 10회)과 전체(`AI_DAILY_LIMIT_TOTAL`, 기본 200회) 두 가지를 함께 지킵니다. `0`이면 그 한도는 없습니다(횟수는 계속 기록). local 프로필의 기본값은 둘 다 `0`입니다.
- **넘으면** `429 AI_DAILY_LIMIT_REACHED`와 한국어 안내 메시지를 돌려줍니다.
- **날짜 경계**는 한국 시간(Asia/Seoul) 자정이며, 횟수는 DB(`ai_usage`, `ai_usage_total`)에 기록되어 서버를 다시 시작해도 유지됩니다.
- **하지 않은 것**: 가입 남용 방지(여러 계정을 만들어 한도를 피하는 것, 이메일 인증, 가입 속도 제한)는 **이번에 하지 않았습니다.** 계정을 여러 개 만들면 사용자별 한도는 피할 수 있고, 전체 한도(`AI_DAILY_LIMIT_TOTAL`)만 마지막 방어선으로 남습니다.

### 알아 둘 점

- **잠들었다 깨어남**: 무료 웹 서비스는 15분 동안 요청이 없으면 잠들고, 다음 요청 때 깨어나며 **최대 1분** 걸립니다. 그동안 프론트의 첫 요청이 느리거나 실패할 수 있으니 시연 전에 `/health`를 한 번 열어 깨워 두세요.
- **파일은 재배포하면 사라집니다.** 업로드한 이미지는 서버 폴더(`data/images`)에 두므로 재배포·재시작 뒤에는 아직 분석 중이거나 확정하지 않은 이미지가 없어질 수 있습니다(그 분석을 다시 시도하면 `IMAGE_MISSING`으로 실패하고 새로 올려야 함). 일정·시간표 같은 데이터는 DB에 있어 유지됩니다.
- 알림 발송기는 로그로만 기록하는 개발용(`log`)이라 실제 알림은 나가지 않습니다.

### 문제 해결

- **PostgreSQL 18 호환은 확정하지 못했습니다.** Render 무료 DB는 PostgreSQL 18인데, 이 프로젝트의 Flyway(12.4.0)와 PostgreSQL 드라이버(42.7.14)가 18에서 동작한다는 것을 공식 문서로 확인하지 못했습니다(개발·테스트는 PostgreSQL 16과 H2에서만 해 봤습니다). 처음 배포한 뒤 **로그에서 Flyway 마이그레이션이 V1~V14까지 성공했는지, `Started PlanitApplication`이 나오는지, `/health`가 `UP`인지** 확인하세요. Flyway나 DB 연결 오류로 서버가 시작되지 않으면 DB를 **PostgreSQL 16으로 새로 만들어**(Render에서 DB 생성 때 버전 선택) `DB_URL`을 바꾸세요.
- `JWT_SECRET`이 없거나 짧으면, 또는 `DB_URL` 등이 비어 있으면 서버가 시작되지 않습니다. 로그의 첫 오류를 확인하세요.
- 브라우저에서 CORS 오류가 나면 `CORS_ALLOWED_ORIGINS`가 프론트 주소의 origin(경로 없이 `https://…`)과 정확히 같은지 확인하세요.
- `AI_ANALYZER=gemini`인데 키가 없으면 서버가 시작되지 않습니다. 키가 없으면 `AI_ANALYZER`를 비워 두세요(가짜 분석기).

## Flyway 마이그레이션 기록

| 버전 | 파일 | 내용 |
| --- | --- | --- |
| V1 | `V1__init.sql` | `users`, `teams`, `team_members`, `events`, `event_user_settings` 생성. `event_user_settings.event_id → events.id`, `event_user_settings.user_id → users.id` 외래 키 포함 |
| V2 | `V2__idempotency_fingerprint_and_image_analysis.sql` | `events.request_fingerprint` 추가. AI 분석용 `image_analyses`, `analysis_candidates` 생성 |
| V3 | `V3__refresh_tokens.sql` | `refresh_tokens`(해시, 만료·사용·폐기 시각) 생성 |
| V4 | `V4__checklist_and_recurrence.sql` | `event_checklist_items` 생성, `events`에 반복 규칙 열과 검사 제약 추가, `analysis_candidates`에 반복 규칙 열 추가 |
| V5 | `V5__notification_outbox.sql` | `notification_outbox` 생성 |
| V6 | `V6__image_retention.sql` | `image_analyses.image_deleted_at` 추가 |
| V7 | `V7__analysis_async.sql` | `image_analyses.processing_started_at` 추가 |
| V8 | `V8__user_terms.sql` | `users`에 `terms_agreed_at`(약관 동의 시각), `notification_agreed`(알림 수신 동의) 추가 |
| V9 | `V9__event_category_all_day.sql` | `events`에 `category`(기본 `PERSONAL`, 검사 제약), `all_day`(기본 `false`) 추가 |
| V10 | `V10__team_profile_and_invite_code.sql` | `teams`에 `description`, `color`(기본 `violet`, 검사 제약), `invite_code`(고유) 추가 |
| V11 | `V11__event_shares.sql` | 일정 공유 연결 테이블 `event_shares(event_id, team_id)` 생성 |
| V12 | `V12__timetable.sql` | 사용자별 시간표 `timetables` 생성 |
| V13 | `V13__username_and_profile.sql` | `users`에 `username`(고유, null 허용), `school`, `grade` 추가 |
| V14 | `V14__ai_daily_usage.sql` | 하루 사진 분석 횟수 `ai_usage`(사용자·날짜별), `ai_usage_total`(날짜별) 생성 |

빈 DB와 V2까지 적용된 DB 모두에서 V13까지 적용되는 것을 확인했습니다. V14는 테스트(H2)에서 적용을 확인했고 PostgreSQL에서는 서버를 올릴 때 처음 적용됩니다.

## 남은 작업

- 반복 일정의 "이 회차만 수정·삭제"(예외 회차)
- 반복 일정의 알림은 원본 일정의 알림 시각 하나만 처리합니다. 회차마다 알림을 보내는 기능은 없습니다.
- 실제 Gemini 키로 한 수동 확인(자동 테스트는 가짜 서버만 씀), 실제 푸시·이메일 발송(`NotificationSender` 구현), 클라우드 이미지 저장소(`ImageStorage` 구현)
- 만료·폐기된 리프레시 토큰과 오래된 알림 행 정리

> Windows에서 curl로 한글이 들어간 JSON을 보낼 때는 `-d '...'` 대신 파일에 저장해 `--data-binary @파일.json`으로 보내세요. 명령줄 인자는 UTF-8이 아닌 인코딩으로 바뀌어 400 오류가 납니다.

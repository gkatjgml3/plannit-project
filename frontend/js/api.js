// PLANIT 백엔드 API 클라이언트와 서버 ↔ 화면 데이터 변환 함수.
// 브라우저에서는 <script src="./js/api.js">로 불러와 window.PlanitApi에 등록하고,
// 테스트(Node)에서는 require로 불러온다. fetch와 저장소는 주입할 수 있어 테스트에서 바꿔 끼울 수 있다.
(function setUpPlanitApi(root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.PlanitApi = api;
})(typeof window === "undefined" ? undefined : window, function createPlanitApiModule() {
  const defaultBaseUrl = "http://localhost:8080";
  const cloudBaseUrl = "https://planit-backend-449f.onrender.com";
  const refreshTokenKey = "planit.refreshToken";
  const timezone = "Asia/Seoul";
  const kstOffsetMs = 9 * 60 * 60 * 1000;
  const dayCodes = { 월: "MON", 화: "TUE", 수: "WED", 목: "THU", 금: "FRI" };
  const dayNames = { MON: "월", TUE: "화", WED: "수", THU: "목", FRI: "금" };
  const recurrenceDayCodes = { 일: "SU", 월: "MO", 화: "TU", 수: "WE", 목: "TH", 금: "FR", 토: "SA" };
  const recurrenceDayNames = { SU: "일", MO: "월", TU: "화", WE: "수", TH: "목", FR: "금", SA: "토" };
  const alarmOffsetMinutes = { "정시": 0, "10분 전": 10, "30분 전": 30, "1시간 전": 60, "1일 전": 1440 };

  const errorMessages = {
    NETWORK: "서버에 연결할 수 없어요. 백엔드가 켜져 있는지 확인해 주세요.",
    AI_DAILY_LIMIT_REACHED: "오늘 사진 분석 가능 횟수를 모두 썼어요. 내일 다시 시도해 주세요. 사진 없이 직접 입력하는 방법은 계속 쓸 수 있어요.",
    UNAUTHORIZED: "로그인이 필요해요. 다시 로그인해 주세요.",
    INVALID_CREDENTIALS: "아이디 또는 비밀번호가 맞지 않아요.",
    REFRESH_TOKEN_REUSED: "로그인이 만료됐어요. 다시 로그인해 주세요.",
    REFRESH_TOKEN_REVOKED: "로그인이 만료됐어요. 다시 로그인해 주세요.",
    INVALID_USERNAME: "아이디는 영문 소문자, 숫자, 밑줄(_)로 4~20자여야 해요.",
    USERNAME_TAKEN: "이미 사용 중인 아이디예요.",
    EMAIL_TAKEN: "이미 가입된 이메일이에요.",
    TERMS_NOT_AGREED: "필수 약관에 동의해 주세요.",
    VALIDATION_FAILED: "입력한 내용을 다시 확인해 주세요.",
    INVALID_TIME_RANGE: "종료 시간은 시작 시간보다 늦어야 해요.",
    INVALID_TIME: "시간 형식을 확인해 주세요.",
    INVALID_RECURRENCE: "반복 설정을 확인해 주세요.",
    INVALID_CATEGORY: "일정 종류를 확인해 주세요.",
    EVENT_VERSION_CONFLICT: "다른 곳에서 먼저 바뀐 일정이에요. 최신 내용을 불러왔어요.",
    NOT_EVENT_EDITOR: "이 일정은 수정할 수 없어요.",
    NOT_TEAM_MEMBER: "참여 중인 그룹만 선택할 수 있어요.",
    TEAM_EVENT_NOT_SHAREABLE: "그룹 일정은 다른 그룹에 공유할 수 없어요.",
    TEAM_CODE_NOT_FOUND: "초대 코드를 찾을 수 없어요. 받은 코드를 확인해 주세요.",
    ALREADY_TEAM_MEMBER: "이미 참여한 그룹이에요",
    TOO_MANY_JOIN_ATTEMPTS: "초대 코드를 너무 많이 틀렸어요. 10분 뒤에 다시 시도해 주세요.",
    INVALID_COLOR: "그룹 색상을 확인해 주세요.",
    TIMETABLE_DUPLICATE_CLASS: "같은 요일·교시에 수업이 겹쳐요.",
    TIMETABLE_PERIOD_OVERLAP: "교시 시간이 서로 겹쳐요.",
    ANALYSIS_NOT_FOUND: "분석 기록을 찾을 수 없어요. 사진을 다시 올려 주세요.",
    IMAGE_DELETED: "원본 사진이 지워져서 다시 시도할 수 없어요. 사진을 다시 올려 주세요.",
    INVALID_IMAGE: "사진을 읽을 수 없어요. JPG, PNG, WEBP 형식의 10MB 이하 사진으로 다시 올려 주세요.",
    AI_TIMEOUT: "사진 분석이 너무 오래 걸렸어요. 다시 시도해 주세요.",
    AI_PROVIDER_ERROR: "사진 분석 서비스에 문제가 생겼어요. 잠시 뒤 다시 시도해 주세요.",
    AI_INVALID_RESPONSE: "분석 결과를 읽지 못했어요. 더 선명한 사진으로 다시 시도해 주세요.",
    ANALYSIS_TIMEOUT: "분석이 중간에 멈췄어요. 다시 시도해 주세요.",
    IMAGE_MISSING: "올린 사진을 찾을 수 없어요. 사진을 다시 올려 주세요.",
    CANDIDATE_VALIDATION_FAILED: "등록할 수 없는 일정이 있어요. 표시된 항목을 고쳐 주세요.",
  };

  const candidateErrorMessages = {
    CANDIDATE_DATE_MISSING: "날짜를 입력해 주세요.",
    CANDIDATE_DATE_UNCERTAIN: "날짜·시간이 확실하지 않아요. 확인해 주세요.",
    CANDIDATE_FIELD_UNCERTAIN: "확인이 필요한 항목이 남아 있어요.",
    CANDIDATE_TITLE_MISSING: "제목을 입력해 주세요.",
    INVALID_DATE: "달력에 없는 날짜예요.",
    INVALID_TIME: "시간 형식을 확인해 주세요.",
    INVALID_TIME_RANGE: "종료 시간은 시작 시간보다 늦어야 해요.",
    CANDIDATE_TIME_INCOMPLETE: "시작 시간과 종료 시간을 모두 입력하거나 모두 비워 주세요.",
    CANDIDATE_RECURRENCE_MISSING: "반복 일정이라면 반복 규칙이 필요해요.",
    CANDIDATE_RECURRENCE_INVALID: "반복 규칙을 확인해 주세요.",
    CANDIDATE_NOT_FOUND: "이 분석의 일정이 아니에요.",
  };

  // 입력값: 서버가 돌려준 {code, message} 형태의 오류 정보와 HTTP 상태 코드
  // 출력값: 화면에 보여 줄 한국어 문구가 담긴 ApiError
  // 기능: 서버 오류 코드를 사용자 문구로 바꿔 앱 전체에서 같은 방식으로 다룬다.
  class ApiError extends Error {
    constructor({ code = "UNKNOWN", message = "", status = 0, details = null } = {}) {
      super(message || code);
      this.name = "ApiError";
      this.code = code;
      this.status = status;
      this.details = details;
      this.userMessage = errorMessages[code] || "요청을 처리하지 못했어요. 잠시 뒤 다시 시도해 주세요.";
    }
  }

  // 입력값: 직접 지정한 서버 주소(없을 수 있음), 현재 페이지의 hostname
  // 출력값: 사용할 서버 주소
  // 기능: 지정한 주소가 있으면 그대로 쓰고, 없으면 localhost·127.0.0.1(또는 hostname 없음)에서만 로컬 서버, 그 외 배포 사이트는 클라우드 서버를 쓴다.
  function resolveBaseUrl(configuredBase, hostname) {
    if (configuredBase) return String(configuredBase);
    return !hostname || hostname === "localhost" || hostname === "127.0.0.1" ? defaultBaseUrl : cloudBaseUrl;
  }

  // 입력값: 오류 객체 또는 오류 코드 문자열
  // 출력값: 화면에 표시할 한국어 문구
  // 기능: ApiError가 아닌 예외도 같은 형태의 안내 문구로 바꾼다.
  function getErrorMessage(error) {
    if (typeof error === "string") return errorMessages[error] || candidateErrorMessages[error] || error;
    if (error && error.userMessage) return error.userMessage;
    return errorMessages.NETWORK;
  }

  // 입력값: 후보 오류 코드
  // 출력값: 한국어 문구
  // 기능: CANDIDATE_VALIDATION_FAILED의 후보별 오류 코드를 사용자 문구로 바꾼다.
  function getCandidateErrorMessage(code) {
    return candidateErrorMessages[code] || "이 일정을 확인해 주세요.";
  }

  // 입력값: baseUrl, fetchImpl, storage, onAuthLost, FormDataImpl 옵션
  // 출력값: 인증을 처리하는 API 클라이언트 객체
  // 기능: 액세스 토큰은 메모리에, 리프레시 토큰은 저장소에 두고 401이면 한 번만 갱신해 다시 요청한다.
  function createApiClient(options = {}) {
    const baseUrl = String(options.baseUrl || defaultBaseUrl).replace(/\/+$/u, "");
    const storage = options.storage || null;
    const fetchImpl = options.fetchImpl || (typeof fetch === "function" ? fetch.bind(globalThis) : null);
    const FormDataImpl = options.FormDataImpl || (typeof FormData === "function" ? FormData : null);
    const setTimer = options.setTimer || (typeof setTimeout === "function" ? (handler, milliseconds) => setTimeout(handler, milliseconds) : null);
    const clearTimer = options.clearTimer || (typeof clearTimeout === "function" ? (id) => clearTimeout(id) : () => {});
    const requestTimeoutMs = options.requestTimeoutMs ?? 75000;
    const slowAfterMs = options.slowAfterMs ?? 4000;
    const maxRecoveries = options.maxRecoveries ?? 2;
    let slowCount = 0;
    let serverAwake = false;
    let accessToken = "";
    let refreshing = null;

    // 입력값: 없음
    // 출력값: 저장된 리프레시 토큰 또는 빈 문자열
    // 기능: 저장소에서 리프레시 토큰을 읽는다.
    function readRefreshToken() {
      try {
        return (storage && storage.getItem(refreshTokenKey)) || "";
      } catch {
        return "";
      }
    }

    // 입력값: 서버가 준 토큰 쌍
    // 출력값: 없음
    // 기능: 액세스 토큰은 메모리에, 리프레시 토큰은 저장소에 보관한다.
    function saveTokens(tokens) {
      accessToken = tokens.accessToken || "";
      try {
        if (storage && tokens.refreshToken) storage.setItem(refreshTokenKey, tokens.refreshToken);
      } catch {
        // 저장소를 쓸 수 없으면 이번 탭에서만 로그인이 유지된다.
      }
    }

    // 입력값: 없음
    // 출력값: 없음
    // 기능: 메모리와 저장소의 토큰을 모두 지운다.
    function clearTokens() {
      accessToken = "";
      try {
        if (storage) storage.removeItem(refreshTokenKey);
      } catch {
        // 지울 수 없는 저장소는 무시한다.
      }
    }

    // 입력값: 응답 객체
    // 출력값: 파싱한 JSON 또는 null
    // 기능: 본문이 비어 있거나 JSON이 아니어도 예외 없이 처리한다.
    async function readBody(response) {
      try {
        const text = await response.text();
        return text ? JSON.parse(text) : null;
      } catch {
        return null;
      }
    }

    // 입력값: 주소, fetch 옵션
    // 출력값: 응답 객체
    // 기능: 한 번 요청하고, 제한 시간(기본 75초)이 지나면 요청을 끊고 { timedOut: true }를 던진다.
    async function fetchOnce(url, init) {
      const controller = typeof AbortController === "function" ? new AbortController() : null;
      const attemptInit = controller ? { ...init, signal: controller.signal } : init;
      if (!setTimer) return fetchImpl(url, attemptInit);
      let timerId;
      const timeout = new Promise((resolve, reject) => {
        timerId = setTimer(() => {
          if (controller) controller.abort();
          reject({ timedOut: true });
        }, requestTimeoutMs);
      });
      try {
        return await Promise.race([fetchImpl(url, attemptInit), timeout]);
      } finally {
        clearTimer(timerId);
      }
    }

    // 입력값: 없음
    // 출력값: 없음
    // 기능: 잠든 서버를 깨우기 위해 /health를 한 번 부른다. 실패해도 무시한다.
    async function pingHealth() {
      try {
        await fetchOnce(`${baseUrl}/health`, { method: "GET", headers: {} });
      } catch {
        // 깨우는 요청이 실패해도 원래 요청의 재시도 결과로 판단한다.
      }
    }

    // 입력값: 주소, fetch 옵션, 복구 허용 여부, 시간 초과 뒤 다시 보내도 안전한지(GET만 true)
    // 출력값: 응답 객체
    // 기능: 서버가 아직 응답한 적 없는 상태에서 알림이 허용된 요청이 4초 넘게 걸리면 "서버를 깨우는 중" 알림을 켜고, 연결이 끊기면 /health로 깨운 뒤 최대 2번 다시 보낸다.
    async function sendWithRecovery(url, init, { recover, retryAfterTimeout, slowNotice }) {
      let slow = false;
      let slowTimerId;
      if (options.onSlowChange && setTimer && slowNotice && !serverAwake) {
        slowTimerId = setTimer(() => {
          slow = true;
          slowCount += 1;
          if (slowCount === 1) options.onSlowChange(true);
        }, slowAfterMs);
      }
      try {
        for (let attempt = 0; ; attempt += 1) {
          try {
            const response = await fetchOnce(url, init);
            if (response && response.status < 500) serverAwake = true;
            return response;
          } catch (failure) {
            if (!recover || attempt >= maxRecoveries || (failure && failure.timedOut && !retryAfterTimeout)) throw failure;
            await pingHealth();
          }
        }
      } finally {
        if (slowTimerId !== undefined) clearTimer(slowTimerId);
        if (slow) {
          slowCount -= 1;
          if (slowCount === 0) options.onSlowChange(false);
        }
      }
    }

    // 입력값: 메서드, 경로, 옵션(body, query, form, auth, retry, recover)
    // 출력값: 응답 본문 JSON
    // 기능: 인증 헤더를 붙여 요청하고, 401이면 토큰을 한 번 갱신해 다시 보낸다.
    async function request(method, path, requestOptions = {}) {
      const { body, query, form, auth = true, retry = true, recover = true, slowNotice = true, headers: extraHeaders } = requestOptions;
      if (!fetchImpl) throw new ApiError({ code: "NETWORK" });
      const search = query ? Object.entries(query).filter(([, value]) => value !== undefined && value !== null && value !== "")
        .map(([key, value]) => `${encodeURIComponent(key)}=${encodeURIComponent(value)}`).join("&") : "";
      const url = `${baseUrl}${path}${search ? `?${search}` : ""}`;
      const headers = { ...extraHeaders };
      const init = { method, headers };
      if (auth && accessToken) headers.Authorization = `Bearer ${accessToken}`;
      if (form) {
        init.body = form;
      } else if (body !== undefined) {
        headers["Content-Type"] = "application/json";
        init.body = JSON.stringify(body);
      }

      let response;
      try {
        response = await sendWithRecovery(url, init, { recover, slowNotice, retryAfterTimeout: method === "GET" });
      } catch {
        throw new ApiError({ code: "NETWORK" });
      }

      if (response.status === 401 && auth && retry) {
        if (await refreshTokens()) return request(method, path, { ...requestOptions, retry: false });
        clearTokens();
        if (options.onAuthLost) options.onAuthLost();
        throw new ApiError({ code: "UNAUTHORIZED", status: 401 });
      }

      const data = await readBody(response);
      if (!response.ok) {
        throw new ApiError({ code: (data && data.code) || `HTTP_${response.status}`, message: data && data.message, status: response.status, details: data });
      }
      return data;
    }

    // 입력값: 없음
    // 출력값: 갱신 성공 여부
    // 기능: 동시에 여러 요청이 401을 받아도 리프레시 토큰은 한 번만 사용한다.
    function refreshTokens() {
      if (refreshing) return refreshing;
      const refreshToken = readRefreshToken();
      if (!refreshToken) return Promise.resolve(false);
      refreshing = (async () => {
        try {
          const tokens = await request("POST", "/api/auth/refresh", { body: { refreshToken }, auth: false, retry: false });
          saveTokens(tokens);
          return true;
        } catch (error) {
          if (error.code === "NETWORK") throw error;
          return false;
        } finally {
          refreshing = null;
        }
      })();
      return refreshing;
    }

    return {
      baseUrl,
      request,
      hasSession: () => Boolean(accessToken || readRefreshToken()),
      clearSession: clearTokens,

      // 입력값: 없음
      // 출력값: 없음
      // 기능: 앱이 시작될 때 잠든 서버를 미리 깨운다. 실패해도 화면에는 영향이 없다.
      async wakeServer() {
        try {
          await request("GET", "/health", { auth: false, retry: false, recover: false });
        } catch {
          // 깨우기에 실패해도 첫 요청에서 다시 시도한다.
        }
      },

      // 입력값: 아이디(또는 이메일)와 비밀번호
      // 출력값: 내 프로필
      // 기능: 로그인해 토큰을 보관하고 내 정보를 돌려준다.
      async login(login, password) {
        const tokens = await request("POST", "/api/auth/login", { body: { login, password }, auth: false });
        saveTokens(tokens);
        return request("GET", "/api/users/me");
      },

      // 입력값: 아이디, 이메일, 비밀번호, 약관 동의 객체
      // 출력값: 없음
      // 기능: 회원가입 후 같은 정보로 로그인하고 내 프로필을 돌려준다.
      async signup({ username, email, password, agreements }) {
        await request("POST", "/api/auth/signup", { body: { username, email, password, agreements }, auth: false });
        return this.login(username, password);
      },

      // 입력값: 없음
      // 출력값: 내 프로필 또는 null
      // 기능: 저장된 리프레시 토큰으로 새로고침 뒤에도 로그인 상태를 복원한다.
      async restoreSession() {
        if (!readRefreshToken()) return null;
        if (!(await refreshTokens())) {
          clearTokens();
          return null;
        }
        return request("GET", "/api/users/me");
      },

      // 입력값: 없음
      // 출력값: 없음
      // 기능: 서버에 리프레시 토큰 폐기를 알리고 이 브라우저의 토큰을 지운다.
      async logout() {
        const refreshToken = readRefreshToken();
        try {
          if (refreshToken) await request("POST", "/api/auth/logout", { body: { refreshToken }, auth: false });
        } catch {
          // 서버가 꺼져 있어도 이 브라우저에서는 로그아웃한다.
        }
        clearTokens();
      },

      getMe: () => request("GET", "/api/users/me"),
      updateMe: (body) => request("PUT", "/api/users/me", { body }),

      listEvents: (from, to) => request("GET", "/api/events", { query: { from, to } }),
      getEvent: (id) => request("GET", `/api/events/${id}`),
      createEvent: (body) => request("POST", "/api/events", { body }),
      updateEvent: (id, body) => request("PUT", `/api/events/${id}`, { body }),
      deleteEvent: (id) => request("DELETE", `/api/events/${id}`),
      setEventSettings: (id, body) => request("PUT", `/api/events/${id}/settings`, { body }),
      getEventShares: (id) => request("GET", `/api/events/${id}/shares`),
      setEventShares: (id, teamIds) => request("PUT", `/api/events/${id}/shares`, { body: { teamIds } }),

      getTimetable: () => request("GET", "/api/timetable"),
      saveTimetable: (body) => request("PUT", "/api/timetable", { body }),

      listTeams: () => request("GET", "/api/teams"),
      createTeam: (body) => request("POST", "/api/teams", { body }),
      joinTeam: (code) => request("POST", "/api/teams/join", { body: { code } }),
      listTeamMembers: (teamId) => request("GET", `/api/teams/${teamId}/members`),
      leaveTeam: (teamId, userId) => request("DELETE", `/api/teams/${teamId}/members/${userId}`),

      listNotifications: (status) => request("GET", "/api/notifications", { query: { status } }),
      readNotification: (id) => request("POST", `/api/notifications/${id}/read`),

      // 입력값: 이미지 파일, 선택 옵션(teamId)
      // 출력값: 분석 요청 응답(pending)
      // 기능: 공지 사진을 multipart로 올려 분석을 시작한다.
      createAnalysis(file, { teamId } = {}) {
        if (!FormDataImpl) throw new ApiError({ code: "NETWORK" });
        const form = new FormDataImpl();
        form.append("image", file, file.name || "notice.jpg");
        form.append("timezone", timezone);
        if (teamId) form.append("teamId", String(teamId));
        return request("POST", "/api/analyses", { form, slowNotice: false });
      },
      getAnalysis: (id) => request("GET", `/api/analyses/${id}`),
      retryAnalysis: (id) => request("POST", `/api/analyses/${id}/retry`, { slowNotice: false }),
      updateCandidate: (analysisId, candidateId, body) => request("PUT", `/api/analyses/${analysisId}/candidates/${candidateId}`, { body }),
      confirmAnalysis: (analysisId, candidateIds) => request("POST", `/api/analyses/${analysisId}/confirm`, { body: { candidateIds } }),

      // 입력값: 시간표 이미지 파일
      // 출력값: 서버가 읽은 시간표 { classes, periodTimes, lunchTime, routineTimes, warnings }
      // 기능: 시간표 사진을 multipart(image)로 올려 읽은 결과만 받는다. 서버는 저장하지 않으며 최대 60초 걸릴 수 있다.
      extractTimetable(file) {
        if (!FormDataImpl) throw new ApiError({ code: "NETWORK" });
        const form = new FormDataImpl();
        form.append("image", file, file.name || "timetable.jpg");
        return request("POST", "/api/timetable/extract", { form, slowNotice: false });
      },
    };
  }

  // 입력값: YYYY-MM-DD 날짜 문자열, 더할 일수
  // 출력값: 일수를 더한 YYYY-MM-DD
  // 기능: 시간대에 흔들리지 않게 UTC 기준으로 날짜만 계산한다.
  function addDays(dateKey, days) {
    const [year, month, day] = dateKey.split("-").map(Number);
    return new Date(Date.UTC(year, month - 1, day + days)).toISOString().slice(0, 10);
  }

  // 입력값: ISO 8601 시각 문자열
  // 출력값: 한국 시간 기준 { date: "YYYY-MM-DD", time: "HH:mm" }
  // 기능: 서버 시각을 화면에서 쓰는 날짜와 시간으로 나눈다.
  function toKstParts(isoText) {
    const shifted = new Date(new Date(isoText).getTime() + kstOffsetMs).toISOString();
    return { date: shifted.slice(0, 10), time: shifted.slice(11, 16) };
  }

  // 입력값: 날짜 YYYY-MM-DD, 시간 HH:mm
  // 출력값: +09:00 오프셋이 붙은 ISO 8601 문자열
  // 기능: 화면의 날짜와 시간을 서버로 보낼 시각으로 바꾼다.
  function toKstIso(date, time) {
    return `${date}T${time || "00:00"}:00+09:00`;
  }

  // 입력값: 서버 recurrence 객체 또는 null
  // 출력값: 화면의 반복 문구
  // 기능: 반복 규칙을 "매일", "매주 화요일" 같은 문구로 바꾼다.
  function recurrenceToRepeat(recurrence) {
    if (!recurrence) return "반복 안 함";
    if (recurrence.frequency === "DAILY") return "매일";
    if (recurrence.frequency === "WEEKLY") {
      const days = (recurrence.byDays || []).map((code) => recurrenceDayNames[code]).filter(Boolean);
      return days.length ? `매주 ${days.join("·")}요일` : "매주";
    }
    return recurrence.frequency === "MONTHLY" ? "매월" : "반복 안 함";
  }

  // 입력값: 화면의 반복 문구
  // 출력값: 서버 recurrence 객체 또는 null
  // 기능: 화면에서 고를 수 있는 반복 문구만 서버 규칙으로 바꾼다.
  function repeatToRecurrence(repeat) {
    if (repeat === "매일") return { frequency: "DAILY", interval: 1 };
    const match = /^매주 (.)요일$/u.exec(repeat || "");
    if (match && recurrenceDayCodes[match[1]]) return { frequency: "WEEKLY", interval: 1, byDays: [recurrenceDayCodes[match[1]]] };
    return null;
  }

  // 입력값: 일정 시작 ISO, 알림 시각 ISO 또는 null
  // 출력값: 화면의 알림 문구
  // 기능: 알림 시각과 시작 시각의 차이를 "10분 전" 같은 문구로 바꾼다.
  function reminderToAlarm(startsAt, reminderAt) {
    if (!reminderAt) return "알림 없음";
    const minutes = Math.round((new Date(startsAt).getTime() - new Date(reminderAt).getTime()) / 60000);
    return Object.keys(alarmOffsetMinutes).find((label) => alarmOffsetMinutes[label] === minutes) || "알림 없음";
  }

  // 입력값: 일정 시작 ISO, 화면의 알림 문구
  // 출력값: 알림 시각 ISO 또는 null
  // 기능: "10분 전" 같은 문구를 시작 시각에서 뺀 알림 시각으로 바꾼다.
  function alarmToReminderAt(startsAt, alarm) {
    if (!(alarm in alarmOffsetMinutes)) return null;
    return new Date(new Date(startsAt).getTime() - alarmOffsetMinutes[alarm] * 60000).toISOString();
  }

  // 입력값: 서버 일정 id, 회차 날짜 YYYY-MM-DD
  // 출력값: 화면에서 회차마다 다르게 쓰는 숫자 id
  // 기능: 반복 일정의 각 회차가 같은 서버 id를 쓰므로 날짜를 섞어 화면용 id를 만든다.
  function getOccurrenceId(serverId, date) {
    return serverId * 100000000 + Number(date.replace(/-/gu, ""));
  }

  // 입력값: 서버 일정 응답, 내 사용자 ID
  // 출력값: 화면에서 쓰는 일정 객체
  // 기능: 서버 일정(ISO 시각, checklist 배열)을 화면의 날짜·시간·준비물 문자열 형태로 바꾼다.
  function eventFromServer(raw, meId) {
    const startsAt = raw.occurrenceStartsAt || raw.startsAt;
    const durationMs = new Date(raw.endsAt).getTime() - new Date(raw.startsAt).getTime();
    const start = toKstParts(startsAt);
    const end = toKstParts(new Date(new Date(startsAt).getTime() + durationMs).toISOString());
    const spanDays = raw.allDay ? Math.max(1, Math.round(durationMs / 86400000)) : 1;
    const checklist = [...(raw.checklist || [])].sort((first, second) => first.sortOrder - second.sortOrder).map(({ content }) => content);
    const group = raw.category === "GROUP" || Boolean(raw.teamId);
    const isOccurrence = Boolean(raw.recurrence && raw.occurrenceStartsAt);
    return {
      id: isOccurrence ? getOccurrenceId(raw.id, start.date) : raw.id,
      serverId: raw.id,
      title: raw.title,
      category: group ? "그룹" : raw.category === "ASSIGNMENT" ? "과제" : "개인",
      hidden: Boolean(raw.hidden),
      personalMemo: raw.personalMemo ?? null,
      serverCategory: raw.category,
      date: start.date,
      start: raw.allDay ? "" : start.time,
      end: raw.allDay ? "" : end.time,
      allDay: Boolean(raw.allDay),
      spanDays,
      location: raw.location || "",
      preparation: checklist.join(", "),
      memo: raw.description || "",
      alarm: reminderToAlarm(raw.startsAt, raw.reminderAt),
      repeat: recurrenceToRepeat(raw.recurrence),
      recurrence: raw.recurrence || null,
      teamId: raw.teamId ?? null,
      createdById: raw.createdBy,
      isMine: raw.createdBy === meId,
      sharedToMe: Boolean(raw.sharedToMe),
      sharedTeamIds: raw.sharedTeamIds || [],
      version: raw.version,
      startsAt: raw.startsAt,
      timezone: raw.timezone || timezone,
      shared: Boolean(raw.sharedToMe) || (raw.sharedTeamIds || []).length > 0 || Boolean(raw.teamId),
    };
  }

  // 입력값: 일정 입력 초안, 수정 중인 기존 일정(없으면 null)
  // 출력값: POST/PUT /api/events 요청 본문
  // 기능: 날짜·시간·준비물 문자열을 서버 형식(ISO 시각, checklist 배열, recurrence)으로 바꾼다.
  function eventToServerBody(draft, existing = null) {
    const allDay = Boolean(draft.allDay);
    const span = allDay ? Math.max(1, (existing && existing.date === draft.date && existing.spanDays) || 1) : 1;
    const startsAt = toKstIso(draft.date, allDay ? "00:00" : draft.start);
    const endsAt = allDay ? toKstIso(addDays(draft.date, span), "00:00") : toKstIso(draft.date, draft.end);
    const checklist = String(draft.preparation || "").split(",").map((item) => item.trim()).filter(Boolean);
    const keepRecurrence = existing && existing.recurrence && recurrenceToRepeat(existing.recurrence) === draft.repeat;
    const body = {
      title: String(draft.title).trim(),
      startsAt,
      endsAt,
      timezone,
      description: draft.memo || "",
      location: draft.location || "",
      category: draft.category === "그룹" ? "GROUP" : (existing && existing.serverCategory && existing.serverCategory !== "GROUP" ? existing.serverCategory : "PERSONAL"),
      allDay,
      checklist,
      recurrence: keepRecurrence ? existing.recurrence : repeatToRecurrence(draft.repeat),
    };
    if (existing) body.version = existing.version;
    return body;
  }

  // 입력값: 서버 시간표 응답, 화면의 기본 교시·점심·루틴 시간
  // 출력값: 화면의 timetable·periodTimes·lunchTime·routineTimes
  // 기능: MON~FRI를 월~금으로 바꾸고, 서버에 값이 없으면 기본 시간을 채운다.
  function timetableFromServer(raw, defaults) {
    const periodTimes = raw.periodTimes && raw.periodTimes.length
      ? raw.periodTimes.map((period) => {
        const item = { period: period.period, start: period.start, end: period.end };
        if (period.label) item.label = period.label;
        if (period.isAfterSchool) item.isAfterSchool = true;
        return item;
      })
      : defaults.periodTimes.map((period) => ({ ...period }));
    const routineTimes = {};
    for (const key of ["morning", "cleaning", "homeroom"]) {
      const value = raw.routineTimes && raw.routineTimes[key];
      routineTimes[key] = value ? { label: value.label || defaults.routineTimes[key].label, start: value.start || "", end: value.end || "", note: value.note || "" } : { ...defaults.routineTimes[key] };
    }
    return {
      timetable: (raw.classes || []).map((item) => ({
        id: item.id, day: dayNames[item.day] || item.day, period: item.period, title: item.title,
        teacher: item.teacher || "", room: item.room || "", fixedTime: item.fixedTime || null,
      })),
      periodTimes,
      lunchTime: raw.lunchTime ? { start: raw.lunchTime.start, end: raw.lunchTime.end } : { ...defaults.lunchTime },
      routineTimes,
    };
  }

  // 입력값: POST /api/timetable/extract 응답
  // 출력값: { candidates, periodTimes, lunchTime, routineTimes, warnings }
  // 기능: MON~FRI를 월~금으로 바꾸고 uncertain을 확인 필요로 옮긴다. 응답에 없거나 null인 시간 정보는 null로 두어 기존 값을 유지하게 한다.
  function timetableExtractFromServer(raw) {
    const data = raw || {};
    const routineTimes = {};
    for (const key of ["morning", "cleaning", "homeroom"]) {
      const value = data.routineTimes && data.routineTimes[key];
      routineTimes[key] = value ? { label: value.label || "", start: value.start || "", end: value.end || "", note: value.note || "" } : null;
    }
    return {
      candidates: (data.classes || []).map((item) => ({
        title: String(item.title || ""), day: dayNames[item.day] || "", period: Number(item.period) || 0,
        teacher: item.teacher || "", room: item.room || "", needsReview: Boolean(item.uncertain),
      })),
      periodTimes: data.periodTimes && data.periodTimes.length ? data.periodTimes.map((period) => ({ period: period.period, start: period.start, end: period.end })) : null,
      lunchTime: data.lunchTime ? { start: data.lunchTime.start, end: data.lunchTime.end } : null,
      routineTimes,
      warnings: (data.warnings || []).map(String).filter(Boolean),
    };
  }

  // 입력값: 화면의 시간표 상태 { timetable, periodTimes, lunchTime, routineTimes }
  // 출력값: PUT /api/timetable 요청 본문
  // 기능: 월~금을 MON~FRI로 바꾸고 색상은 보내지 않는다.
  function timetableToServer({ timetable, periodTimes, lunchTime, routineTimes }) {
    return {
      classes: timetable.map((item) => ({
        day: dayCodes[item.day] || item.day, period: item.period, title: item.title,
        teacher: item.teacher || "", room: item.room || "", fixedTime: item.fixedTime || null,
      })),
      periodTimes: periodTimes.map((period) => ({
        period: period.period, start: period.start, end: period.end, label: period.label || "", isAfterSchool: Boolean(period.isAfterSchool),
      })),
      lunchTime: lunchTime ? { start: lunchTime.start, end: lunchTime.end } : null,
      routineTimes: Object.fromEntries(Object.entries(routineTimes).map(([key, value]) => [key, { label: value.label || "", start: value.start || "", end: value.end || "", note: value.note || "" }])),
    };
  }

  // 입력값: 서버 팀 응답, 팀원 응답 목록(없으면 빈 배열)
  // 출력값: 화면의 그룹 객체
  // 기능: 초대 코드·내 역할·구성원 이름을 화면의 그룹 모양으로 바꾼다.
  function groupFromServer(team, members = [], previous = null) {
    return {
      id: team.id,
      name: team.name,
      description: team.description || "",
      code: team.inviteCode || "",
      color: team.color || "violet",
      type: previous ? previous.type : "그룹",
      icon: previous ? previous.icon : "users",
      myRole: team.myRole,
      members: [],
      roster: members.map((member) => ({ name: member.name, owner: member.role === "OWNER", userId: member.userId })),
      eventIds: [],
      memberCountLoaded: members.length > 0,
    };
  }

  // 입력값: 서버 알림, 일정 id → 일정 제목 맵, 기준 시각(Date)
  // 출력값: 화면의 알림 항목
  // 기능: kind와 일정 제목으로 알림 문구를 만들고 readAt을 isRead로 옮긴다.
  function notificationFromServer(raw, titles, now = new Date()) {
    const title = titles.get(raw.eventId) || "일정";
    const messages = {
      EVENT_REMINDER: `${title} 일정이 곧 시작해요.`,
      TEAM_EVENT_CREATED: `${title} 그룹 일정이 추가되었어요.`,
      TEAM_EVENT_UPDATED: `${title} 그룹 일정이 변경되었어요.`,
      TEAM_EVENT_DELETED: `${title} 그룹 일정이 삭제되었어요.`,
    };
    const when = new Date(raw.sentAt || raw.scheduledAt || raw.createdAt);
    const kst = toKstParts(when.toISOString());
    const today = toKstParts(now.toISOString()).date;
    const ageDays = Math.floor((new Date(`${today}T00:00:00Z`) - new Date(`${kst.date}T00:00:00Z`)) / 86400000);
    const isEvent = raw.kind === "EVENT_REMINDER";
    return {
      id: raw.id,
      type: isEvent ? "event" : "group",
      section: ageDays <= 0 ? "오늘" : ageDays < 7 ? "이번 주" : "이전 알림",
      title: messages[raw.kind] || `${title} 알림이 도착했어요.`,
      meta: `${isEvent ? "일정" : "그룹"} · ${ageDays <= 0 ? kst.time : kst.date.slice(5).replace("-", "/")}`,
      isRead: Boolean(raw.readAt),
      eventId: raw.eventId,
    };
  }

  const uncertainFieldLabels = { title: "제목", startDate: "날짜", endDate: "날짜", startTime: "시간", endTime: "시간", timezone: "시간대", location: "장소", materials: "준비물", description: "메모", recurring: "반복" };

  // 입력값: 서버 분석 후보, 후보 id 앞자리 구분이 필요 없는 선택 상태
  // 출력값: 화면의 후보 객체
  // 기능: startDate·startTime·materials 등을 화면의 date·start·preparation으로 바꾸고 모호한 필드를 표시용 이름으로 바꾼다.
  function candidateFromServer(raw) {
    const hasTime = Boolean(raw.startTime || raw.endTime);
    return {
      id: raw.id,
      serverId: raw.id,
      selected: true,
      title: raw.title || "",
      date: raw.startDate || "",
      endDate: raw.endDate || "",
      start: raw.startTime || "",
      end: raw.endTime || "",
      allDay: !hasTime,
      location: raw.location || "",
      preparation: (raw.materials || []).join(", "),
      memo: raw.description || "",
      alarm: "알림 없음",
      repeat: recurrenceToRepeat(raw.recurrence),
      recurring: Boolean(raw.recurring),
      recurrence: raw.recurrence || null,
      recurrenceNote: raw.recurrenceNote || "",
      timezone: raw.timezone || timezone,
      source: raw.recurrenceNote || "",
      uncertainRaw: raw.uncertainFields || [],
      uncertain: [...new Set((raw.uncertainFields || []).map((field) => uncertainFieldLabels[field] || field))],
      warnings: raw.warnings || [],
      errors: [],
      eventId: raw.eventId ?? null,
    };
  }

  // 입력값: 화면의 후보 객체, 확인했다고 표시할 필드 이름 목록
  // 출력값: PUT /api/analyses/{id}/candidates/{candidateId} 요청 본문
  // 기능: 후보 전체 값을 서버 형식으로 보낸다. 시간대는 항상 포함한다.
  function candidateToUpdateBody(candidate, resolvedFields = []) {
    const materials = String(candidate.preparation || "").split(",").map((item) => item.trim()).filter(Boolean);
    return {
      title: candidate.title || "",
      startDate: candidate.date || "",
      startTime: candidate.start || "",
      endDate: candidate.endDate || "",
      endTime: candidate.end || "",
      timezone: candidate.timezone || timezone,
      location: candidate.location || "",
      materials,
      description: candidate.memo || "",
      recurring: Boolean(candidate.recurring),
      recurrenceNote: candidate.recurrenceNote || "",
      resolvedFields,
      recurrence: candidate.recurrence || null,
    };
  }

  return {
    defaultBaseUrl, cloudBaseUrl, resolveBaseUrl, refreshTokenKey, ApiError, createApiClient, getErrorMessage, getCandidateErrorMessage,
    mappers: {
      addDays, getOccurrenceId, toKstParts, toKstIso, recurrenceToRepeat, repeatToRecurrence, reminderToAlarm, alarmToReminderAt,
      eventFromServer, eventToServerBody, timetableFromServer, timetableExtractFromServer, timetableToServer, groupFromServer,
      notificationFromServer, candidateFromServer, candidateToUpdateBody,
    },
  };
});

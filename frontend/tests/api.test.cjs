const assert = require("node:assert/strict");
const test = require("node:test");
const { createApiClient, getErrorMessage, mappers, resolveBaseUrl } = require("../js/api.js");

// 입력값: 요청 순서대로 돌려줄 응답 목록 또는 응답 함수
// 출력값: 호출 기록이 있는 가짜 fetch와 저장소
// 기능: 서버 없이 api.js의 토큰 처리와 오류 변환을 검사하기 위한 도구를 만든다.
function createFakes(responses) {
  const calls = [];
  const queue = [...responses];
  const fetchImpl = async (url, init) => {
    calls.push({ url, init });
    const next = queue.shift();
    if (next instanceof Error) throw next;
    const { status = 200, body = null } = typeof next === "function" ? next(url, init) : next;
    return { status, ok: status >= 200 && status < 300, text: async () => (body === null ? "" : JSON.stringify(body)) };
  };
  const store = new Map();
  const storage = { getItem: (key) => store.get(key) ?? null, setItem: (key, value) => store.set(key, value), removeItem: (key) => store.delete(key) };
  return { calls, fetchImpl, storage, store };
}

test("로그인하면 액세스 토큰은 메모리에, 리프레시 토큰은 저장소에 두고 이후 요청에 Authorization을 붙인다", async () => {
  const fakes = createFakes([
    { body: { accessToken: "access-1", refreshToken: "refresh-1" } },
    { body: { id: 2, name: "김데모", username: "demo" } },
  ]);
  const client = createApiClient({ baseUrl: "http://test", fetchImpl: fakes.fetchImpl, storage: fakes.storage });
  const me = await client.login("demo", "demo1234!");
  assert.equal(me.username, "demo");
  assert.equal(fakes.store.get("planit.refreshToken"), "refresh-1");
  assert.deepEqual(JSON.parse(fakes.calls[0].init.body), { login: "demo", password: "demo1234!" });
  assert.equal(fakes.calls[0].init.headers.Authorization, undefined);
  assert.equal(fakes.calls[1].init.headers.Authorization, "Bearer access-1");
  assert.equal(fakes.calls[1].url, "http://test/api/users/me");
});

test("401을 받으면 리프레시 토큰으로 한 번만 갱신하고 같은 요청을 다시 보낸다", async () => {
  const fakes = createFakes([
    { body: { accessToken: "access-1", refreshToken: "refresh-1" } },
    { status: 401, body: { code: "UNAUTHORIZED", message: "x" } },
    { body: { accessToken: "access-2", refreshToken: "refresh-2" } },
    { body: [{ id: 1 }] },
  ]);
  const client = createApiClient({ baseUrl: "http://test", fetchImpl: fakes.fetchImpl, storage: fakes.storage });
  fakes.store.set("planit.refreshToken", "refresh-0");
  await client.request("POST", "/api/auth/login", { body: {}, auth: false });
  const events = await client.listEvents("2026-12-01", "2026-12-31");
  assert.deepEqual(events, [{ id: 1 }]);
  assert.equal(fakes.calls[2].url, "http://test/api/auth/refresh");
  assert.deepEqual(JSON.parse(fakes.calls[2].init.body), { refreshToken: "refresh-0" });
  assert.equal(fakes.calls[3].init.headers.Authorization, "Bearer access-2");
  assert.equal(fakes.calls[3].url, "http://test/api/events?from=2026-12-01&to=2026-12-31");
  assert.equal(fakes.store.get("planit.refreshToken"), "refresh-2");
});

test("갱신도 실패하면 토큰을 지우고 로그인 화면으로 보내는 콜백을 한 번 부른다", async () => {
  let lost = 0;
  const fakes = createFakes([{ status: 401, body: { code: "UNAUTHORIZED" } }, { status: 401, body: { code: "REFRESH_TOKEN_REUSED" } }]);
  const client = createApiClient({ baseUrl: "http://test", fetchImpl: fakes.fetchImpl, storage: fakes.storage, onAuthLost: () => { lost += 1; } });
  fakes.store.set("planit.refreshToken", "old");
  await assert.rejects(client.getMe(), (error) => error.code === "UNAUTHORIZED");
  assert.equal(lost, 1);
  assert.equal(fakes.store.has("planit.refreshToken"), false);
});

test("서버 오류 코드를 한국어 문구로 바꾸고 서버가 꺼져 있으면 연결 안내를 준다", async () => {
  const fakes = createFakes([{ status: 409, body: { code: "ALREADY_TEAM_MEMBER", message: "dup" } }, new TypeError("Failed to fetch")]);
  const client = createApiClient({ baseUrl: "http://test", fetchImpl: fakes.fetchImpl, storage: fakes.storage });
  await assert.rejects(client.joinTeam("PLN-AAAA"), (error) => error.code === "ALREADY_TEAM_MEMBER" && error.userMessage === "이미 참여한 그룹이에요");
  await assert.rejects(client.listTeams(), (error) => error.code === "NETWORK" && /서버에 연결할 수 없어요/u.test(getErrorMessage(error)));
});

test("저장된 리프레시 토큰이 없으면 세션 복원은 아무 요청도 보내지 않는다", async () => {
  const fakes = createFakes([]);
  const client = createApiClient({ baseUrl: "http://test", fetchImpl: fakes.fetchImpl, storage: fakes.storage });
  assert.equal(await client.restoreSession(), null);
  assert.equal(fakes.calls.length, 0);
});

test("일정 변환: 서버 일정은 한국 시간 날짜·시간과 준비물 문자열이 되고 종일은 하루로 유지된다", () => {
  const item = mappers.eventFromServer({
    id: 7, teamId: null, createdBy: 2, title: "과학 수행평가", startsAt: "2026-12-16T09:00:00+09:00", endsAt: "2026-12-16T10:00:00+09:00",
    category: "ASSIGNMENT", allDay: false, version: 3, reminderAt: "2026-12-16T08:50:00+09:00", recurrence: null, sharedToMe: false,
    checklist: [{ content: "필기구", sortOrder: 1 }, { content: "실험복", sortOrder: 0 }], sharedTeamIds: [],
  }, 2);
  assert.deepEqual([item.date, item.start, item.end, item.alarm, item.preparation, item.category, item.isMine], ["2026-12-16", "09:00", "10:00", "10분 전", "실험복, 필기구", "과제", true]);
  const allDay = mappers.eventFromServer({ id: 8, createdBy: 2, title: "성탄절", startsAt: "2026-12-25T00:00:00+09:00", endsAt: "2026-12-26T00:00:00+09:00", category: "PERSONAL", allDay: true, version: 0 }, 2);
  assert.deepEqual([allDay.date, allDay.allDay, allDay.spanDays], ["2026-12-25", true, 1]);
});

test("일정 변환: 종일 일정은 그날 00:00부터 다음 날 00:00으로 보내고 쉼표 준비물과 반복을 서버 형식으로 바꾼다", () => {
  const body = mappers.eventToServerBody({
    title: " 소풍 ", category: "그룹", date: "2026-12-31", start: "09:00", end: "10:00", allDay: true,
    location: "공원", preparation: "도시락, 돗자리,, ", memo: "메모", repeat: "매주 화요일",
  });
  assert.equal(body.startsAt, "2026-12-31T00:00:00+09:00");
  assert.equal(body.endsAt, "2027-01-01T00:00:00+09:00");
  assert.deepEqual([body.title, body.category, body.allDay, body.checklist], ["소풍", "GROUP", true, ["도시락", "돗자리"]]);
  assert.deepEqual(body.recurrence, { frequency: "WEEKLY", interval: 1, byDays: ["TU"] });
  const timed = mappers.eventToServerBody({ title: "a", category: "개인", date: "2026-12-18", start: "09:00", end: "10:30", allDay: false, repeat: "반복 안 함" }, { version: 4, serverCategory: "PERSONAL" });
  assert.deepEqual([timed.startsAt, timed.endsAt, timed.category, timed.recurrence, timed.version], ["2026-12-18T09:00:00+09:00", "2026-12-18T10:30:00+09:00", "PERSONAL", null, 4]);
});

test("알림 문구는 시작 시각에서 뺀 reminderAt으로 바뀌고 거꾸로도 변환된다", () => {
  const startsAt = "2026-12-18T09:00:00+09:00";
  assert.equal(mappers.alarmToReminderAt(startsAt, "1시간 전"), "2026-12-17T23:00:00.000Z");
  assert.equal(mappers.alarmToReminderAt(startsAt, "알림 없음"), null);
  assert.equal(mappers.reminderToAlarm(startsAt, "2026-12-17T09:00:00+09:00"), "1일 전");
});

test("시간표 변환: 월~금과 MON~FRI를 서로 바꾸고 색상은 보내지 않으며 서버에 값이 없으면 기본 시간을 쓴다", () => {
  const defaults = { periodTimes: [{ period: 1, start: "08:20", end: "09:10" }], lunchTime: { start: "12:10", end: "13:00" }, routineTimes: { morning: { label: "조회", start: "08:05", end: "08:20", note: "" }, cleaning: { label: "청소", start: "", end: "", note: "" }, homeroom: { label: "종례", start: "", end: "", note: "" } } };
  const view = mappers.timetableFromServer({ classes: [{ id: 1, day: "TUE", period: 2, title: "과학", teacher: "", room: "", color: "violet", fixedTime: null }], periodTimes: [], lunchTime: null, routineTimes: { morning: null } }, defaults);
  assert.deepEqual([view.timetable[0].day, view.periodTimes[0].start, view.lunchTime.start, view.routineTimes.morning.label], ["화", "08:20", "12:10", "조회"]);
  const body = mappers.timetableToServer(view);
  assert.equal(body.classes[0].day, "TUE");
  assert.equal("color" in body.classes[0], false);
});

test("분석 후보 변환: 모호한 필드는 표시용 이름이 되고 수정 본문은 시간대와 준비물 배열을 포함한다", () => {
  const candidate = mappers.candidateFromServer({ id: 5, title: "수행평가", startDate: "2026-12-20", startTime: null, endDate: null, endTime: null, timezone: "Asia/Seoul", location: "", materials: ["계산기"], description: "", recurring: false, uncertainFields: ["startDate", "location"], warnings: [], recurrence: null });
  assert.deepEqual([candidate.date, candidate.allDay, candidate.uncertain, candidate.preparation], ["2026-12-20", true, ["날짜", "장소"], "계산기"]);
  const body = mappers.candidateToUpdateBody({ ...candidate, preparation: "계산기, 필기구" }, ["location"]);
  assert.deepEqual([body.timezone, body.materials, body.resolvedFields, body.startDate], ["Asia/Seoul", ["계산기", "필기구"], ["location"], "2026-12-20"]);
});

test("알림 변환: 종류와 일정 제목으로 문구를 만들고 readAt을 isRead로 옮긴다", () => {
  const titles = new Map([[9, "팀 프로젝트"]]);
  const now = new Date("2026-12-18T03:00:00Z");
  const item = mappers.notificationFromServer({ id: 1, kind: "TEAM_EVENT_CREATED", eventId: 9, sentAt: "2026-12-18T01:00:00Z", readAt: null }, titles, now);
  assert.deepEqual([item.title, item.type, item.section, item.isRead], ["팀 프로젝트 그룹 일정이 추가되었어요.", "group", "오늘", false]);
  assert.equal(mappers.notificationFromServer({ id: 2, kind: "EVENT_REMINDER", eventId: 9, sentAt: "2026-12-10T01:00:00Z", readAt: "2026-12-10T02:00:00Z" }, titles, now).isRead, true);
});

test("시간표 인식: extractTimetable은 image를 multipart로 보내고, 응답은 월~금·확인 필요·null 시간으로 바뀐다", async () => {
  const fakes = createFakes([{ body: { classes: [{ day: "MON", period: 1, title: "학급자치", teacher: "", room: "", uncertain: true }], periodTimes: [], lunchTime: null, routineTimes: { morning: { label: "조회", start: "08:05", end: "08:20", note: "" }, cleaning: null }, warnings: ["흐려요"] } }]);
  const client = createApiClient({ baseUrl: "http://test", fetchImpl: fakes.fetchImpl, storage: fakes.storage, FormDataImpl: FormData });
  const raw = await client.extractTimetable(new File([new Uint8Array([1])], "t.png", { type: "image/png" }));
  assert.equal(fakes.calls[0].url, "http://test/api/timetable/extract");
  assert.equal(fakes.calls[0].init.method, "POST");
  assert.equal(fakes.calls[0].init.body.get("image").name, "t.png");
  const mapped = mappers.timetableExtractFromServer(raw);
  assert.deepEqual(mapped.candidates, [{ title: "학급자치", day: "월", period: 1, teacher: "", room: "", needsReview: true }]);
  assert.equal(mapped.periodTimes, null);
  assert.equal(mapped.lunchTime, null);
  assert.deepEqual([mapped.routineTimes.morning.start, mapped.routineTimes.cleaning, mapped.routineTimes.homeroom], ["08:05", null, null]);
  assert.deepEqual(mapped.warnings, ["흐려요"]);
  assert.match(getErrorMessage("INVALID_IMAGE"), /사진을 읽을 수 없어요/u);
});

test("서버 주소: 지정한 값이 우선이고, 없으면 localhost·127.0.0.1만 로컬 서버, 배포 사이트는 클라우드 서버를 쓴다", () => {
  assert.equal(resolveBaseUrl("http://custom:9000", "gkatjgml3.github.io"), "http://custom:9000");
  assert.equal(resolveBaseUrl("", "localhost"), "http://localhost:8080");
  assert.equal(resolveBaseUrl(undefined, "127.0.0.1"), "http://localhost:8080");
  assert.equal(resolveBaseUrl(undefined, "gkatjgml3.github.io"), "https://planit-backend-449f.onrender.com");
  assert.equal(resolveBaseUrl(undefined, "localhost.evil.com"), "https://planit-backend-449f.onrender.com");
  assert.equal(resolveBaseUrl(undefined, ""), "http://localhost:8080");
});

test("하루 한도: 429 AI_DAILY_LIMIT_REACHED는 한국어 안내(직접 입력 가능)로 바뀐다", async () => {
  const fakes = createFakes([{ status: 429, body: { code: "AI_DAILY_LIMIT_REACHED", message: "limit" } }]);
  const client = createApiClient({ baseUrl: "http://test", fetchImpl: fakes.fetchImpl, storage: fakes.storage });
  await assert.rejects(client.request("POST", "/api/analyses"), (error) => {
    assert.equal(error.code, "AI_DAILY_LIMIT_REACHED");
    assert.match(getErrorMessage(error), /오늘 사진 분석 가능 횟수를 모두 썼어요. 내일 다시 시도해 주세요.*직접 입력/u);
    return true;
  });
});

test("연결이 끊기면 /health로 깨운 뒤 최대 2번 다시 보내고, 그래도 안 되면 기존 연결 오류를 낸다", async () => {
  const wakes = createFakes([new Error("down"), { body: null }, new Error("down"), { body: null }, { body: { ok: true } }]);
  const client = createApiClient({ baseUrl: "http://test", fetchImpl: wakes.fetchImpl, storage: wakes.storage });
  assert.deepEqual(await client.request("POST", "/api/x", { body: {} }), { ok: true });
  assert.deepEqual(wakes.calls.map(({ url }) => url.replace("http://test", "")), ["/api/x", "/health", "/api/x", "/health", "/api/x"]);
  const failing = createFakes([new Error("a"), { body: null }, new Error("b"), { body: null }, new Error("c")]);
  const failingClient = createApiClient({ baseUrl: "http://test", fetchImpl: failing.fetchImpl, storage: failing.storage });
  await assert.rejects(failingClient.request("GET", "/api/x"), (error) => error.code === "NETWORK" && /서버에 연결할 수 없어요/u.test(error.userMessage));
  assert.equal(failing.calls.length, 5);
});

test("4초 넘게 걸리면 onSlowChange(true), 끝나면 false를 부르고, 75초가 지나면 요청을 끊는다(POST는 다시 보내지 않는다)", async () => {
  const timers = [];
  const events = [];
  let resolveFetch;
  const fetchImpl = () => new Promise((resolve) => { resolveFetch = resolve; });
  const client = createApiClient({
    baseUrl: "http://test", fetchImpl, storage: createFakes([]).storage,
    setTimer: (handler, milliseconds) => { timers.push({ handler, milliseconds }); return timers.length; }, clearTimer: () => {},
    onSlowChange: (slow) => events.push(slow),
  });
  const pending = client.request("GET", "/api/x");
  assert.deepEqual(timers.map(({ milliseconds }) => milliseconds).sort((a, b) => a - b), [4000, 75000]);
  timers.find(({ milliseconds }) => milliseconds === 4000).handler();
  resolveFetch({ status: 200, ok: true, text: async () => "{}" });
  await pending;
  assert.deepEqual(events, [true, false]);

  const posts = [];
  const hanging = createApiClient({
    baseUrl: "http://test", fetchImpl: () => { posts.push(1); return new Promise(() => {}); }, storage: createFakes([]).storage,
    setTimer: (handler, milliseconds) => { if (milliseconds === 75000) handler(); return 1; }, clearTimer: () => {},
  });
  await assert.rejects(hanging.request("POST", "/api/x", { body: {} }), (error) => error.code === "NETWORK");
  assert.equal(posts.length, 1);
});

test("wakeServer는 /health를 한 번 부르고 실패해도 예외를 내지 않는다", async () => {
  const fakes = createFakes([{ status: 503, body: null }]);
  const client = createApiClient({ baseUrl: "http://test", fetchImpl: fakes.fetchImpl, storage: fakes.storage });
  await client.wakeServer();
  assert.deepEqual(fakes.calls.map(({ url }) => url), ["http://test/health"]);
});

test("안내 알림: AI 요청(extractTimetable·createAnalysis)은 알림 타이머를 걸지 않고, 한 번이라도 응답이 오면 이후 요청에도 걸지 않는다", async () => {
  const timers = [];
  const makeClient = (responses) => {
    const fakes = createFakes(responses);
    return createApiClient({
      baseUrl: "http://test", fetchImpl: fakes.fetchImpl, storage: fakes.storage, FormDataImpl: FormData,
      setTimer: (handler, milliseconds) => { timers.push(milliseconds); return timers.length; }, clearTimer: () => {}, onSlowChange: () => {},
    });
  };
  const file = new File([new Uint8Array([1])], "t.png", { type: "image/png" });
  const ai = makeClient([{ body: {} }, { body: {} }]);
  await ai.extractTimetable(file);
  await ai.createAnalysis(file);
  assert.equal(timers.includes(4000), false);
  timers.length = 0;
  const normal = makeClient([{ body: {} }, { body: {} }]);
  await normal.request("GET", "/api/a");
  assert.equal(timers.filter((milliseconds) => milliseconds === 4000).length, 1);
  await normal.request("GET", "/api/b");
  assert.equal(timers.filter((milliseconds) => milliseconds === 4000).length, 1);
});

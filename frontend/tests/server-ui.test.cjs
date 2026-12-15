const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const appSource = fs.readFileSync(path.join(__dirname, "../js/app.js"), "utf8");
const apiSource = fs.readFileSync(path.join(__dirname, "../js/api.js"), "utf8");

// 입력값: 경로별 응답 함수 목록 { "GET /api/events": (body, url) => ({status, body}) }, 저장된 리프레시 토큰
// 출력값: 서버 연동 모드로 불러온 앱, 요청 기록과 조작 도구
// 기능: api.js를 함께 불러오고 window.fetch를 가짜 서버로 바꿔 서버 연동 화면 흐름을 검사한다.
function createServerApp(routes = {}, { refreshToken = "", hash = "", setTimeout: timerOverride } = {}) {
  const root = { innerHTML: "", addEventListener() {} };
  const calls = [];
  const storage = new Map(refreshToken ? [["planit.refreshToken", refreshToken]] : []);
  const listeners = {};
  const location = { hash, pathname: "/frontend/index.html", search: "" };
  const historyLog = [];
  const window = {
    PLANIT_API_BASE: "http://fake",
    location,
    history: {
      pushState: (_state, _title, url) => { location.hash = url; historyLog.push(["push", url]); },
      replaceState: (_state, _title, url) => { location.hash = url.includes("#") ? url.slice(url.indexOf("#")) : ""; historyLog.push(["replace", url]); },
    },
    addEventListener: (name, handler) => { listeners[name] = handler; },
    sessionStorage: { getItem: () => null, setItem() { throw new Error("서버 연동 모드는 sessionStorage에 저장하지 않아야 해요"); } },
    localStorage: { getItem: (key) => storage.get(key) ?? null, setItem: (key, value) => storage.set(key, value), removeItem: (key) => storage.delete(key) },
    setTimeout: (handler, milliseconds = 0) => (milliseconds >= 3000 ? 0 : setTimeout(handler, Math.min(milliseconds, 3))),
    clearTimeout: () => {},
    FormData,
    fetch: async (url, init = {}) => {
      const key = `${init.method} ${url.replace("http://fake", "").split("?")[0]}`;
      const body = init.body && typeof init.body === "string" ? JSON.parse(init.body) : init.body;
      calls.push({ key, body, url, headers: init.headers });
      const handler = routes[key];
      if (!handler) return { status: 404, ok: false, text: async () => JSON.stringify({ code: "NOT_FOUND", message: key }) };
      const { status = 200, body: responseBody = null } = await handler(body, url);
      return { status, ok: status < 300, text: async () => (responseBody === null ? "" : JSON.stringify(responseBody)) };
    },
  };
  if (timerOverride) window.setTimeout = timerOverride;
  const context = vm.createContext({
    Date, URL: class TestUrl extends URL { static createObjectURL() { return "blob:test"; } static revokeObjectURL() {} }, document: { querySelector: () => root }, window, console,
  });
  vm.runInContext(apiSource, context);
  vm.runInContext(appSource, context);
  return {
    root, calls, storage, window, location, historyLog,
    // 입력값: 이동할 해시 / 출력값: 없음 / 기능: 주소창이나 뒤로 가기로 해시가 바뀐 것처럼 흉내 낸다.
    changeHash: (nextHash) => { location.hash = nextHash; listeners.hashchange?.({}); },
    evaluate: (code) => vm.runInContext(code, context),
    flush: async () => { for (let i = 0; i < 12; i += 1) await new Promise((resolve) => setImmediate(resolve)); },
    click: (action, data = {}) => {
      context.mockClick = { target: { closest: () => ({ dataset: { action, ...data } }) } };
      vm.runInContext("handleClick(mockClick)", context);
    },
    submit: (form) => {
      context.mockSubmit = { preventDefault() {}, target: { closest: () => ({ dataset: { form } }) } };
      vm.runInContext("handleSubmit(mockSubmit)", context);
    },
  };
}

const demoUser = { id: 2, email: "demo@demo.planit", name: "김데모", username: "demo", school: "한국고등학교", grade: "2학년" };
const loginRoutes = {
  "POST /api/auth/login": () => ({ body: { accessToken: "a1", refreshToken: "r1" } }),
  "GET /api/users/me": () => ({ body: demoUser }),
  "GET /api/events": () => ({ body: [] }),
  "GET /api/teams": () => ({ body: [] }),
  "GET /api/timetable": () => ({ body: { classes: [], periodTimes: [], lunchTime: null, routineTimes: {} } }),
  "GET /api/notifications": () => ({ body: [] }),
};

test("서버 연동 모드: 로그인하면 아이디로 요청하고 홈에 내 이름을 보이며 예시 일정은 없다", async () => {
  const app = createServerApp(loginRoutes);
  app.evaluate('state.login.username = "demo"; state.login.password = "demo1234!";');
  app.submit("login");
  await app.flush();
  assert.deepEqual(app.calls.find(({ key }) => key === "POST /api/auth/login").body, { login: "demo", password: "demo1234!" });
  assert.equal(app.evaluate("state.currentView"), "home");
  assert.match(app.root.innerHTML, /안녕하세요, 김데모님!/u);
  assert.doesNotMatch(app.root.innerHTML, /JAVA 수행평가|서희/u);
  assert.equal(app.evaluate("state.events.length"), 0);
  assert.equal(app.storage.get("planit.refreshToken"), "r1");
});

test("서버 연동 모드: 아이디나 비밀번호가 틀리면 로그인 화면에 이유를 보이고 홈으로 가지 않는다", async () => {
  const app = createServerApp({ "POST /api/auth/login": () => ({ status: 401, body: { code: "INVALID_CREDENTIALS", message: "x" } }) });
  app.evaluate('state.login.username = "demo"; state.login.password = "wrong";');
  app.submit("login");
  await app.flush();
  assert.equal(app.evaluate("state.currentView"), "login");
  assert.match(app.root.innerHTML, /아이디 또는 비밀번호가 맞지 않아요/u);
});

test("서버 연동 모드: 서버가 꺼져 있으면 오류 없이 연결 안내를 보인다", async () => {
  const app = createServerApp({});
  app.window.fetch = async () => { throw new TypeError("Failed to fetch"); };
  app.evaluate('state.login.username = "demo"; state.login.password = "demo1234!";');
  app.submit("login");
  await app.flush();
  assert.equal(app.evaluate("state.currentView"), "login");
  assert.match(app.root.innerHTML, /서버에 연결할 수 없어요/u);
});

test("서버 연동 모드: 회원가입은 약관 동의 값을 함께 보내고 아이디 중복이면 가입 화면에 이유를 보인다", async () => {
  const app = createServerApp({ ...loginRoutes, "POST /api/auth/signup": () => ({ status: 409, body: { code: "USERNAME_TAKEN", message: "dup" } }) });
  app.click("open-signup");
  app.evaluate('state.signup = { username: "new_user", email: "new@example.com", password: "abc12345" }; state.terms = { service: true, privacy: true, notification: false }; state.currentView = "terms";');
  app.click("complete-signup");
  await app.flush();
  assert.deepEqual(app.calls.find(({ key }) => key === "POST /api/auth/signup").body, {
    username: "new_user", email: "new@example.com", password: "abc12345", agreements: { service: true, privacy: true, notification: false },
  });
  assert.equal(app.evaluate("state.currentView"), "signup");
  assert.match(app.root.innerHTML, /이미 사용 중인 아이디예요/u);
});

test("서버 연동 모드: 새로고침하면 저장된 리프레시 토큰으로 로그인을 복원하고 로그아웃하면 데이터를 비운다", async () => {
  const app = createServerApp({
    ...loginRoutes,
    "POST /api/auth/refresh": () => ({ body: { accessToken: "a2", refreshToken: "r2" } }),
    "POST /api/auth/logout": () => ({ body: null }),
  }, { refreshToken: "r1" });
  await app.flush();
  assert.equal(app.evaluate("state.currentView"), "home");
  assert.equal(app.storage.get("planit.refreshToken"), "r2");
  app.click("logout");
  await app.flush();
  assert.equal(app.evaluate("state.currentView"), "login");
  assert.equal(app.evaluate("state.profile.username"), "");
  assert.equal(app.storage.has("planit.refreshToken"), false);
  assert.deepEqual(app.calls.find(({ key }) => key === "POST /api/auth/logout").body, { refreshToken: "r2" });
});

test("서버 연동 모드: 프로필 저장은 이름·학교·학년만 PUT으로 보낸다", async () => {
  const app = createServerApp({ ...loginRoutes, "PUT /api/users/me": (body) => ({ body: { ...demoUser, ...body } }) });
  app.evaluate('state.login.username = "demo"; state.login.password = "x";');
  app.submit("login");
  await app.flush();
  app.evaluate('state.profile.name = "새이름"; state.profile.school = "다른고"; state.currentView = "profileEdit";');
  app.submit("profile");
  await app.flush();
  assert.deepEqual(app.calls.find(({ key }) => key === "PUT /api/users/me").body, { name: "새이름", school: "다른고", grade: "2학년" });
  assert.equal(app.evaluate("state.currentView"), "settings");
});

const rawEvent = (overrides = {}) => ({
  id: 1, teamId: null, createdBy: 2, title: "과학 수행평가", startsAt: "2026-12-18T09:00:00+09:00", endsAt: "2026-12-18T10:00:00+09:00", timezone: "Asia/Seoul",
  description: "보고서", location: "과학실", category: "ASSIGNMENT", allDay: false, version: 0, hidden: false, reminderAt: null, personalMemo: null,
  checklist: [{ id: 1, content: "실험복", sortOrder: 0 }], recurrence: null, occurrenceStartsAt: null, sharedToMe: false, sharedTeamIds: [], ...overrides,
});

// 입력값: 경로 응답 덮어쓰기
// 출력값: 로그인을 마치고 홈이 열린 서버 연동 앱
// 기능: 일정 관련 테스트에서 반복되는 로그인과 첫 데이터 불러오기를 처리한다.
async function createLoggedInApp(overrides = {}, options = {}) {
  const app = createServerApp({ ...loginRoutes, ...overrides }, options);
  app.evaluate('state.login.username = "demo"; state.login.password = "x"; state.selectedDate = "2026-12-18";');
  app.submit("login");
  await app.flush();
  return app;
}

test("서버 연동 모드: 홈은 불러온 날짜 기준으로 서버 일정을 보이고 조회 기간은 기준 월 앞뒤 한 달이다", async () => {
  const app = await createLoggedInApp({ "GET /api/events": () => ({ body: [rawEvent()] }) });
  const listCall = app.calls.find(({ key }) => key === "GET /api/events");
  assert.match(listCall.url, /from=2026-11-01&to=2027-01-31/u);
  app.evaluate('state.selectedDate = "2026-12-18"; renderApp();');
  assert.match(app.root.innerHTML, /과학 수행평가/u);
  assert.equal(app.evaluate("getVisibleEvents()[0].preparation"), "실험복");
});

test("서버 연동 모드: 새 일정을 저장하면 서버 형식으로 보내고 알림 시각과 공유 그룹을 이어서 저장한다", async () => {
  const created = rawEvent({ id: 5, title: "동아리 회의", category: "GROUP" });
  const app = await createLoggedInApp({
    "GET /api/teams": () => ({ body: [{ id: 2, name: "프로젝트팀", description: "", color: "blue", inviteCode: "PLN-AAAA1111", myRole: "OWNER" }] }),
    "GET /api/teams/2/members": () => ({ body: [{ userId: 2, name: "김데모", role: "OWNER" }] }),
    "POST /api/events": () => ({ status: 201, body: created }),
    "PUT /api/events/5/settings": () => ({ body: {} }),
    "PUT /api/events/5/shares": (body) => ({ body }),
    "GET /api/events": () => ({ body: [created] }),
  });
  app.evaluate(`state.groups = [{ id: 2, name: "프로젝트팀", eventIds: [], members: [], roster: [], myRole: "OWNER" }];
    openEventForm(null, "calendar");
    Object.assign(state.eventDraft, { title: "동아리 회의", category: "그룹", date: "2026-12-18", start: "09:00", end: "10:00", preparation: "노트북, 필기구", alarm: "1시간 전", sharedGroupId: "2" });`);
  app.submit("event");
  await app.flush();
  const post = app.calls.find(({ key }) => key === "POST /api/events").body;
  assert.deepEqual([post.category, post.startsAt, post.endsAt, post.checklist, post.timezone], ["GROUP", "2026-12-18T09:00:00+09:00", "2026-12-18T10:00:00+09:00", ["노트북", "필기구"], "Asia/Seoul"]);
  assert.equal(app.calls.find(({ key }) => key === "PUT /api/events/5/settings").body.reminderAt, "2026-12-17T23:00:00.000Z");
  assert.deepEqual(app.calls.find(({ key }) => key === "PUT /api/events/5/shares").body, { teamIds: [2] });
  assert.equal(app.evaluate("state.currentView"), "eventDetail");
});

test("서버 연동 모드: 수정 중 버전 충돌(409)이면 최신 일정을 다시 불러오고 안내한다", async () => {
  let version = 0;
  const app = await createLoggedInApp({
    "GET /api/events": () => ({ body: [rawEvent({ version })] }),
    "PUT /api/events/1": () => { version = 1; return { status: 409, body: { code: "EVENT_VERSION_CONFLICT", message: "conflict" } }; },
  });
  app.evaluate('state.selectedEventId = 1; openEventForm(state.events[0], "eventDetail"); state.eventDraft.title = "제목 변경";');
  app.submit("event");
  await app.flush();
  assert.match(app.root.innerHTML, /다른 곳에서 먼저 바뀐 일정이에요/u);
  assert.equal(app.evaluate("state.events[0].version"), 1);
  assert.equal(app.evaluate("state.currentView"), "eventDetail");
});

test("서버 연동 모드: 일정을 삭제하면 DELETE를 보내고 목록으로 돌아가며, 공유받은 일정은 수정·삭제 버튼이 없다", async () => {
  let events = [rawEvent(), rawEvent({ id: 9, title: "공유받은 일정", createdBy: 3, sharedToMe: true, sharedTeamIds: [2] })];
  const app = await createLoggedInApp({ "GET /api/events": () => ({ body: events }), "DELETE /api/events/1": () => { events = events.slice(1); return { status: 204 }; } });
  app.click("open-event", { eventId: "9" });
  assert.doesNotMatch(app.root.innerHTML, /data-action="edit-event"|data-action="open-delete-event"/u);
  app.click("open-event", { eventId: "1" });
  assert.match(app.root.innerHTML, /data-action="edit-event"/u);
  app.click("open-delete-event");
  app.click("confirm-delete-event");
  await app.flush();
  assert.equal(app.calls.some(({ key }) => key === "DELETE /api/events/1"), true);
  assert.equal(app.evaluate("state.events.length"), 1);
  assert.notEqual(app.evaluate("state.currentView"), "eventDetail");
});

test("서버 연동 모드: 다른 달로 넘기면 그 달 기준으로 일정을 다시 불러온다", async () => {
  const app = await createLoggedInApp();
  app.click("navigate", { view: "calendar" });
  app.click("change-month", { offset: "1" });
  await app.flush();
  const lists = app.calls.filter(({ key }) => key === "GET /api/events");
  assert.match(lists.at(-1).url, /from=2026-12-01&to=2027-02-28/u);
});

test("서버 연동 모드: 제목이 비어 있으면 저장 버튼 위에 이유를 보인다", async () => {
  const app = await createLoggedInApp();
  app.evaluate('openEventForm(null, "calendar"); renderApp();');
  assert.match(app.root.innerHTML, /제목을 입력하면 저장할 수 있어요/u);
  assert.doesNotMatch(app.root.innerHTML, /event-submit-hint" hidden/u);
});

test("서버 연동 모드: 시간표는 서버에서 불러오고 수업을 추가하면 월~금을 MON~FRI로 바꿔 전체를 저장한다", async () => {
  let saved = { classes: [{ id: 1, day: "MON", period: 1, title: "학급자치", teacher: "", room: "", color: "violet", fixedTime: null }], periodTimes: [{ period: 1, start: "08:20", end: "09:10", label: "1교시", isAfterSchool: false }], lunchTime: { start: "12:10", end: "13:00" }, routineTimes: { morning: null, cleaning: null, homeroom: null }, updatedAt: null };
  const app = await createLoggedInApp({
    "GET /api/timetable": () => ({ body: saved }),
    "PUT /api/timetable": (body) => {
      saved = { ...body, classes: body.classes.map((item, index) => ({ ...item, id: index + 1, color: "violet" })) };
      return { body: saved };
    },
  });
  assert.equal(app.evaluate("state.timetable.length"), 1);
  assert.equal(app.evaluate("state.timetable[0].day"), "월");
  app.evaluate('openClassEditor(null, 1); state.classDraft = { day: "화", period: "1", title: "과학", teacher: "", room: "", fixedTimeEnabled: false };');
  app.submit("class");
  await app.flush();
  const put = app.calls.find(({ key }) => key === "PUT /api/timetable").body;
  assert.deepEqual(put.classes.map(({ day, title }) => `${day}:${title}`), ["MON:학급자치", "TUE:과학"]);
  assert.equal("color" in put.classes[0], false);
  assert.equal(put.periodTimes[0].isAfterSchool, false);
  assert.equal(app.evaluate("state.timetable.length"), 2);
});

test("서버 연동 모드: 시간표 저장이 실패하면 안내를 보이고 서버의 값으로 되돌린다", async () => {
  const app = await createLoggedInApp({
    "GET /api/timetable": () => ({ body: { classes: [], periodTimes: [], lunchTime: null, routineTimes: {} } }),
    "PUT /api/timetable": () => ({ status: 400, body: { code: "TIMETABLE_DUPLICATE_CLASS", message: "dup" } }),
  });
  app.evaluate('openClassEditor(null, 1); state.classDraft = { day: "월", period: "1", title: "수학", teacher: "", room: "", fixedTimeEnabled: false };');
  app.submit("class");
  await app.flush();
  assert.match(app.root.innerHTML, /시간표를 저장하지 못했어요. 같은 요일·교시에 수업이 겹쳐요/u);
  assert.equal(app.evaluate("state.timetable.length"), 0);
});

const team = { id: 2, name: "프로젝트팀", description: "시연 준비", color: "blue", inviteCode: "PLN-76MVMK5Q", myRole: "OWNER" };
const members = [{ userId: 2, name: "김데모", role: "OWNER" }, { userId: 3, name: "이친구", role: "MEMBER" }];

test("서버 연동 모드: 그룹 목록은 서버의 초대 코드·구성원을 쓰고 공유받은 일정은 그룹 상세에 보인다", async () => {
  const app = await createLoggedInApp({
    "GET /api/teams": () => ({ body: [team] }),
    "GET /api/teams/2/members": () => ({ body: members }),
    "GET /api/events": () => ({ body: [rawEvent({ id: 8, title: "팀 프로젝트 발표 준비", category: "GROUP", sharedTeamIds: [2], createdBy: 3, sharedToMe: true })] }),
  });
  app.click("open-group", { groupId: "2" });
  assert.match(app.root.innerHTML, /PLN-76MVMK5Q/u);
  assert.match(app.root.innerHTML, /팀 프로젝트 발표 준비/u);
  assert.match(app.root.innerHTML, /구성원 2명/u);
  assert.match(app.root.innerHTML, /이친구/u);
});

test("서버 연동 모드: 그룹을 만들면 이름·설명을 보내고 초대 코드가 보이는 상세로 간다", async () => {
  let teams = [];
  const app = await createLoggedInApp({
    "GET /api/teams": () => ({ body: teams }),
    "GET /api/teams/2/members": () => ({ body: [members[0]] }),
    "POST /api/teams": (body) => { teams = [{ ...team, ...body }]; return { status: 201, body: teams[0] }; },
  });
  app.evaluate('state.currentView = "groupCreate"; state.groupDraft = { ...createGroupDraft(), name: "코딩 동아리", description: "함께 코딩해요" };');
  app.submit("group");
  await app.flush();
  assert.deepEqual(app.calls.find(({ key }) => key === "POST /api/teams").body, { name: "코딩 동아리", description: "함께 코딩해요", color: "violet" });
  assert.equal(app.evaluate("state.currentView"), "groupDetail");
  assert.match(app.root.innerHTML, /PLN-76MVMK5Q/u);
});

test("서버 연동 모드: 초대 코드 참여는 링크에서도 코드를 꺼내고, 이미 참여한 그룹이면 안내 문구를 보인다", async () => {
  const app = await createLoggedInApp({
    "POST /api/teams/join": (body) => (body.code === "PLN-DUP00000"
      ? { status: 409, body: { code: "ALREADY_TEAM_MEMBER", message: "dup" } }
      : { status: 201, body: team }),
    "GET /api/teams": () => ({ body: [team] }),
    "GET /api/teams/2/members": () => ({ body: members }),
  });
  app.evaluate('state.currentView = "groupJoin"; state.groupDraft = { ...createGroupDraft(), code: "PLN-DUP00000" };');
  app.submit("group");
  await app.flush();
  assert.match(app.root.innerHTML, /이미 참여한 그룹이에요/u);
  assert.equal(app.evaluate("state.currentView"), "groupJoin");
  app.evaluate('state.groupDraft.code = "https://planit.example/join?invite=PLN-76MVMK5Q";');
  app.submit("group");
  await app.flush();
  assert.deepEqual(app.calls.filter(({ key }) => key === "POST /api/teams/join").map(({ body }) => body.code), ["PLN-DUP00000", "PLN-76MVMK5Q"]);
  assert.equal(app.evaluate("state.currentView"), "groupDetail");
});

test("서버 연동 모드: 없는 코드와 너무 많은 시도는 각각 다른 안내를 입력창 아래에 보인다", async () => {
  const codes = ["TEAM_CODE_NOT_FOUND", "TOO_MANY_JOIN_ATTEMPTS"];
  const app = await createLoggedInApp({ "POST /api/teams/join": () => ({ status: 404, body: { code: codes.shift(), message: "x" } }) });
  app.evaluate('state.currentView = "groupJoin"; state.groupDraft = { ...createGroupDraft(), code: "PLN-WRONG" };');
  app.submit("group");
  await app.flush();
  assert.match(app.root.innerHTML, /초대 코드를 찾을 수 없어요/u);
  app.submit("group");
  await app.flush();
  assert.match(app.root.innerHTML, /너무 많이 틀렸어요/u);
});

test("서버 연동 모드: 그룹에서 나가면 내 사용자 id로 DELETE를 보내고 목록으로 돌아간다", async () => {
  let teams = [team];
  const app = await createLoggedInApp({
    "GET /api/teams": () => ({ body: teams }),
    "GET /api/teams/2/members": () => ({ body: members }),
    "DELETE /api/teams/2/members/2": () => { teams = []; return { status: 204 }; },
  });
  app.click("open-group", { groupId: "2" });
  app.click("leave-group");
  app.click("confirm-leave-group");
  await app.flush();
  assert.equal(app.calls.some(({ key }) => key === "DELETE /api/teams/2/members/2"), true);
  assert.equal(app.evaluate("state.currentView"), "groups");
  assert.match(app.root.innerHTML, /프로젝트팀 그룹에서 나왔어요/u);
});

test("서버 연동 모드: 알림은 서버 목록에서 일정 제목이 들어간 문구로 보이고 읽음 처리는 서버에 저장한다", async () => {
  let readAt = null;
  const app = await createLoggedInApp({
    "GET /api/events": () => ({ body: [rawEvent({ id: 9, title: "팀 스터디 모임" })] }),
    "GET /api/notifications": (_, url) => ({ body: url.includes("status=SENT") ? [{ id: 4, kind: "TEAM_EVENT_CREATED", eventId: 9, status: "SENT", sentAt: new Date().toISOString(), readAt }] : [] }),
    "POST /api/notifications/4/read": () => { readAt = new Date().toISOString(); return { body: {} }; },
  });
  app.click("navigate", { view: "notifications" });
  await app.flush();
  assert.match(app.root.innerHTML, /팀 스터디 모임 그룹 일정이 추가되었어요/u);
  assert.equal(app.evaluate("state.notifications[0].isRead"), false);
  app.click("read-notification", { notificationId: "4" });
  await app.flush();
  assert.equal(app.calls.some(({ key }) => key === "POST /api/notifications/4/read"), true);
  assert.equal(app.evaluate("state.notifications[0].isRead"), true);
});

test("서버 연동 모드: 읽음 처리 요청이 실패하면 안 읽음으로 되돌리고 안내한다", async () => {
  const app = await createLoggedInApp({
    "GET /api/notifications": () => ({ body: [{ id: 4, kind: "EVENT_REMINDER", eventId: 1, status: "SENT", sentAt: new Date().toISOString(), readAt: null }] }),
    "POST /api/notifications/4/read": () => ({ status: 500, body: { code: "INTERNAL", message: "x" } }),
  });
  app.click("read-notification", { notificationId: "4" });
  await app.flush();
  assert.equal(app.evaluate("state.notifications[0].isRead"), false);
  assert.match(app.root.innerHTML, /요청을 처리하지 못했어요/u);
});

const rawCandidate = (overrides = {}) => ({
  id: 11, position: 0, title: "수학 수행평가", startDate: "2026-12-22", startTime: "", endDate: "", endTime: "", timezone: "Asia/Seoul",
  location: "", materials: ["계산기"], description: "", recurring: false, recurrenceNote: "", uncertainFields: [], warnings: [], eventId: null, recurrence: null, ...overrides,
});

// 입력값: 분석 흐름 경로 응답 덮어쓰기, 시간 제한 옵션
// 출력값: 사진을 고르고 분석 시작 직전 상태인 앱
// 기능: 작은 가짜 이미지 한 장으로 분석 화면까지 준비한다. 실제 서버나 Gemini는 부르지 않는다.
async function createUploadApp(overrides = {}, { timeoutMs } = {}) {
  const app = await createLoggedInApp({ "POST /api/analyses": () => ({ status: 202, body: { id: 7, status: "pending", candidates: [] } }), ...overrides });
  app.window.PLANIT_ANALYSIS_POLL_MS = 1;
  if (timeoutMs !== undefined) app.window.PLANIT_ANALYSIS_TIMEOUT_MS = timeoutMs;
  app.window.testFile = new File([new Uint8Array([137, 80, 78, 71])], "공지.png", { type: "image/png" });
  app.evaluate('state.currentView = "upload"; processImageFile(window.testFile);');
  return app;
}

test("사진 분석: 올린 사진을 multipart로 보내고 진행 중 안내를 보이다가 후보가 나오면 결과 화면으로 간다", async () => {
  let polls = 0;
  const app = await createUploadApp({
    "GET /api/analyses/7": () => ({ body: ++polls < 3 ? { id: 7, status: "processing", candidates: [] } : { id: 7, status: "needs_review", warnings: ["표 일부가 흐려요"], candidates: [rawCandidate(), rawCandidate({ id: 12, title: "과학 발표", location: "", uncertainFields: ["location"] })] } }),
  });
  app.click("analyze-image");
  assert.match(app.root.innerHTML, /일정을 찾고 있어요/u);
  assert.match(app.root.innerHTML, /20~30초/u);
  await new Promise((resolve) => setTimeout(resolve, 60));
  const post = app.calls.find(({ key }) => key === "POST /api/analyses");
  assert.equal(post.body.get("image").name, "공지.png");
  assert.equal(post.body.get("timezone"), "Asia/Seoul");
  assert.equal(app.evaluate("state.currentView"), "extractionResults");
  assert.match(app.root.innerHTML, /일정 2개를 찾았어요/u);
  assert.match(app.root.innerHTML, /표 일부가 흐려요/u);
  assert.match(app.root.innerHTML, /확인이 필요해요: 장소/u);
  assert.match(app.root.innerHTML, /일정 2개 등록/u);
  assert.match(app.root.innerHTML, /data-action="register-candidates" disabled/u);
});

test("사진 분석: 모호한 항목을 수정해 저장하면 resolvedFields와 시간대를 보내고, 확정하면 일정을 다시 불러온다", async () => {
  const app = await createUploadApp({
    "GET /api/analyses/7": () => ({ body: { id: 7, status: "needs_review", candidates: [rawCandidate({ id: 12, uncertainFields: ["location"] })] } }),
    "PUT /api/analyses/7/candidates/12": (body) => ({ body: rawCandidate({ id: 12, ...body, uncertainFields: [] }) }),
    "POST /api/analyses/7/confirm": () => ({ body: { analysis: { id: 7, status: "confirmed" }, createdEventIds: [30] } }),
  });
  app.click("analyze-image");
  await app.flush();
  app.click("edit-candidate", { candidateId: "12" });
  app.evaluate('state.candidateDraft.location = "과학실";');
  app.submit("candidate");
  await app.flush();
  const put = app.calls.find(({ key }) => key === "PUT /api/analyses/7/candidates/12").body;
  assert.deepEqual([put.timezone, put.location, put.resolvedFields, put.startDate, put.materials], ["Asia/Seoul", "과학실", ["location"], "2026-12-22", ["계산기"]]);
  assert.doesNotMatch(app.root.innerHTML, /data-action="register-candidates" disabled/u);
  app.click("register-candidates");
  await app.flush();
  assert.deepEqual(app.calls.find(({ key }) => key === "POST /api/analyses/7/confirm").body, { candidateIds: [12] });
  assert.match(app.root.innerHTML, /일정 1개를 등록했어요/u);
});

test("사진 분석: 확정이 거절되면(CANDIDATE_VALIDATION_FAILED) 후보 카드 옆에 이유를 보인다", async () => {
  const app = await createUploadApp({
    "GET /api/analyses/7": () => ({ body: { id: 7, status: "needs_review", candidates: [rawCandidate({ id: 12 })] } }),
    "POST /api/analyses/7/confirm": () => ({ status: 400, body: { code: "CANDIDATE_VALIDATION_FAILED", message: "x", errors: [{ candidateId: 12, code: "INVALID_DATE", message: "bad" }] } }),
  });
  app.click("analyze-image");
  await app.flush();
  app.click("register-candidates");
  await app.flush();
  assert.match(app.root.innerHTML, /달력에 없는 날짜예요/u);
  assert.equal(app.evaluate("state.registrationComplete"), null);
});

test("사진 분석: 실패하면 실패 코드별 문구와 다시 시도 버튼을 보이고, 다시 시도는 retry API를 부른다", async () => {
  let failed = true;
  const app = await createUploadApp({
    "GET /api/analyses/7": () => ({ body: failed ? { id: 7, status: "failed", failureCode: "AI_TIMEOUT", candidates: [] } : { id: 7, status: "needs_review", candidates: [rawCandidate()] } }),
    "POST /api/analyses/7/retry": () => { failed = false; return { status: 202, body: { id: 7, status: "pending", candidates: [] } }; },
  });
  app.click("analyze-image");
  await app.flush();
  assert.match(app.root.innerHTML, /사진 분석이 너무 오래 걸렸어요/u);
  assert.match(app.root.innerHTML, /다시 시도/u);
  app.click("analyze-image");
  await app.flush();
  assert.equal(app.calls.some(({ key }) => key === "POST /api/analyses/7/retry"), true);
  assert.equal(app.evaluate("state.currentView"), "extractionResults");
});

test("사진 분석: 90초(테스트에서는 짧게) 넘게 끝나지 않으면 시간 초과 안내와 다시 시도 버튼을 보인다", async () => {
  const app = await createUploadApp({ "GET /api/analyses/7": () => ({ body: { id: 7, status: "processing", candidates: [] } }) }, { timeoutMs: 20 });
  app.click("analyze-image");
  await new Promise((resolve) => setTimeout(resolve, 80));
  assert.match(app.root.innerHTML, /시간이 오래 걸리고 있어요/u);
  assert.match(app.root.innerHTML, /다시 시도해 주세요/u);
  assert.match(app.root.innerHTML, /data-action="analyze-image"/u);
});

test("사진 분석: 후보가 하나도 없으면 경고와 함께 빈 결과 화면을 보인다", async () => {
  const app = await createUploadApp({ "GET /api/analyses/7": () => ({ body: { id: 7, status: "needs_review", warnings: ["사진에서 날짜를 찾지 못했어요"], candidates: [] } }) });
  app.click("analyze-image");
  await app.flush();
  assert.match(app.root.innerHTML, /찾은 일정이 없어요/u);
  assert.match(app.root.innerHTML, /사진에서 날짜를 찾지 못했어요/u);
  assert.equal(app.evaluate("state.currentView"), "upload");
});

test("사진 분석: 분석 취소를 누르면 더 이상 조회하지 않는다", async () => {
  const app = await createUploadApp({ "GET /api/analyses/7": () => ({ body: { id: 7, status: "processing", candidates: [] } }) });
  app.click("analyze-image");
  await new Promise((resolve) => setTimeout(resolve, 10));
  app.click("cancel-analysis");
  const before = app.calls.filter(({ key }) => key === "GET /api/analyses/7").length;
  await new Promise((resolve) => setTimeout(resolve, 30));
  assert.equal(app.calls.filter(({ key }) => key === "GET /api/analyses/7").length - before <= 1, true);
});

// 정답표: 월~금 시간표 사진에서 읽혀야 하는 33개 수업(요일, 교시, 과목명)
const answerTable = [
  ...[[1, "학급자치"], [2, "한국사"], [3, "일본어"], [4, "MC"], [5, "JAVA"], [6, "JAVA"]].map(([period, title]) => ["MON", period, title]),
  ...[[1, "일본어"], [2, "공통영어"], [3, "한국사"], [4, "공통국어(손)"], [5, "공통국어(이)"], [6, "체육"], [7, "기술가정"]].map(([period, title]) => ["TUE", period, title]),
  ...[[1, "JAVA"], [2, "JAVA"], [3, "일본어"], [4, "공통수학"], [5, "성공적인 직업생활"], [6, "동아리 멘토링"], [7, "동아리 멘토링"]].map(([period, title]) => ["WED", period, title]),
  ...[[1, "공통영어"], [2, "JAVA"], [3, "MC"], [4, "MC"], [5, "공통수학"], [6, "체육"], [7, "기술가정"]].map(([period, title]) => ["THU", period, title]),
  ...[[1, "공통국어(이)"], [2, "공통영어"], [3, "기술가정"], [4, "공통수학"], [5, "성공적인 직업생활"], [6, "한국사"]].map(([period, title]) => ["FRI", period, title]),
];
const dayKorean = { MON: "월", TUE: "화", WED: "수", THU: "목", FRI: "금" };

// 입력값: 서버 응답 덮어쓰기
// 출력값: 서버가 돌려주는 시간표 인식 응답
// 기능: 정답표 전체를 담은 기본 응답을 만든다.
function rawExtract(overrides = {}) {
  return {
    classes: answerTable.map(([day, period, title]) => ({ day, period, title, teacher: "", room: "", uncertain: false })),
    periodTimes: [{ period: 1, start: "08:20", end: "09:10" }, { period: 2, start: "09:20", end: "10:10" }],
    lunchTime: { start: "12:10", end: "13:00" },
    routineTimes: { morning: { label: "조회", start: "08:05", end: "08:20", note: "" }, cleaning: null, homeroom: null },
    warnings: [],
    ...overrides,
  };
}

// 입력값: 서버 경로 덮어쓰기
// 출력값: 시간표 사진 가져오기 화면에서 사진을 고른 앱
// 기능: 로그인 후 사진 선택까지 마친 상태를 만든다.
async function createTimetablePhotoApp(overrides = {}) {
  const app = await createLoggedInApp({ "PUT /api/timetable": (body) => ({ body: { ...body, classes: body.classes.map((item, index) => ({ id: index + 1, ...item })) } }), ...overrides });
  app.window.testFile = new File([new Uint8Array([137, 80, 78, 71])], "시간표.png", { type: "image/png" });
  app.click("open-timetable-import");
  app.evaluate("selectTimetablePhoto(window.testFile);");
  return app;
}

test("시간표 사진: 서버 인식을 부르고 정답표 33개가 그대로 후보로 나오며 인터넷 모델 안내가 없다", async () => {
  const app = await createTimetablePhotoApp({ "POST /api/timetable/extract": () => ({ body: rawExtract() }) });
  assert.equal(answerTable.length, 33);
  app.click("analyze-timetable-photo");
  assert.match(app.root.innerHTML, /시간표를 읽는 중이에요/u);
  assert.doesNotMatch(app.root.innerHTML, /모델|인터넷/u);
  await app.flush();
  const post = app.calls.find(({ key }) => key === "POST /api/timetable/extract");
  assert.equal(post.body.get("image").name, "시간표.png");
  assert.equal(post.headers.Authorization, "Bearer a1");
  assert.deepEqual(JSON.parse(app.evaluate("JSON.stringify(state.timetableImport.candidates.map(({ day, period, title }) => [day, period, title]))")), answerTable.map(([day, period, title]) => [dayKorean[day], period, title]));
  assert.equal(app.evaluate("state.timetableImport.stage"), "review");
  assert.match(app.root.innerHTML, /수업을 확인해 주세요/u);
  assert.doesNotMatch(app.root.innerHTML, /확인 필요/u);
});

test("시간표 사진: 병합 셀 경고와 uncertain 칸에 확인 필요 표시를 하고, uncertain은 처음엔 저장 선택이 꺼진다", async () => {
  const classes = rawExtract().classes;
  classes[1] = { ...classes[1], uncertain: true };
  const app = await createTimetablePhotoApp({ "POST /api/timetable/extract": () => ({ body: rawExtract({ classes, warnings: ["수요일 6~7교시는 병합된 칸이라 같은 과목으로 읽었어요"] }) }) });
  app.click("analyze-timetable-photo");
  await app.flush();
  assert.match(app.root.innerHTML, /병합된 칸이라 같은 과목으로 읽었어요/u);
  assert.equal((app.root.innerHTML.match(/timetable-review-badge/gu) || []).length >= 2, true);
  assert.deepEqual(JSON.parse(app.evaluate("JSON.stringify(state.timetableImport.candidates.slice(0, 3).map(({ needsReview, included }) => [needsReview, included]))")), [[false, true], [true, false], [false, true]]);
  assert.match(app.root.innerHTML, /32개 수업 저장하기/u);
});

test("시간표 사진: 결과가 비어 있으면 경고와 함께 빈 확인 화면을 보인다", async () => {
  const app = await createTimetablePhotoApp({ "POST /api/timetable/extract": () => ({ body: rawExtract({ classes: [], periodTimes: [], lunchTime: null, routineTimes: {}, warnings: ["표를 찾지 못했어요"] }) }) });
  app.click("analyze-timetable-photo");
  await app.flush();
  assert.equal(app.evaluate("state.timetableImport.stage"), "review");
  assert.equal(app.evaluate("state.timetableImport.candidates.length"), 0);
  assert.match(app.root.innerHTML, /읽은 수업이 없어요/u);
  assert.match(app.root.innerHTML, /표를 찾지 못했어요/u);
});

test("시간표 사진: 저장하면 기존 시간표 저장 흐름(PUT)으로 보내고 응답의 교시·점심·조회 시간만 바꾼다(null은 기존 유지)", async () => {
  const app = await createTimetablePhotoApp({ "POST /api/timetable/extract": () => ({ body: rawExtract({ periodTimes: [{ period: 1, start: "08:30", end: "09:15" }] }) }) });
  const before = app.evaluate("JSON.stringify([state.routineTimes.cleaning, state.routineTimes.homeroom, state.periodTimes[1]])");
  app.click("analyze-timetable-photo");
  await app.flush();
  app.submit("timetable-import");
  await app.flush();
  const put = app.calls.filter(({ key }) => key === "PUT /api/timetable").pop().body;
  assert.equal(put.classes.length, 33);
  assert.deepEqual(put.classes[0], { day: "MON", period: 1, title: "학급자치", teacher: "", room: "", fixedTime: null });
  assert.deepEqual(put.periodTimes.find(({ period }) => period === 1), { period: 1, start: "08:30", end: "09:15", label: "", isAfterSchool: false });
  assert.equal(put.periodTimes.some(({ period }) => period === 8), true);
  assert.equal(put.periodTimes.find(({ period }) => period === 2).start, "09:20");
  assert.equal(app.evaluate("JSON.stringify([state.routineTimes.cleaning, state.routineTimes.homeroom, state.periodTimes[1]])"), before);
  assert.equal(app.evaluate("state.routineTimes.morning.start"), "08:05");
  assert.equal(app.evaluate("state.currentView"), "timetable");
});

test("시간표 사진: 오류 코드마다 한국어 문구와 다시 시도·직접 입력 버튼을 보인다", async () => {
  const cases = [
    [400, "INVALID_IMAGE", /사진을 읽을 수 없어요/u],
    [504, "AI_TIMEOUT", /너무 오래 걸렸어요/u],
    [502, "AI_PROVIDER_ERROR", /분석 서비스에 문제가 생겼어요/u],
    [502, "AI_INVALID_RESPONSE", /분석 결과를 읽지 못했어요/u],
  ];
  for (const [status, code, pattern] of cases) {
    const app = await createTimetablePhotoApp({ "POST /api/timetable/extract": () => ({ status, body: { code, message: "x" } }) });
    app.click("analyze-timetable-photo");
    await app.flush();
    assert.match(app.root.innerHTML, pattern, code);
    assert.match(app.root.innerHTML, /data-action="analyze-timetable-photo"[^>]*>다시 시도/u, code);
    assert.match(app.root.innerHTML, /data-action="manual-timetable-entry"[^>]*>직접 입력/u, code);
    assert.equal(app.evaluate("state.timetableImport.stage"), "preview", code);
  }
});

test("시간표 사진: 오류 뒤 다시 시도하면 서버를 다시 부르고, 직접 입력을 누르면 빈 입력 화면으로 간다", async () => {
  let fail = true;
  const app = await createTimetablePhotoApp({ "POST /api/timetable/extract": () => (fail ? { status: 502, body: { code: "AI_PROVIDER_ERROR", message: "x" } } : { body: rawExtract() }) });
  app.click("analyze-timetable-photo");
  await app.flush();
  app.click("manual-timetable-entry");
  assert.equal(app.evaluate("state.timetableImport.stage"), "review");
  assert.match(app.root.innerHTML, /과목 더 입력하기/u);
  assert.doesNotMatch(app.root.innerHTML, /분석 서비스에 문제가 생겼어요/u);
  fail = false;
  app.click("analyze-timetable-photo");
  await app.flush();
  assert.equal(app.calls.filter(({ key }) => key === "POST /api/timetable/extract").length, 2);
  assert.equal(app.evaluate("state.timetableImport.candidates.length"), 33);
});

test("시간표 사진: 90초 동안은 읽는 중 안내를 유지하고, 넘기면 시간 초과 안내와 다시 시도 버튼을 보인다", async () => {
  const app = await createTimetablePhotoApp({ "POST /api/timetable/extract": () => new Promise(() => {}) });
  const timers = [];
  app.window.setTimeout = (handler, milliseconds) => { timers.push({ handler, milliseconds }); return timers.length; };
  app.click("analyze-timetable-photo");
  await app.flush();
  assert.equal(timers.some(({ milliseconds }) => milliseconds === 90000), true);
  assert.match(app.root.innerHTML, /시간표를 읽는 중이에요/u);
  timers.find(({ milliseconds }) => milliseconds === 90000).handler();
  await app.flush();
  assert.match(app.root.innerHTML, /시간이 오래 걸리고 있어요/u);
  assert.match(app.root.innerHTML, /data-action="analyze-timetable-photo"[^>]*>다시 시도/u);
  assert.match(app.root.innerHTML, /직접 입력/u);
  assert.equal(app.evaluate("state.timetableImport.stage"), "preview");
});

test("시간표 사진: 분석 취소 뒤 도착한 응답은 버리고, OCR(jsdelivr)을 불러오지 않는다", async () => {
  let release;
  const app = await createTimetablePhotoApp({ "POST /api/timetable/extract": () => new Promise((resolve) => { release = () => resolve({ body: rawExtract() }); }) });
  app.click("analyze-timetable-photo");
  await app.flush();
  app.click("cancel-timetable-reading");
  release();
  await app.flush();
  assert.equal(app.evaluate("state.timetableImport.stage"), "preview");
  assert.equal(app.evaluate("state.timetableImport.candidates.length"), 0);
  assert.equal(app.calls.some(({ url }) => /jsdelivr|tesseract/iu.test(url)), false);
});

// 입력값: 서버 경로 덮어쓰기, 시작 해시
// 출력값: 해당 해시로 열려 있는 상태에서 로그인까지 마친 앱
// 기능: 새로고침 뒤 로그인 복원 상황을 흉내 낸다.
async function createRestoredApp(overrides = {}, hash = "") {
  return createLoggedInApp(overrides, { hash });
}

test("새로고침 복원: 화면을 옮기면 주소 해시가 따라 바뀐다(처음 한 번은 기록을 덮어쓰고 이후는 쌓는다)", async () => {
  const app = await createRestoredApp();
  assert.equal(app.location.hash, "#home");
  assert.equal(app.historyLog[0][0], "replace");
  app.click("navigate", { view: "calendar" });
  assert.equal(app.location.hash, "#calendar");
  app.click("navigate", { view: "my" });
  assert.equal(app.location.hash, "#my");
  assert.equal(app.historyLog.at(-1)[0], "push");
});

test("새로고침 복원: 해시가 있는 채로 로그인하면 그 화면으로 가고, 잘못된 해시는 홈으로 간다", async () => {
  for (const [hash, view] of [["#calendar", "calendar"], ["#timetable", "timetable"], ["#my", "my"], ["#notifications", "notifications"], ["#nonsense", "home"], ["#event/abc", "home"], ["", "home"]]) {
    const app = await createRestoredApp({}, hash);
    assert.equal(app.evaluate("state.currentView"), view, hash);
  }
});

test("새로고침 복원: 로그인 전에는 해시를 지우지 않고, 로그아웃하면 해시를 지운다", async () => {
  const app = createServerApp({ ...loginRoutes, "POST /api/auth/logout": () => ({ status: 204 }) }, { hash: "#calendar" });
  assert.equal(app.location.hash, "#calendar");
  app.evaluate('state.login.username = "demo"; state.login.password = "x"; renderApp();');
  assert.equal(app.location.hash, "#calendar");
  app.submit("login");
  await app.flush();
  assert.equal(app.evaluate("state.currentView"), "calendar");
  assert.equal(app.location.hash, "#calendar");
  app.click("logout");
  await app.flush();
  assert.equal(app.evaluate("state.currentView"), "login");
  assert.equal(app.location.hash, "");
});

test("새로고침 복원: 일정 상세는 해시에 일정 id를 넣고, 새로고침하면 서버에서 다시 불러와 그 상세를 연다", async () => {
  const event = rawEvent({ id: 5, title: "동아리 회의" });
  const routes = { "GET /api/events": () => ({ body: [event] }), "GET /api/events/5": () => ({ body: event }) };
  const app = await createRestoredApp(routes);
  app.click("open-event", { eventId: "5" });
  assert.equal(app.location.hash, "#event/5");
  const reloaded = await createRestoredApp({ ...routes, "GET /api/events": () => ({ body: [event] }) }, "#event/5");
  assert.equal(reloaded.evaluate("state.currentView"), "eventDetail");
  assert.equal(reloaded.evaluate("state.selectedEventId"), 5);
  assert.match(reloaded.root.innerHTML, /동아리 회의/u);
});

test("새로고침 복원: 조회 기간 밖 일정도 단건 조회로 찾아 열고, 없는 일정은 홈으로 간다", async () => {
  const far = rawEvent({ id: 9, title: "먼 일정", startsAt: "2027-06-10T00:00:00Z", endsAt: "2027-06-10T01:00:00Z" });
  const app = await createRestoredApp({
    "GET /api/events": (_body, url) => ({ body: url.includes("from=2027-05") ? [far] : [] }),
    "GET /api/events/9": () => ({ body: far }),
  }, "#event/9");
  assert.equal(app.evaluate("state.currentView"), "eventDetail");
  assert.match(app.root.innerHTML, /먼 일정/u);
  const missing = await createRestoredApp({ "GET /api/events/77": () => ({ status: 404, body: { code: "EVENT_NOT_FOUND", message: "x" } }) }, "#event/77");
  assert.equal(missing.evaluate("state.currentView"), "home");
  assert.equal(missing.location.hash, "#home");
});

test("새로고침 복원: 그룹 상세도 복원하고, 없는 그룹은 그룹 목록으로 간다", async () => {
  const routes = {
    "GET /api/teams": () => ({ body: [{ id: 2, name: "프로젝트팀", description: "", color: "blue", inviteCode: "PLN-AAAA1111", myRole: "OWNER" }] }),
    "GET /api/teams/2/members": () => ({ body: [{ userId: 2, name: "김데모", role: "OWNER" }] }),
  };
  const app = await createRestoredApp(routes, "#group/2");
  assert.equal(app.evaluate("state.currentView"), "groupDetail");
  assert.match(app.root.innerHTML, /프로젝트팀/u);
  const missing = await createRestoredApp(routes, "#group/99");
  assert.equal(missing.evaluate("state.currentView"), "groups");
});

test("새로고침 복원: 작성 중인 폼·사진 분석·촬영 화면은 복원하지 않고 해시가 부모 화면을 가리킨다", async () => {
  const app = await createRestoredApp();
  for (const [view, hash] of [["eventForm", "#calendar"], ["upload", "#home"], ["camera", "#home"], ["cameraReview", "#home"], ["extractionResults", "#home"], ["profileEdit", "#my"], ["groupCreate", "#groups"], ["groupJoin", "#groups"], ["timetableSettings", "#timetable"], ["timetableImport", "#timetable"]]) {
    app.evaluate(`state.currentView = "${view}"; state.timetableImport = state.timetableImport ?? { returnView: "timetable", stage: "choose", candidates: [], previewUrl: "" }; renderApp();`);
    assert.equal(app.location.hash, hash, view);
  }
  for (const hash of ["#eventForm", "#upload", "#camera", "#timetableImport", "#profileEdit", "#groupCreate"]) {
    const restored = await createRestoredApp({}, hash);
    assert.equal(restored.evaluate("state.currentView"), "home", hash);
  }
});

test("새로고침 복원: 뒤로 가기로 해시가 바뀌면 그 화면으로 돌아간다", async () => {
  const app = await createRestoredApp();
  app.click("navigate", { view: "calendar" });
  app.click("navigate", { view: "my" });
  app.changeHash("#calendar");
  await app.flush();
  assert.equal(app.evaluate("state.currentView"), "calendar");
  assert.equal(app.location.hash, "#calendar");
  assert.equal(app.historyLog.filter(([kind]) => kind === "push").length, 2);
});

test("서버 깨우기: 앱이 시작되면 로그인 화면이 뜨기 전에 /health를 한 번 부르고, 실패해도 화면은 정상이다", async () => {
  const app = createServerApp({ "GET /health": () => ({ status: 503, body: { code: "SLEEPING" } }) });
  await app.flush();
  assert.equal(app.calls.filter(({ key }) => key === "GET /health").length, 1);
  assert.match(app.root.innerHTML, /로그인/u);
  assert.match(app.root.innerHTML, /처음이라면 회원가입으로 시작해 보세요/u);
  assert.doesNotMatch(app.root.innerHTML, /서버에 연결할 수 없어요/u);
});

test("서버 깨우기: 서버가 아직 응답한 적 없을 때 로그인이 4초 넘게 걸리면 안내를 보이고 응답이 오면 지운다", async () => {
  let release;
  const app = createServerApp({ ...loginRoutes, "GET /health": () => ({ status: 503, body: null }), "POST /api/auth/login": () => new Promise((resolve) => { release = () => resolve({ body: { accessToken: "a1", refreshToken: "r1" } }); }) });
  const timers = [];
  app.window.setTimeout = (handler, milliseconds) => { timers.push({ handler, milliseconds }); return timers.length; };
  app.evaluate('state.login.username = "demo"; state.login.password = "x";');
  app.submit("login");
  await app.flush();
  assert.doesNotMatch(app.root.innerHTML, /서버를 깨우는 중이에요/u);
  timers.find(({ milliseconds }) => milliseconds === 4000).handler();
  assert.match(app.root.innerHTML, /서버를 깨우는 중이에요. 최대 1분 정도 걸릴 수 있어요/u);
  release();
  await app.flush();
  assert.doesNotMatch(app.root.innerHTML, /서버를 깨우는 중이에요/u);
  assert.equal(app.evaluate("state.serverWaking"), false);
});

test("하루 한도: 시간표 읽기에서 429(AI_DAILY_LIMIT_REACHED)가 오면 안내와 직접 입력만 보인다", async () => {
  const app = await createTimetablePhotoApp({ "POST /api/timetable/extract": () => ({ status: 429, body: { code: "AI_DAILY_LIMIT_REACHED", message: "x" } }) });
  app.click("analyze-timetable-photo");
  await app.flush();
  assert.match(app.root.innerHTML, /오늘 사진 분석 가능 횟수를 모두 썼어요. 내일 다시 시도해 주세요/u);
  assert.match(app.root.innerHTML, /직접 입력하는 방법은 계속 쓸 수 있어요/u);
  assert.match(app.root.innerHTML, /data-action="manual-timetable-entry"/u);
  assert.doesNotMatch(app.root.innerHTML, /data-action="analyze-timetable-photo"[^>]*>다시 시도/u);
});

test("하루 한도: 공지 사진 분석에서 429가 오면 안내와 직접 입력 버튼을 보이고 다시 시도는 없다", async () => {
  const app = await createUploadApp({ "POST /api/analyses": () => ({ status: 429, body: { code: "AI_DAILY_LIMIT_REACHED", message: "x" } }) });
  app.click("analyze-image");
  await app.flush();
  assert.match(app.root.innerHTML, /오늘 사진 분석 가능 횟수를 모두 썼어요/u);
  assert.match(app.root.innerHTML, /data-action="new-event"[^>]*>직접 입력/u);
  assert.doesNotMatch(app.root.innerHTML, /data-action="analyze-image"/u);
});

test("서버 깨우기: /health가 4초 넘게 느리면(로그인 화면에서도) 안내를 보이고, 응답이 오면 지운다", async () => {
  let release;
  const timers = [];
  const app = createServerApp({ "GET /health": () => new Promise((resolve) => { release = () => resolve({ body: null }); }) }, { setTimeout: (handler, milliseconds) => { timers.push({ handler, milliseconds }); return timers.length; } });
  await app.flush();
  timers.find(({ milliseconds }) => milliseconds === 4000).handler();
  assert.match(app.root.innerHTML, /서버를 깨우는 중이에요/u);
  release();
  await app.flush();
  assert.doesNotMatch(app.root.innerHTML, /서버를 깨우는 중이에요/u);
});

test("서버 깨우기: /health가 이미 성공했으면 이후 요청이 4초를 넘겨도 안내를 띄우지 않는다", async () => {
  let release;
  const timers = [];
  const app = createServerApp({ ...loginRoutes, "GET /health": () => ({ body: null }), "POST /api/auth/login": () => new Promise((resolve) => { release = () => resolve({ body: { accessToken: "a1", refreshToken: "r1" } }); }) }, { setTimeout: (handler, milliseconds) => { timers.push({ handler, milliseconds }); return timers.length; } });
  await app.flush();
  timers.length = 0;
  app.evaluate('state.login.username = "demo"; state.login.password = "x";');
  app.submit("login");
  await app.flush();
  assert.equal(timers.some(({ milliseconds }) => milliseconds === 4000), false);
  assert.doesNotMatch(app.root.innerHTML, /서버를 깨우는 중이에요/u);
  release();
  await app.flush();
});

test("서버 깨우기: 서버가 아직 응답한 적 없어도 AI 분석(시간표 읽기·공지 사진)은 4초를 넘겨도 안내를 띄우지 않고 진행 화면만 보인다", async () => {
  const app = await createTimetablePhotoApp({ "GET /health": () => ({ status: 503, body: null }), "POST /api/timetable/extract": () => new Promise(() => {}) });
  const timers = [];
  app.window.setTimeout = (handler, milliseconds) => { timers.push({ handler, milliseconds }); return timers.length; };
  app.click("analyze-timetable-photo");
  await app.flush();
  assert.equal(timers.some(({ milliseconds }) => milliseconds === 4000), false);
  assert.match(app.root.innerHTML, /시간표를 읽는 중이에요/u);
  assert.doesNotMatch(app.root.innerHTML, /서버를 깨우는 중이에요/u);

  const upload = await createUploadApp({ "GET /health": () => ({ status: 503, body: null }), "POST /api/analyses": () => new Promise(() => {}) });
  const uploadTimers = [];
  upload.window.setTimeout = (handler, milliseconds) => { uploadTimers.push({ handler, milliseconds }); return uploadTimers.length; };
  upload.click("analyze-image");
  await upload.flush();
  assert.equal(uploadTimers.some(({ milliseconds }) => milliseconds === 4000), false);
  assert.match(upload.root.innerHTML, /일정을 찾고 있어요/u);
  assert.doesNotMatch(upload.root.innerHTML, /서버를 깨우는 중이에요/u);
});

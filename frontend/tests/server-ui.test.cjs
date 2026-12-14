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
function createServerApp(routes = {}, { refreshToken = "" } = {}) {
  const root = { innerHTML: "", addEventListener() {} };
  const calls = [];
  const storage = new Map(refreshToken ? [["planit.refreshToken", refreshToken]] : []);
  const window = {
    PLANIT_API_BASE: "http://fake",
    sessionStorage: { getItem: () => null, setItem() { throw new Error("서버 연동 모드는 sessionStorage에 저장하지 않아야 해요"); } },
    localStorage: { getItem: (key) => storage.get(key) ?? null, setItem: (key, value) => storage.set(key, value), removeItem: (key) => storage.delete(key) },
    setTimeout: () => 0,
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
  const context = vm.createContext({
    Date, URL: class TestUrl extends URL { static createObjectURL() { return "blob:test"; } static revokeObjectURL() {} }, document: { querySelector: () => root }, window, console,
  });
  vm.runInContext(apiSource, context);
  vm.runInContext(appSource, context);
  return {
    root, calls, storage, window,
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
async function createLoggedInApp(overrides = {}) {
  const app = createServerApp({ ...loginRoutes, ...overrides });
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

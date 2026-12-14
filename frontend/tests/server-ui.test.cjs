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
    Date, URL: { createObjectURL: () => "blob:test", revokeObjectURL() {} }, document: { querySelector: () => root }, window, console,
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

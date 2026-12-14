const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const source = fs.readFileSync(path.join(__dirname, "../js/app.js"), "utf8");

// 입력값: 테스트에서 기기의 오늘 날짜로 사용할 연도, 월, 일과 시각
// 출력값: 표시된 HTML, 클릭 및 입력을 재현할 도구, 분석 타이머 목록
// 기능: 고정된 기기 날짜와 독립된 임시 저장소에서 화면 상태를 검사한다.
function createApp(today = [2026, 9, 23, 12]) {
  class TestDate extends Date {
    constructor(...args) {
      super(...(args.length ? args : today));
    }
  }
  const root = { innerHTML: "", addEventListener() {} };
  const temporaryData = new Map();
  const timers = [];
  const context = vm.createContext({
    Date: TestDate,
    URL: { createObjectURL: () => "blob:planit-test", revokeObjectURL() {} },
    document: { querySelector: () => root },
    window: {
      sessionStorage: { getItem: (key) => temporaryData.get(key), setItem: (key, value) => temporaryData.set(key, value) },
      setTimeout: (handler) => timers.push(handler),
    },
    console,
  });
  vm.runInContext(source, context);

  return {
    root,
    temporaryData,
    timers,
    evaluate: (code) => vm.runInContext(code, context),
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

test("로그인에는 아이디와 비밀번호를 사용하고 아이디를 내 프로필에 표시한다", () => {
  const { root, evaluate, submit, click, temporaryData } = createApp();
  const fields = [...root.innerHTML.matchAll(/<input\b[^>]*\bname="([^"]+)"/gu)].map((match) => match[1]);
  assert.deepEqual(fields, ["username", "password"]);
  assert.doesNotMatch(root.innerHTML, /Google 로그인|카카오 로그인/u);
  evaluate('state.login.username = " "; state.login.password = "sample123";');
  submit("login");
  assert.equal(evaluate("state.currentView"), "login");

  evaluate('state.login.username = "planit_study"');
  submit("login");
  assert.equal(evaluate("state.currentView"), "home");
  assert.equal(evaluate("state.login.password"), "");
  click("navigate", { view: "my" });
  assert.match(root.innerHTML, /planit_study/u);
  assert.doesNotMatch(temporaryData.get("planitTemporaryData"), /sample123/u);
});

test("회원가입에서 세 항목을 확인하고 약관 동의 후 아이디와 이메일을 사용한다", () => {
  const { root, evaluate, submit, click } = createApp();
  click("open-signup");
  const fields = [...root.innerHTML.matchAll(/<input\b[^>]*\bname="([^"]+)"/gu)].map((match) => match[1]);
  assert.deepEqual(fields, ["username", "email", "password"]);
  assert.doesNotMatch(root.innerHTML, /학교|학년|비밀번호 확인/u);
  assert.doesNotMatch(root.innerHTML, /고등학생 기준/u);
  const metRules = () => [...root.innerHTML.matchAll(/<li data-rule="(\w+)" class="is-met"/gu)].map((match) => match[1]);
  assert.deepEqual(metRules(), []);
  evaluate('state.signup.password = "abc"; renderApp();');
  assert.deepEqual(metRules(), ["letter"]);
  evaluate('state.signup.password = "abc12345"; renderApp();');
  assert.deepEqual(metRules(), ["letter", "number", "length"]);
  evaluate('state.signup.password = "";');
  evaluate('state.signup = { username: "reader", email: "invalid-address", password: "sample123" }');
  submit("signup");
  assert.equal(evaluate("state.currentView"), "signup");

  evaluate('state.signup.email = "reader@example.com"');
  submit("signup");
  assert.equal(evaluate("state.currentView"), "terms");
  const allTermsCheckbox = () => root.innerHTML.match(/class="all-terms"[^>]*aria-checked="(\w+)"[^>]*>(<span class="term-checkbox[^"]*">)/u);
  assert.equal(allTermsCheckbox()[1], "false");
  click("toggle-term", { term: "service" });
  click("toggle-term", { term: "privacy" });
  assert.equal(allTermsCheckbox()[1], "false");
  assert.equal(allTermsCheckbox()[2], '<span class="term-checkbox">');
  click("toggle-term", { term: "notification" });
  assert.equal(allTermsCheckbox()[1], "true");
  assert.equal(allTermsCheckbox()[2], '<span class="term-checkbox is-checked">');
  click("toggle-term", { term: "notification" });
  click("complete-signup");
  assert.equal(evaluate("state.currentView"), "home");
  assert.equal(evaluate("state.signup.password"), "");
  click("navigate", { view: "my" });
  assert.match(root.innerHTML, /reader@example.com/u);
});

test("비밀번호 찾기의 요청 미리보기를 확인하고 입력 화면으로 복귀할 수 있다", () => {
  const { root, evaluate, submit, click } = createApp();
  evaluate('state.login.username = "reader"; state.login.password = "sample123";');
  click("open-password-reset");
  assert.match(root.innerHTML, /비밀번호 찾기/u);
  assert.equal(evaluate("state.login.password"), "");
  assert.equal(evaluate("state.passwordReset.username"), "reader");
  evaluate('state.passwordReset.email = "invalid-address"');
  submit("passwordReset");
  assert.equal(evaluate("state.passwordReset.confirmed"), false);

  evaluate('state.passwordReset.email = "reader@example.com"');
  submit("passwordReset");
  assert.match(root.innerHTML, /재설정 요청 미리보기/u);
  assert.match(root.innerHTML, /reader@example.com/u);
  assert.doesNotMatch(root.innerHTML, /메일을 보냈어요/u);
  click("edit-password-reset");
  assert.match(root.innerHTML, /value="reader@example.com"/u);
  click("back-login");
  assert.equal(evaluate("state.currentView"), "login");
  assert.equal(evaluate("state.passwordReset.email"), "");
});

test("홈은 기기 날짜의 마감과 시간순 일정을 보여 주며 고른 날짜로 일정 추가를 연다", () => {
  const { root, evaluate, click } = createApp();
  evaluate('state.events.push({ id: 401, title: "영어 과제 제출", category: "과제", date: deviceTodayKey, start: "21:00", end: "23:59" });');
  evaluate('state.events.push({ id: 402, title: "팀 주간 회의", category: "그룹", date: deviceTodayKey, start: "14:00", location: "회의실 A" });');

  click("navigate", { view: "home" });
  assert.match(root.innerHTML, /<h1>10월 23일 금요일<\/h1>/u);
  assert.match(root.innerHTML, /안녕하세요, 서희님!/u);
  assert.match(root.innerHTML, /오늘 일정/u);
  assert.match(root.innerHTML, /영어 과제 제출/u);
  assert.match(root.innerHTML, /23:59까지/u);
  assert.match(root.innerHTML, /schedule-card is-class/u);
  assert.equal((root.innerHTML.match(/class="nav-item /gu) || []).length, 4);
  assert.match(root.innerHTML, /팀 주간 회의/u);
  assert.match(root.innerHTML, /14:00/u);
  assert.match(root.innerHTML, /8개의 일정이 있습니다!/u);
  assert.equal(root.innerHTML.match(/영어 과제 제출/gu).length, 1);

  click("set-filter", { filter: "class" });
  assert.doesNotMatch(root.innerHTML, /영어 과제 제출/u);
  assert.doesNotMatch(root.innerHTML, /팀 주간 회의/u);
  assert.match(root.innerHTML, /schedule-card is-class/u);
  click("select-date", { date: "2026-10-24" });
  assert.match(root.innerHTML, /10월 24일 토요일/u);
  assert.match(root.innerHTML, /이날은 일정이 없어요/u);
  click("toggle-add-menu");
  assert.match(root.innerHTML, /home-menu-shade/u);
  click("new-event");
  assert.equal(evaluate("state.currentView"), "eventForm");
  assert.equal(evaluate("state.eventDraft.date"), "2026-10-24");
});

test("캘린더 검색은 장소를 찾고 캘린더로 돌아간다", () => {
  const { root, evaluate, click } = createApp();
  const searchResults = { innerHTML: "" };
  root.querySelector = (selector) => selector === "[data-search-results]" ? searchResults : null;
  click("navigate", { view: "calendar" });
  click("toggle-search");
  assert.match(root.innerHTML, /일정 검색/u);
  evaluate(`handleInput({ target: { closest: (selector) => selector === "input, select, textarea"
    ? { name: "schedule-search", value: "컴퓨터실" } : null } });`);
  assert.match(searchResults.innerHTML, /JAVA 수행평가/u);
  assert.doesNotMatch(searchResults.innerHTML, /동아리 멘토링/u);
  click("navigate", { view: evaluate("state.searchReturnView") });
  assert.equal(evaluate("state.currentView"), "calendar");
});

test("캘린더는 일정 표시를 전환하고 선택 날짜에 새 일정을 저장한다", () => {
  const { root, evaluate, click, temporaryData } = createApp();
  evaluate(`state.events.push(
    { id: 401, title: "영어 과제 제출", category: "과제", date: deviceTodayKey, allDay: true },
    { id: 402, title: "모임", category: "그룹", date: deviceTodayKey, start: "14:00" },
    { id: 403, title: "개인 일정", category: "개인", date: deviceTodayKey, start: "17:00" }
  )`);

  click("navigate", { view: "calendar" });
  assert.match(root.innerHTML, /calendar-day-markers[\s\S]*?is-deadline[\s\S]*?is-group[\s\S]*?is-personal/u);
  click("set-calendar-filter", { filter: "group" });
  assert.match(root.innerHTML, /일정 1/u);
  assert.doesNotMatch(root.innerHTML, /영어 과제 제출/u);

  click("change-month", { offset: "1" });
  assert.match(root.innerHTML, /2026년 11월/u);
  click("change-month", { offset: "-1" });
  click("select-calendar-date", { date: "2026-10-27" });
  click("new-event");
  assert.equal(evaluate("state.eventDraft.date"), "2026-10-27");
  evaluate(`
    state.eventDraft.title = "테스트 일정";
    handleSubmit({ preventDefault() {}, target: { closest: () => ({ dataset: { form: "event" } }) } });
  `);
  click("navigate", { view: "calendar" });
  assert.match(root.innerHTML, /테스트 일정/u);
  assert.match(temporaryData.get("planitTemporaryData"), /테스트 일정/u);
});

test("사진 선택 오류와 분석 취소 후 홈으로 돌아갈 수 있다", () => {
  const { root, evaluate, click, timers } = createApp();
  click("navigate", { view: "home" });
  click("toggle-add-menu");
  click("open-notice-upload");
  assert.match(root.innerHTML, /data-action="analyze-image" disabled/u);
  assert.doesNotMatch(root.innerHTML, /class="bottom-nav"/u);
  evaluate('processImageFile({ type: "image/gif", name: "bad.gif", size: 100 })');
  assert.match(root.innerHTML, /JPEG 또는 PNG/u);

  click("reset-upload");
  evaluate('processImageFile({ type: "image/png", name: "notice.png", size: 100 })');
  assert.match(root.innerHTML, /notice.png/u);
  click("analyze-image");
  assert.match(root.innerHTML, /일정을 찾고 있어요/u);
  click("cancel-analysis");
  assert.match(root.innerHTML, /notice.png/u);
  timers.shift()();
  assert.equal(evaluate("state.currentView"), "upload");
  click("close-notice-upload");
  assert.equal(evaluate("state.currentView"), "home");
});

test("날짜가 빠진 추출 일정은 수정한 후에만 등록되고 완료 팝업에서 캘린더로 이동한다", () => {
  const { root, evaluate, click, submit, timers } = createApp();
  click("navigate", { view: "home" });
  click("open-notice-upload");
  evaluate('processImageFile({ type: "image/png", name: "notice.png", size: 100 })');
  click("analyze-image");
  timers.shift()();
  assert.match(root.innerHTML, /확인이 필요한 일정이 1개 있어요/u);
  assert.match(root.innerHTML, /data-action="register-candidates" disabled/u);
  const initialCount = evaluate("state.events.length");
  click("register-candidates");
  assert.equal(evaluate("state.events.length"), initialCount);

  click("open-analysis-source");
  assert.match(root.innerHTML, /원본 사진[\s\S]*blob:planit-test/u);
  click("close-analysis-source");
  click("edit-candidate", { candidateId: "203" });
  evaluate('state.candidateDraft.date = "2026-11-31"');
  submit("candidate");
  assert.match(root.innerHTML, /등록할 날짜를 골라 주세요/u);
  evaluate('state.candidateDraft.date = "2026-11-03"');
  submit("candidate");
  assert.doesNotMatch(root.innerHTML, /data-action="register-candidates" disabled/u);
  click("register-candidates");
  assert.match(root.innerHTML, /일정 3개를 등록했어요/u);
  click("register-candidates");
  assert.equal(evaluate("state.events.length"), initialCount + 3);
  assert.equal(evaluate("state.events.at(-1).allDay"), true);

  click("finish-registration", { view: "calendar" });
  assert.equal(evaluate("state.currentView"), "calendar");
  assert.equal(evaluate("state.calendarSelectedDay"), 27);
  assert.match(root.innerHTML, /과학 발표/u);
});

test("날짜와 시간 화면에서는 확인한 값만 새 일정에 적용한다", () => {
  const { root, evaluate, click } = createApp();
  click("navigate", { view: "calendar" });
  click("new-event");
  click("open-date-time-picker");
  click("pick-event-date", { date: "2026-10-29" });
  click("close-date-time-picker");
  assert.equal(evaluate("state.eventDraft.date"), "2026-10-23");

  click("open-date-time-picker");
  click("pick-event-date", { date: "2026-10-29" });
  evaluate('Object.assign(state.dateTimeDraft, { start: "16:10", end: "15:00" })');
  click("save-date-time");
  assert.match(root.innerHTML, /시작·종료 시간을 확인해 주세요/u);
  evaluate('state.dateTimeDraft.end = "17:00"');
  click("save-date-time");
  assert.equal(evaluate("state.eventDraft.date"), "2026-10-29");
  assert.match(root.innerHTML, /16:10 – 17:00/u);
});

test("시간표 사진에서 선택한 빈 칸의 수업을 저장하고 기존 수업을 보존한다", () => {
  const { root, evaluate, click, temporaryData } = createApp();
  click("navigate", { view: "timetable" });
  assert.equal(root.innerHTML.includes("사진으로 시간표 가져오기"), false);
  click("navigate", { view: "my" });
  assert.match(root.innerHTML, /시간표 다시 등록하기/u);
  click("open-timetable-import");
  assert.match(root.innerHTML, /사진 읽기/u);
  evaluate('selectTimetablePhoto({ type: "image/gif", name: "bad.gif", size: 100 })');
  assert.match(root.innerHTML, /JPEG 또는 PNG/u);
  evaluate('selectTimetablePhoto({ type: "image/png", name: "주간시간표.png", size: 100 })');
  assert.match(root.innerHTML, /주간시간표.png/u);
  evaluate(`
    state.timetableImport.stage = "review";
    state.timetableImport.candidates = [
      { day: "월", period: 1, title: "문학", included: true },
      { day: "금", period: 8, title: "로봇 실습", included: true },
      { day: "금", period: 8, title: "영어 회화", included: true },
      { day: "목", period: 8, title: "선택하지 않은 수업", included: false }
    ];
    handleSubmit({ preventDefault() {}, target: { closest: () => ({ dataset: { form: "timetable-import" } }) } });
  `);
  assert.match(root.innerHTML, /로봇 실습/u);
  assert.match(root.innerHTML, /영어 회화/u);
  assert.match(root.innerHTML, /학급자치/u);
  assert.doesNotMatch(root.innerHTML, /문학|선택하지 않은 수업/u);
  const saved = JSON.parse(temporaryData.get("planitTemporaryData"));
  assert.ok(saved.timetable.some(({ day, period, title }) => day === "금" && period === 8 && title === "로봇 실습"));

  click("navigate", { view: "home" });
  assert.match(root.innerHTML, /로봇 실습/u);
});

test("시간표 사진에서 같은 칸을 두 번 고르면 확인을 요청하고 기존 수업 교체는 선택한 경우만 한다", () => {
  const { evaluate, click } = createApp();
  click("open-timetable-import");
  evaluate(`
    state.timetableImport.stage = "review";
    state.timetableImport.candidates = [
      { day: "수", period: 1, title: "선택 과목", included: true },
      { day: "수", period: 1, title: "다른 과목", included: true }
    ];
    state.timetableImport.replaceExisting = true;
  `);
  assert.equal(evaluate("saveTimetableImport()"), false);
  assert.match(evaluate("state.timetableImport.error"), /두 번/u);
  assert.equal(evaluate("state.timetable.find(item => item.id === 3).title"), "JAVA");

  evaluate("state.timetableImport.candidates[1].included = false");
  assert.equal(evaluate("saveTimetableImport()"), true);
  assert.equal(evaluate("state.timetable.find(item => item.id === 3).title"), "선택 과목");
  assert.equal(evaluate("state.timetable.filter(item => item.day === '수' && item.period === 1).length"), 1);
});

test("빈 시간표에서는 첫 사진 등록을 열고 등록된 시간표는 마이에서 다시 등록한다", () => {
  const { root, evaluate, click } = createApp();
  evaluate("state.timetable = []");
  click("navigate", { view: "timetable" });
  assert.match(root.innerHTML, /사진으로 시간표 가져오기/u);
  click("open-timetable-import");
  click("close-timetable-import");
  assert.equal(evaluate("state.currentView"), "timetable");
  click("navigate", { view: "my" });
  assert.doesNotMatch(root.innerHTML, /시간표 다시 등록하기/u);

  evaluate(`state.timetable.push({ id: 9, day: "월", period: 1, title: "국어", color: "pink" })`);
  click("navigate", { view: "my" });
  click("open-timetable-import");
  assert.match(root.innerHTML, /시간표 다시 등록하기/u);
  click("close-timetable-import");
  assert.equal(evaluate("state.currentView"), "my");
});

test("시간표는 선택한 요일이나 저장된 과목색과 관계없이 기기 날짜의 열만 강조한다", () => {
  const { root, evaluate, click } = createApp();
  evaluate('state.timetable[0].color = "red"');
  click("navigate", { view: "timetable" });
  click("select-weekday", { day: "월" });

  const todayHeadings = [...root.innerHTML.matchAll(/class="timetable-weekday"[^>]*data-day="([^"]+)"[^>]*aria-current="date"/gu)];
  const todayCells = [...root.innerHTML.matchAll(/class="timetable-cell[^"]*\bis-today"[^>]*data-day="([^"]+)"/gu)];
  assert.deepEqual(todayHeadings.map((match) => match[1]), ["금"]);
  assert.deepEqual(todayCells.map((match) => match[1]), Array(7).fill("금"));
  assert.match(root.innerHTML, /class="timetable-weekday"[^>]*data-day="월"[^>]*aria-pressed="true"/u);
  assert.doesNotMatch(root.innerHTML, /class="timetable-cell[^"]*color-/u);

  const weekend = createApp([2026, 9, 24, 12]);
  weekend.click("navigate", { view: "timetable" });
  assert.doesNotMatch(weekend.root.innerHTML, /aria-current="date"|is-today/u);
});

test("같은 요일의 방과후 수업을 여러 개 저장하고 수업별 고정시간을 표시한다", () => {
  const { root, evaluate, click, submit, temporaryData } = createApp();
  click("navigate", { view: "timetable" });
  click("add-class-for-slot", { day: "월", period: "8" });
  assert.match(root.innerHTML, /이 방과후 일정을 고정시간으로 설정할까요/u);
  evaluate(`Object.assign(state.classDraft, { title: "로봇 실습", fixedTimeEnabled: true, fixedStart: "17:55", fixedEnd: "17:10" })`);
  submit("class");
  assert.match(root.innerHTML, /늦은 종료 시간/u);
  evaluate('state.classDraft.fixedEnd = "18:50"');
  submit("class");
  click("add-class-for-slot", { day: "월", period: "8" });
  evaluate('state.classDraft.title = "미술 실습"');
  submit("class");

  const data = JSON.parse(temporaryData.get("planitTemporaryData"));
  const classes = data.timetable.filter(({ day, period }) => day === "월" && period === 8);
  assert.equal(classes.length, 2);
  assert.deepEqual(classes.find(({ title }) => title === "로봇 실습").fixedTime, { start: "17:55", end: "18:50" });
  assert.match(root.innerHTML, /17:55–18:50/u);
  assert.match(root.innerHTML, /16:10–17:00/u);
  click("navigate", { view: "home" });
  click("select-date", { date: "2026-10-19" });
  assert.match(root.innerHTML, /로봇 실습/u);
  assert.match(root.innerHTML, /17:55/u);
});

test("촬영 화면에는 예시 안내문 대신 기기 촬영과 사진 선택을 제공한다", () => {
  const { root, evaluate, click } = createApp();
  click("navigate", { view: "upload" });
  click("open-camera");
  assert.match(root.innerHTML, /기기 카메라 열기/u);
  assert.match(root.innerHTML, /사진 선택/u);
  assert.doesNotMatch(root.innerHTML, /4월 학사 일정 안내/u);
  evaluate('processImageFile({ type: "image/png", name: "my-notice.png", size: 800 }, "camera")');
  assert.match(root.innerHTML, /사진 확인/u);
  assert.match(root.innerHTML, /이 사진으로 분석하기/u);
  assert.equal(evaluate("state.camera"), null);
});

test("카메라를 여는 도중 화면을 닫으면 뒤늦게 연결된 영상도 정리한다", async () => {
  const { evaluate, click } = createApp();
  evaluate(`
    let cameraResolve;
    let stoppedTracks = 0;
    globalThis.navigator = { mediaDevices: { getUserMedia: () => new Promise(resolve => { cameraResolve = resolve; }) } };
  `);
  click("navigate", { view: "upload" });
  click("open-camera");
  const request = evaluate("startCamera()");
  assert.equal(evaluate("state.camera.status"), "opening");
  click("navigate", { view: "upload" });
  evaluate("cameraResolve({ getTracks: () => [{ stop() { stoppedTracks += 1; } }] })");
  await request;
  assert.equal(evaluate("stoppedTracks"), 1);
  assert.equal(evaluate("state.currentView"), "upload");
});

test("그룹을 만든 뒤 다른 미리보기 계정이 코드로 참여해야 공유 일정을 볼 수 있다", () => {
  const { root, evaluate, click, submit } = createApp();
  evaluate('state.login = { username: "club-owner", password: "demo1234" }');
  submit("login");
  click("open-groups");
  click("open-group-create");
  evaluate('Object.assign(state.groupDraft, { name: "코딩 실습반", alarm: "30분 전", icon: "calendar" })');
  submit("group");
  const groupId = evaluate("state.selectedGroupId");
  const code = evaluate("state.groups.at(-1).code");
  assert.match(root.innerHTML, /초대 코드/u);
  click("set-group-detail-tab", { tab: "events" });
  click("new-group-event");
  assert.equal(evaluate("state.eventDraft.alarm"), "30분 전");
  assert.equal(evaluate("state.eventDraft.sharedGroupId"), String(groupId));
  evaluate('state.eventDraft.title = "동아리 실습 일정"');
  submit("event");
  const eventId = evaluate("state.selectedEventId");
  assert.equal(evaluate("state.groups.at(-1).eventIds[0]"), eventId);

  click("logout");
  evaluate('state.login = { username: "club-member", password: "demo1234" }');
  submit("login");
  assert.equal(evaluate(`getVisibleEvents().some(event => event.id === ${eventId})`), false);
  click("open-groups");
  assert.doesNotMatch(root.innerHTML, /코딩 실습반/u);
  click("open-group-join");
  evaluate('state.groupDraft.code = "PL-INVALID"');
  submit("group");
  assert.match(root.innerHTML, /초대 코드를 찾을 수 없어요/u);
  evaluate(`state.groupDraft.code = ${JSON.stringify(code)}`);
  submit("group");
  assert.match(root.innerHTML, /동아리 실습 일정/u);
  click("open-event", { eventId: String(eventId) });
  assert.doesNotMatch(root.innerHTML, /수정하기|일정 삭제/u);

  click("navigate", { view: "groupDetail" });
  click("set-group-detail-tab", { tab: "info" });
  click("leave-group");
  assert.match(root.innerHTML, /그룹에서 나갈까요/u);
  click("confirm-leave-group");
  assert.equal(evaluate("getMyGroups().length"), 0);
  assert.equal(evaluate(`getVisibleEvents().some(event => event.id === ${eventId})`), false);
});

test("개인 일정을 선택한 그룹에만 공유하고 공유를 해제할 수 있다", () => {
  const { root, evaluate, click, submit } = createApp();
  click("navigate", { view: "home" });
  click("new-event");
  evaluate('Object.assign(state.eventDraft, { title: "공유할 수행평가", sharedGroupId: "2" })');
  submit("event");
  const id = evaluate("state.selectedEventId");
  assert.equal(evaluate(`state.groups.find(group => group.id === 2).eventIds.includes(${id})`), true);
  assert.equal(evaluate(`state.groups.find(group => group.id === 1).eventIds.includes(${id})`), false);
  click("open-share-groups");
  click("toggle-share-group", { groupId: "2" });
  click("confirm-share-groups");
  assert.match(root.innerHTML, /공유 안 함/u);
  assert.equal(evaluate(`state.groups.some(group => group.eventIds.includes(${id}))`), false);
});

test("알림은 항목을 눌러 읽음 처리하고 모두 읽음으로 한 번에 처리한다", () => {
  const { root, evaluate, click } = createApp();
  click("navigate", { view: "notifications" });
  const unreadCount = () => (root.innerHTML.match(/class="is-unread"/gu) ?? []).length;
  assert.equal(unreadCount(), 6);
  click("read-notification", { notificationId: "1" });
  assert.equal(unreadCount(), 5);
  assert.equal(evaluate("state.notifications[0].isRead"), true);
  click("set-notification-filter", { filter: "group" });
  click("mark-all-read");
  assert.equal(evaluate("state.notifications.every((item) => item.isRead)"), true);
  assert.equal(unreadCount(), 0);
  assert.match(root.innerHTML, /data-action="mark-all-read" disabled/u);
});

test("시간표의 + 버튼은 사진으로 추가와 직접 입력 메뉴를 열고 각각의 화면으로 이동한다", () => {
  const { root, evaluate, click } = createApp();
  evaluate(`state.timetable.push({ id: 9, day: "월", period: 1, title: "국어", color: "pink" })`);
  click("navigate", { view: "timetable" });
  assert.match(root.innerHTML, /id="timetable-add-options"[^>]* hidden/u);
  click("toggle-add-menu");
  assert.doesNotMatch(root.innerHTML, /id="timetable-add-options"[^>]* hidden/u);
  assert.match(root.innerHTML, /사진으로 추가/u);

  click("open-timetable-import");
  assert.equal(evaluate("state.currentView"), "timetableImport");
  assert.equal(evaluate("state.addMenuOpen"), false);
  click("close-timetable-import");
  assert.equal(evaluate("state.currentView"), "timetable");
  assert.match(root.innerHTML, /id="timetable-add-options"[^>]* hidden/u);

  click("toggle-add-menu");
  click("add-class");
  assert.equal(evaluate("state.classEditorOpen"), true);
  assert.equal(evaluate("state.addMenuOpen"), false);
  assert.doesNotMatch(root.innerHTML, /timetable-add-menu/u);
  click("close-class-editor");
  assert.match(root.innerHTML, /timetable-add-menu/u);
});

test("설정의 동작 없는 행은 표시용으로 바꾸고 준비 중인 항목은 안내 토스트를 보여 준다", () => {
  const { root, evaluate, click, timers } = createApp();
  click("navigate", { view: "settings" });
  assert.equal((root.innerHTML.match(/settings-row is-static/gu) ?? []).length, 5);
  assert.equal((root.innerHTML.match(/data-action="show-coming-soon"/gu) ?? []).length, 4);
  assert.doesNotMatch(root.innerHTML, /data-action="noop"/u);
  assert.doesNotMatch(root.innerHTML, /class="toast"/u);
  click("show-coming-soon");
  assert.match(root.innerHTML, /class="toast" role="status">준비 중이에요/u);
  timers.at(-1)();
  assert.equal(evaluate("state.toast"), "");
  assert.doesNotMatch(root.innerHTML, /class="toast"/u);
});

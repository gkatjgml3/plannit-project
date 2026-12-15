const app = document.querySelector("#app");
const temporaryStorageKey = "planitTemporaryData";
const deviceToday = new Date();
const deviceTodayKey = toDateKey(deviceToday.getFullYear(), deviceToday.getMonth() + 1, deviceToday.getDate());
const defaultAfterSchoolPeriod = Object.freeze({ period: 8, label: "방과후", start: "16:10", end: "17:00", isAfterSchool: true });
const timetableWeekdays = ["월", "화", "수", "목", "금"];
// 새로고침 뒤에 그대로 다시 열 수 있는 화면과 주소 해시 이름
const restorableViewHashes = Object.freeze({
  home: "home", timetable: "timetable", calendar: "calendar", my: "my", settings: "settings",
  notifications: "notifications", groups: "groups", termsInfo: "terms-info",
});
// api.js가 불러와졌을 때만 서버 연동 모드로 동작한다. 테스트처럼 api.js 없이 불러오면 기존 로컬 동작을 그대로 쓴다.
// 서버 주소는 window.PLANIT_API_BASE로 바꿀 수 있고 fetch도 window.fetch를 바꿔 끼울 수 있다.
const planitApi = window.PlanitApi ?? null;
const serverMappers = planitApi?.mappers ?? null;
const api = planitApi ? planitApi.createApiClient({
  baseUrl: planitApi.resolveBaseUrl(window.PLANIT_API_BASE, window.location?.hostname),
  storage: window.localStorage,
  setTimer: (handler, milliseconds) => window.setTimeout(handler, milliseconds),
  clearTimer: (id) => window.clearTimeout?.(id),
  onSlowChange: (slow) => showWakingNotice(slow),
  fetchImpl: (...args) => window.fetch(...args),
  FormDataImpl: window.FormData,
  onAuthLost: handleAuthLost,
}) : null;

const state = {
  currentView: "login",
  login: {
    username: "",
    password: "",
  },
  signup: {
    username: "",
    email: "",
    password: "",
  },
  passwordReset: {
    username: "",
    email: "",
    confirmed: false,
  },
  profile: {
    id: null,
    username: "",
    name: "",
    email: "",
    school: "",
    grade: "",
  },
  // 서버 연동 상태: 시작 복원 중 여부, 진행 중인 요청 수, 화면 위 안내 줄의 오류와 다시 시도 작업, 폼별 오류 문구
  booting: false,
  hashReady: false,
  serverWaking: false,
  dataStatus: { loading: 0, error: "" },
  retryTask: null,
  authError: "",
  signupError: "",
  eventWindowCenter: "",
  passwordVisibility: {
    login: false,
    signup: false,
  },
  terms: {
    service: false,
    privacy: false,
    notification: false,
  },
  termsDetail: null,
  selectedDate: deviceTodayKey,
  homeFilter: "all",
  addMenuOpen: false,
  toast: "",
  calendarFilter: "all",
  notificationFilter: "all",
  // 알림 목록은 곧 서버의 /api/notifications 응답으로 바뀐다. isRead는 서버 값으로 그대로 교체할 수 있는 항목 필드다.
  notifications: [
    { id: 1, type: "event", section: "오늘", title: "JAVA 수행평가가 10분 뒤 시작해요.", meta: "일정 · 08:50", isRead: false },
    { id: 2, type: "group", section: "오늘", title: "동아리 멘토링 일정이 변경되었어요.", meta: "그룹 · 오전 11:20", isRead: false },
    { id: 3, type: "event", section: "오늘", title: "과학 보고서 제출 마감이 오늘이에요.", meta: "일정 · 오전 8:00", isRead: false },
    { id: 4, type: "event", section: "이번 주", title: "수학 시험이 3일 남았어요.", meta: "일정 · 월요일", isRead: false },
    { id: 5, type: "group", section: "이번 주", title: "학급 사진 촬영 일정이 추가되었어요.", meta: "그룹 · 월요일", isRead: false },
    { id: 6, type: "group", section: "이전 알림", title: "프로젝트 중간 점검 일정이 추가되었어요.", meta: "그룹 · 11월 9일", isRead: false },
  ],
  notificationEnabled: true,
  groupNotificationEnabled: true,
  deadlineNotificationEnabled: true,
  searchQuery: "",
  searchReturnView: "home",
  camera: null,
  selectedWeekday: timetableWeekdays[deviceToday.getDay() - 1] ?? "월",
  timetableSettingsTab: "subjects",
  classEditorOpen: false,
  editingClassId: null,
  classFormError: "",
  classDraft: {
    day: "월",
    period: "1",
    title: "",
    teacher: "",
    room: "",
  },
  timetable: [
    { id: 1, day: "월", period: 1, title: "학급자치", teacher: "", room: "" },
    { id: 2, day: "화", period: 1, title: "일본어", teacher: "", room: "" },
    { id: 3, day: "수", period: 1, title: "JAVA", teacher: "", room: "" },
    { id: 4, day: "목", period: 1, title: "공통영어", teacher: "", room: "" },
    { id: 5, day: "금", period: 1, title: "공통국어(이)", teacher: "", room: "" },
    { id: 6, day: "월", period: 2, title: "한국사", teacher: "", room: "" },
    { id: 7, day: "화", period: 2, title: "공통영어", teacher: "", room: "" },
    { id: 8, day: "수", period: 2, title: "JAVA", teacher: "", room: "" },
    { id: 9, day: "목", period: 2, title: "JAVA", teacher: "", room: "" },
    { id: 10, day: "금", period: 2, title: "공통영어", teacher: "", room: "" },
    { id: 11, day: "월", period: 3, title: "일본어", teacher: "", room: "" },
    { id: 12, day: "화", period: 3, title: "한국사", teacher: "", room: "" },
    { id: 13, day: "수", period: 3, title: "일본어", teacher: "", room: "" },
    { id: 14, day: "목", period: 3, title: "MC", teacher: "", room: "" },
    { id: 15, day: "금", period: 3, title: "기술가정", teacher: "", room: "" },
    { id: 16, day: "월", period: 4, title: "MC", teacher: "", room: "" },
    { id: 17, day: "화", period: 4, title: "공통국어(손)", teacher: "", room: "" },
    { id: 18, day: "수", period: 4, title: "공통수학", teacher: "", room: "" },
    { id: 19, day: "목", period: 4, title: "MC", teacher: "", room: "" },
    { id: 20, day: "금", period: 4, title: "공통수학", teacher: "", room: "" },
    { id: 21, day: "월", period: 5, title: "JAVA", teacher: "", room: "" },
    { id: 22, day: "화", period: 5, title: "공통국어(이)", teacher: "", room: "" },
    { id: 23, day: "수", period: 5, title: "성공적인 직업생활", teacher: "", room: "" },
    { id: 24, day: "목", period: 5, title: "공통수학", teacher: "", room: "" },
    { id: 25, day: "금", period: 5, title: "성공적인 직업생활", teacher: "", room: "" },
    { id: 26, day: "월", period: 6, title: "JAVA", teacher: "", room: "" },
    { id: 27, day: "화", period: 6, title: "체육", teacher: "", room: "" },
    { id: 28, day: "수", period: 6, title: "동아리 멘토링", teacher: "", room: "" },
    { id: 29, day: "목", period: 6, title: "체육", teacher: "", room: "" },
    { id: 30, day: "금", period: 6, title: "한국사", teacher: "", room: "" },
    { id: 31, day: "화", period: 7, title: "기술가정", teacher: "", room: "" },
    { id: 32, day: "수", period: 7, title: "동아리 멘토링", teacher: "", room: "" },
    { id: 33, day: "목", period: 7, title: "기술가정", teacher: "", room: "" },
  ],
  periodTimes: [
    { period: 1, start: "08:20", end: "09:10" },
    { period: 2, start: "09:20", end: "10:10" },
    { period: 3, start: "10:20", end: "11:10" },
    { period: 4, start: "11:20", end: "12:10" },
    { period: 5, start: "13:00", end: "13:50" },
    { period: 6, start: "14:00", end: "14:50" },
    { period: 7, start: "15:00", end: "15:50" },
    { ...defaultAfterSchoolPeriod },
  ],
  lunchTime: { start: "12:10", end: "13:00" },
  routineTimes: {
    morning: { label: "조회", start: "08:05", end: "08:20", note: "" },
    cleaning: { label: "청소", start: "15:50", end: "16:00", note: "14:50~15:00" },
    homeroom: { label: "종례", start: "16:00", end: "", note: "15:00~" },
  },
  timetableTimeDraft: null,
  timetableTimeError: "",
  timetableImport: null,
  timetableImportNotice: "",
  calendarYear: deviceToday.getFullYear(),
  calendarMonth: deviceToday.getMonth() + 1,
  calendarSelectedDay: deviceToday.getDate(),
  selectedEventId: null,
  eventFormMode: "create",
  eventReturnView: "calendar",
  eventDetailReturnView: "calendar",
  eventFormError: "",
  eventDeleteOpen: false,
  dateTimeDraft: null,
  dateTimeError: "",
  alarmPickerOpen: false,
  eventDraft: {
    title: "",
    category: "개인",
    date: deviceTodayKey,
    start: "09:00",
    end: "10:00",
    allDay: false,
    location: "",
    preparation: "",
    memo: "",
    alarm: "10분 전",
    repeat: "반복 안 함",
    sharedGroupId: "",
  },
  events: [
    { id: 101, title: "JAVA 수행평가", category: "개인", date: "2026-11-17", start: "09:00", end: "10:00", allDay: false, location: "컴퓨터실", preparation: "노트북, 수행평가 자료", memo: "10분 전에 도착하기", alarm: "10분 전", repeat: "반복 안 함", sharedGroup: "공유 안 함", shared: false },
    { id: 102, title: "동아리 멘토링", category: "그룹", date: "2026-11-17", start: "14:00", end: "15:00", allDay: false, location: "3층 세미나실", preparation: "멘토링 활동지", memo: "프로젝트 진행 상황 공유", alarm: "10분 전", repeat: "매주 화요일", sharedGroup: "코딩 동아리", shared: true },
    { id: 103, title: "과학 보고서 제출", category: "개인", date: "2026-11-17", start: "16:00", end: "17:00", allDay: false, location: "온라인 제출", preparation: "최종 보고서 PDF", memo: "파일명 확인", alarm: "1시간 전", repeat: "반복 안 함", sharedGroup: "공유 안 함", shared: false },
    { id: 104, title: "학급 사진 촬영", category: "그룹", date: "2026-11-18", start: "11:20", end: "12:10", allDay: false, location: "운동장", preparation: "교복", memo: "우천 시 체육관", alarm: "30분 전", repeat: "반복 안 함", sharedGroup: "2학년 3반", shared: true },
    { id: 105, title: "프로젝트 중간 점검", category: "그룹", date: "2026-11-22", start: "14:00", end: "15:00", allDay: false, location: "동아리실", preparation: "발표 자료", memo: "진행률 점검", alarm: "1일 전", repeat: "반복 안 함", sharedGroup: "코딩 동아리", shared: true },
    { id: 106, title: "발표 자료 합치기", category: "그룹", date: "2026-11-26", start: "18:00", end: "19:00", allDay: false, location: "온라인", preparation: "개인 발표 자료", memo: "공유 문서에서 작업", alarm: "1시간 전", repeat: "반복 안 함", sharedGroup: "코딩 동아리", shared: true },
    { id: 107, title: "최종 발표", category: "그룹", date: "2026-12-03", start: "15:00", end: "16:00", allDay: false, location: "대강당", preparation: "발표 자료, 노트북", memo: "리허설 30분 전", alarm: "1일 전", repeat: "반복 안 함", sharedGroup: "코딩 동아리", shared: true },
  ],
  uploadReturnView: "home",
  upload: {
    status: "idle",
    fileName: "",
    fileSize: 0,
    previewUrl: "",
    error: "",
  },
  extractionCandidates: [],
  editingCandidateId: null,
  candidateDraft: null,
  candidateFormError: "",
  sourcePreviewOpen: false,
  registrationComplete: null,
  groupDetailTab: "events",
  groupDraft: createGroupDraft(),
  groupError: "",
  groupNotice: "",
  groupLeaveOpen: false,
  selectedGroupId: 1,
  groupShareOpen: false,
  selectedShareGroupIds: [],
  groups: [
    { id: 1, name: "2학년 3반", description: "학급 일정과 공지를 함께 관리해요", code: "PL-23CLASS", color: "pink", members: ["지민", "민서", "수현", "현우", "서윤", "도윤"], eventIds: [104] },
    { id: 2, name: "코딩 동아리", description: "함께 코딩하고 발표 일정을 공유해요", code: "PL-7K2M-90", color: "pink", members: ["지민", "민서", "수현", "현우", "유진", "서준", "하윤", "도윤", "서윤", "민준", "예은", "준호"], eventIds: [102, 105, 106, 107] },
    { id: 3, name: "수학 스터디", description: "개념 문제 풀이와 시험 일정을 나눠요", code: "PL-MATH-05", color: "yellow", members: ["지민", "민서", "수현", "현우", "유진"], eventIds: [] },
    { id: 4, name: "조별 과제 A팀", description: "수행평가 자료와 마감 일정을 공유해요", code: "PL-TEAM-A4", color: "blue", members: ["지민", "민서", "수현", "현우"], eventIds: [103] },
  ],
};

// 입력값: 없음
// 출력값: 없음
// 기능: DB 연결 전 사용자가 등록한 일정과 시간표 변경값을 현재 브라우저 탭에 임시 저장한다. 서버 연동 모드에서는 저장하지 않는다.
function persistTemporaryData() {
  if (api) return;
  const temporaryData = {
    events: state.events,
    timetable: state.timetable,
    periodTimes: state.periodTimes,
    lunchTime: state.lunchTime,
    routineTimes: state.routineTimes,
    groups: state.groups,
  };

  try {
    window.sessionStorage.setItem(temporaryStorageKey, JSON.stringify(temporaryData));
  } catch (error) {
    console.warn("임시 데이터를 저장하지 못했습니다.", error);
  }
}

// 입력값: 없음
// 출력값: 없음
// 기능: 같은 브라우저 탭에서 새로고침해도 임시 등록 내용을 이어서 볼 수 있게 복원한다.
function restoreTemporaryData() {
  if (api) return;
  try {
    const savedData = JSON.parse(window.sessionStorage.getItem(temporaryStorageKey) || "null");
    if (!savedData || typeof savedData !== "object") return;
    if (Array.isArray(savedData.events)) state.events = savedData.events;
    if (Array.isArray(savedData.timetable)) state.timetable = savedData.timetable;
    if (Array.isArray(savedData.periodTimes)) {
      state.periodTimes = savedData.periodTimes.map((period) => period.period === defaultAfterSchoolPeriod.period
        ? { ...defaultAfterSchoolPeriod, ...period, label: period.label || defaultAfterSchoolPeriod.label, isAfterSchool: true }
        : period);
      if (!state.periodTimes.some((period) => period.period === defaultAfterSchoolPeriod.period)) {
        state.periodTimes.push({ ...defaultAfterSchoolPeriod });
      }
    }
    if (savedData.lunchTime && typeof savedData.lunchTime === "object") state.lunchTime = savedData.lunchTime;
    if (savedData.routineTimes && typeof savedData.routineTimes === "object") state.routineTimes = savedData.routineTimes;
    if (Array.isArray(savedData.groups)) state.groups = savedData.groups;
  } catch (error) {
    console.warn("임시 데이터를 불러오지 못했습니다.", error);
  }
}

const defaultTimetableSettings = JSON.parse(JSON.stringify({ periodTimes: state.periodTimes, lunchTime: state.lunchTime, routineTimes: state.routineTimes }));

// 입력값: 없음
// 출력값: 없음
// 기능: 로그인 정보와 서버에서 받은 데이터를 모두 비운다. 예시 데이터는 다시 채우지 않는다.
function resetServerData() {
  state.events = [];
  state.groups = [];
  state.timetable = [];
  state.notifications = [];
  state.extractionCandidates = [];
  state.profile = { id: null, username: "", name: "", email: "", school: "", grade: "" };
  state.selectedEventId = null;
  state.selectedGroupId = null;
  state.eventWindowCenter = "";
  const defaults = JSON.parse(JSON.stringify(defaultTimetableSettings));
  state.periodTimes = defaults.periodTimes;
  state.lunchTime = defaults.lunchTime;
  state.routineTimes = defaults.routineTimes;
}

// 입력값: 없음
// 출력값: 없음
// 기능: 토큰을 더 쓸 수 없을 때 데이터를 비우고 로그인 화면으로 보낸다.
function handleAuthLost() {
  if (!api) return;
  state.hashReady = false;
  resetServerData();
  state.currentView = "login";
  state.login = { username: "", password: "" };
  state.authError = "로그인이 만료됐어요. 다시 로그인해 주세요.";
  renderApp();
}

// 입력값: 요청이 평소보다 오래 걸리는지 여부
// 출력값: 없음
// 기능: 무료 서버가 잠에서 깨는 동안 "서버를 깨우는 중" 안내를 켜고, 응답이 오면 입력 중인 화면을 건드리지 않고 안내만 지운다.
function showWakingNotice(slow) {
  state.serverWaking = slow;
  if (!app.insertAdjacentHTML || !app.querySelector) {
    renderApp();
    return;
  }
  app.querySelectorAll(".data-status:not(.is-error)").forEach((element) => element.remove());
  if (slow && !state.dataStatus.error) app.insertAdjacentHTML("beforeend", renderDataStatus());
}

// 입력값: 서버 요청을 하는 비동기 작업, 옵션(onError: 오류를 직접 처리하면 true 반환, retry: 다시 시도할 때 쓸 작업)
// 출력값: 작업 결과, 실패하면 undefined
// 기능: 요청 중에는 안내 줄에 진행 상태를 보이고, 실패하면 한국어 오류 안내와 다시 시도 버튼을 보인다.
async function runServerTask(task, { onError, retry } = {}) {
  state.dataStatus = { loading: state.dataStatus.loading + 1, error: "" };
  renderApp();
  try {
    const result = await task();
    if (retry === undefined) state.retryTask = null;
    return result;
  } catch (error) {
    if (error?.code === "UNAUTHORIZED") return undefined;
    if (!onError?.(error)) {
      state.dataStatus.error = planitApi.getErrorMessage(error);
      state.retryTask = retry ?? null;
    }
    return undefined;
  } finally {
    state.dataStatus.loading -= 1;
    renderApp();
  }
}

// 입력값: 없음
// 출력값: 진행 상태 또는 오류 안내 줄 HTML 문자열
// 기능: 서버 요청 중에는 "불러오는 중", 실패하면 오류 문구와 다시 시도 버튼을 화면 위에 표시한다.
function renderDataStatus() {
  const { loading, error } = state.dataStatus;
  if (error) {
    return `<div class="data-status is-error" role="alert"><span>${escapeAttribute(error)}</span>${state.retryTask ? '<button type="button" data-action="retry-load">다시 시도</button>' : ""}<button type="button" data-action="dismiss-data-error" aria-label="닫기">${icon("close")}</button></div>`;
  }
  if (state.serverWaking) return '<div class="data-status" role="status" data-waking>서버를 깨우는 중이에요. 최대 1분 정도 걸릴 수 있어요.</div>';
  return loading > 0 ? '<div class="data-status" role="status">불러오는 중이에요…</div>' : "";
}

// 입력값: 없음
// 출력값: 로그인 복원 중 화면 HTML 문자열
// 기능: 새로고침 뒤 저장된 로그인으로 들어가는 동안 빈 화면 대신 안내를 보여 준다.
function renderBooting() {
  return '<section class="screen auth-screen login-screen"><header class="auth-heading"><h1 class="brand-name">PLANIT</h1><p class="login-tagline">내 일정을 불러오는 중이에요…</p></header></section>';
}

const icons = {
  back: `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m14.5 5-7 7 7 7" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
  eye: `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3.5 12s3.1-5 8.5-5 8.5 5 8.5 5-3.1 5-8.5 5-8.5-5-8.5-5Z" fill="none" stroke="currentColor" stroke-width="1.7"/><circle cx="12" cy="12" r="2.4" fill="none" stroke="currentColor" stroke-width="1.7"/></svg>`,
  chevron: `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9 5 7 7-7 7" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
  check: `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12 4 4 10-10" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
  minus: `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 12h12" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>`,
  bell: `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 17h12l-1.2-1.8V10a4.8 4.8 0 0 0-9.6 0v5.2L6 17Z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><path d="M10 20h4" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>`,
  plus: `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>`,
  close: `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>`,
  image: `<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="4" width="16" height="16" rx="2" fill="none" stroke="currentColor" stroke-width="1.8"/><circle cx="9" cy="9" r="1.4" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="m5 17 4.5-4 3 2.5 2-2 4.5 4" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/></svg>`,
  pencil: `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m14 5 5 5M5 19l3.5-.8L18 8.7a2.1 2.1 0 0 0-3-3L5.5 15.2 5 19Z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/></svg>`,
  home: `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m4 10 8-6 8 6v9a1 1 0 0 1-1 1h-5v-6H10v6H5a1 1 0 0 1-1-1v-9Z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/></svg>`,
  timetable: `<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="4" width="16" height="16" rx="2" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M9 4v16M4 9h16M4 14h16" fill="none" stroke="currentColor" stroke-width="1.4"/></svg>`,
  calendar: `<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="5" width="16" height="15" rx="2" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M8 3v4M16 3v4M4 9h16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>`,
  user: `<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="8" r="3.2" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M5 20c.7-3.2 3.1-5 7-5s6.3 1.8 7 5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>`,
  gear: `<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="3" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M19.2 13.3a7.5 7.5 0 0 0 0-2.6l2-1.6-2-3.4-2.5 1a8.8 8.8 0 0 0-2.2-1.3L14.2 3h-4.4l-.4 2.4a8.8 8.8 0 0 0-2.2 1.3l-2.4-1-2.1 3.4 2.1 1.6a7.5 7.5 0 0 0 0 2.6l-2.1 1.6 2.1 3.4 2.4-1a8.8 8.8 0 0 0 2.2 1.3l.4 2.4h4.4l.4-2.4a8.8 8.8 0 0 0 2.2-1.3l2.4 1 2.1-3.4-2.1-1.6Z" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"/></svg>`,
  trash: `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 7h14M9 7V4h6v3M7 7l1 13h8l1-13M10 11v5M14 11v5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
  clock: `<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M12 7v5l3 2" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
  pin: `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 21s6-5.3 6-11a6 6 0 1 0-12 0c0 5.7 6 11 6 11Z" fill="none" stroke="currentColor" stroke-width="1.8"/><circle cx="12" cy="10" r="2" fill="none" stroke="currentColor" stroke-width="1.8"/></svg>`,
  note: `<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="4" width="14" height="16" rx="2" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M8 9h8M8 13h8M8 17h5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>`,
  share: `<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="18" cy="5" r="2.2" fill="none" stroke="currentColor" stroke-width="1.7"/><circle cx="6" cy="12" r="2.2" fill="none" stroke="currentColor" stroke-width="1.7"/><circle cx="18" cy="19" r="2.2" fill="none" stroke="currentColor" stroke-width="1.7"/><path d="m8 11 8-5M8 13l8 5" fill="none" stroke="currentColor" stroke-width="1.7"/></svg>`,
  upload: `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 16V5M8 9l4-4 4 4M5 15v4h14v-4" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
  warning: `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4 3.5 19h17L12 4Z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><path d="M12 9v4M12 16.5v.1" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>`,
  refresh: `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M19 8a8 8 0 1 0 .3 7M19 4v4h-4" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
  users: `<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="9" cy="8" r="3" fill="none" stroke="currentColor" stroke-width="1.7"/><circle cx="17" cy="10" r="2.2" fill="none" stroke="currentColor" stroke-width="1.5"/><path d="M3 20c.6-3.6 2.6-5.5 6-5.5s5.4 1.9 6 5.5M15 15c3.3 0 5.2 1.5 5.8 4" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/></svg>`,
  logout: `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M10 5H5v14h5M14 8l4 4-4 4M8 12h10" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
  link: `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m10 14 4-4M8.5 16.5l-1 1a3.5 3.5 0 0 1-5-5l3-3a3.5 3.5 0 0 1 5 0M15.5 7.5l1-1a3.5 3.5 0 0 1 5 5l-3 3a3.5 3.5 0 0 1-5 0" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>`,
  search: `<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="m15.5 15.5 4 4" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>`,
  more: `<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="5" cy="12" r="1.6" fill="currentColor"/><circle cx="12" cy="12" r="1.6" fill="currentColor"/><circle cx="19" cy="12" r="1.6" fill="currentColor"/></svg>`,
  camera: `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 6.5 9.4 4h5.2L16 6.5h2.5A2.5 2.5 0 0 1 21 9v8.5a2.5 2.5 0 0 1-2.5 2.5h-13A2.5 2.5 0 0 1 3 17.5V9a2.5 2.5 0 0 1 2.5-2.5H8Z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><circle cx="12" cy="13" r="4" fill="none" stroke="currentColor" stroke-width="1.8"/></svg>`,
  flash: `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m13.5 2-7 11h5l-1 9 7-12h-5l1-8Z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/></svg>`,
  sun: `<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="3.5" fill="none" stroke="currentColor" stroke-width="1.7"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9 7 7M17 17l2.1 2.1M19.1 4.9 17 7M7 17l-2.1 2.1" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/></svg>`,
  lock: `<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="10" width="14" height="10" rx="2" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M8 10V7a4 4 0 0 1 8 0v3" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>`,
};

// 입력값: 아이콘 이름
// 출력값: 화면에 삽입할 SVG 문자열
// 기능: PLANIT 화면에 사용되는 선형 아이콘을 반환한다.
function icon(name) {
  return icons[name] ?? "";
}

// 입력값: 사용자 입력 문자열
// 출력값: HTML 속성에 안전하게 넣을 문자열
// 기능: 화면을 다시 그릴 때 입력값이 마크업으로 해석되지 않도록 변환한다.
function escapeAttribute(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll('"', "&quot;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
}

// 입력값: 아이디와 선택적으로 포함할 이메일
// 출력값: 계정 식별 정보 입력란 HTML 문자열
// 기능: 로그인, 회원가입, 비밀번호 찾기에서 공통 입력란을 표시한다.
function renderAccountFields({ username, email }) {
  const hasEmailError = email !== undefined && Boolean(email.trim()) && !isAccountEmailValid(email);
  return `
    <label class="form-field">
      <span>아이디</span>
      <input name="username" type="text" autocomplete="username" autocapitalize="none" spellcheck="false" required placeholder="@example" value="${escapeAttribute(username)}" />
    </label>
    ${email === undefined ? "" : `
      <div class="form-field">
        <label for="account-email">이메일</label>
        <input id="account-email" name="email" type="email" autocomplete="email" autocapitalize="none" spellcheck="false" required placeholder="name@example.com" value="${escapeAttribute(email)}" aria-invalid="${hasEmailError}" aria-describedby="account-email-error" />
        <small class="auth-email-error" id="account-email-error" ${hasEmailError ? "" : "hidden"}>이메일 주소를 다시 확인해 주세요.</small>
      </div>`}
  `;
}

// 입력값: 비밀번호를 표시할 폼 이름
// 출력값: 비밀번호 입력과 표시 전환 버튼 HTML 문자열
// 기능: 로그인 비밀번호와 새 비밀번호의 자동 완성 및 도움말을 구분한다.
function renderAccountPassword(formName) {
  const signup = formName === "signup";
  const shown = state.passwordVisibility[formName];
  const { password } = state[formName];
  return `
    <div class="form-field">
      <label for="account-password">비밀번호</label>
      <div class="input-wrap">
        <input id="account-password" name="password" type="${shown ? "text" : "password"}" autocomplete="${signup ? "new-password" : "current-password"}" required placeholder="비밀번호 입력" value="${escapeAttribute(password)}" ${signup ? 'aria-describedby="signup-password-guide"' : ""} />
        <button class="input-icon" type="button" data-action="toggle-password" data-password-field="${formName}" aria-label="비밀번호 표시" aria-pressed="${shown}">${icon("eye")}</button>
      </div>
      ${signup ? renderPasswordRules(password) : ""}
    </div>`;
}

// 입력값: 없음
// 출력값: 로그인 화면 HTML 문자열
// 기능: 아이디와 비밀번호로 PLANIT에 들어가는 화면을 표시한다.
function renderLogin() {
  return `
    <section class="screen auth-screen login-screen">
      <header class="auth-heading">
        <h1 class="brand-name">PLANIT</h1>
        <p class="login-tagline">시간표와 일정을<br />한 곳에서 관리하세요.</p>
      </header>
      <form class="auth-form" data-form="login" novalidate>
        ${renderAccountFields(state.login)}
        ${renderAccountPassword("login")}
        ${state.authError ? `<p class="auth-email-error auth-form-error" role="alert">${escapeAttribute(state.authError)}</p>` : ""}
        <button class="primary-button" type="submit" ${isLoginReady() ? "" : "disabled"}>로그인</button>
        <button class="forgot-button" type="button" data-action="open-password-reset">비밀번호를 잊으셨나요?</button>
      </form>
      ${api ? '<p class="auth-hint">처음이라면 회원가입으로 시작해 보세요.</p>' : ""}
      <p class="auth-footer">아직 계정이 없나요?<button type="button" data-action="open-signup">회원가입</button></p>
    </section>
  `;
}

// 입력값: 없음
// 출력값: 회원가입 화면 HTML 문자열
// 기능: 아이디, 이메일, 비밀번호를 받고 약관 동의로 연결한다.
function renderSignup() {
  return `
    <section class="screen auth-screen account-screen signup-screen">
      <header class="top-header">
        <button class="back-button" type="button" data-action="back-login" aria-label="로그인으로 돌아가기">${icon("back")}</button>
        <h1>회원가입</h1><span></span>
      </header>
      <div class="signup-intro"><h2>가입 정보를 입력해 주세요</h2></div>
      <form class="auth-form" data-form="signup" novalidate>
        ${renderAccountFields(state.signup)}
        ${renderAccountPassword("signup")}
        ${state.signupError ? `<p class="auth-email-error auth-form-error" role="alert">${escapeAttribute(state.signupError)}</p>` : ""}
        <button class="primary-button" type="submit" ${isSignupValid() ? "" : "disabled"}>다음</button>
      </form>
    </section>
  `;
}

// 입력값: 없음
// 출력값: 비밀번호 찾기 또는 재설정 요청 미리보기 HTML 문자열
// 기능: 가입 아이디와 이메일을 입력하고 요청 정보를 확인하게 한다.
function renderPasswordReset() {
  const { username, email, confirmed } = state.passwordReset;
  return `
    <section class="screen auth-screen account-screen">
      <header class="auth-heading">
        <button class="auth-back" type="button" data-action="${confirmed ? "edit-password-reset" : "back-login"}" aria-label="${confirmed ? "입력 화면으로 돌아가기" : "로그인으로 돌아가기"}">${icon("back")}</button>
        <h1>${confirmed ? "재설정 요청 미리보기" : "비밀번호 찾기"}</h1>
        ${confirmed ? "" : "<p>가입할 때 사용한 아이디와 이메일을 입력해 주세요.</p>"}
      </header>
      ${confirmed ? `
        <div class="reset-review">
          <dl class="reset-details">
            <div><dt>아이디</dt><dd>${escapeAttribute(username.trim())}</dd></div>
            <div><dt>이메일</dt><dd>${escapeAttribute(email.trim())}</dd></div>
          </dl>
          <p class="reset-help">재설정 이메일을 보내려면 계정 서버 연결이 필요해요.</p>
          <button class="primary-button" type="button" data-action="back-login">로그인으로 돌아가기</button>
        </div>` : `
        <form class="auth-form" data-form="passwordReset" novalidate>
          ${renderAccountFields(state.passwordReset)}
          <button class="primary-button" type="submit" ${isPasswordResetValid() ? "" : "disabled"}>재설정 요청 확인</button>
        </form>`}
    </section>`;
}

// 입력값: 약관 선택 여부
// 출력값: 약관 체크박스 HTML 문자열
// 기능: 선택됐을 때만 체크 표시와 활성 스타일을 적용한다.
function renderTermCheckbox(isChecked) {
  return `<span class="${isChecked ? "term-checkbox is-checked" : "term-checkbox"}">${isChecked ? icon("check") : ""}</span>`;
}

// 입력값: 없음
// 출력값: 선택한 약관의 상세 팝업 HTML 문자열
// 기능: 서비스 또는 개인정보 필수 약관의 주요 내용을 가입 전에 확인하게 한다.
function renderTermsDetailDialog() {
  if (!state.termsDetail) return "";
  const isService = state.termsDetail === "service";
  return `<div class="sheet-scrim" data-action="close-terms-detail"></div><section class="terms-detail-dialog" role="dialog" aria-modal="true"><div class="sheet-title-row"><h2>${isService ? "서비스 이용약관" : "개인정보 수집·이용 동의"}</h2><button type="button" data-action="close-terms-detail">${icon("close")}</button></div><div class="terms-detail-copy">${isService ? `<h3>PLANIT 서비스 이용</h3><p>PLANIT은 이미지 속 일정 정보를 분석해 사용자가 확인·수정하고 캘린더에 등록하도록 돕습니다.</p><h3>분석 결과 확인</h3><p>이미지 분석 결과는 자동으로 확정되지 않으며, 등록 전 사용자가 내용과 날짜를 확인해야 합니다.</p>` : `<h3>수집 항목</h3><p>계정 식별에는 아이디와 이메일을 사용합니다. 사용자가 입력한 프로필과 일정 정보는 해당 기능에 사용합니다.</p><h3>이용 목적</h3><p>회원 기능, 일정 관리, 알림과 그룹 공유 기능 제공을 위해 사용합니다.</p>`}</div><button class="primary-button" type="button" data-action="agree-detail-term" data-term="${state.termsDetail}">확인하고 동의</button></section>`;
}

// 입력값: 화면 아래에 잠깐 보여 줄 안내 문구
// 출력값: 없음
// 기능: 안내 토스트를 띄우고 2초 뒤 자동으로 없앤다. 연속으로 누르면 마지막 안내 기준으로 사라진다.
let toastTimer = null;
function showToast(message) {
  state.toast = message;
  window.clearTimeout?.(toastTimer);
  toastTimer = window.setTimeout(() => {
    state.toast = "";
    renderApp();
  }, 2000);
}

// 입력값: 없음
// 출력값: 약관 동의 화면 HTML 문자열
// 기능: 필수 및 선택 약관을 확인하고 가입을 완료하는 화면을 표시한다.
function renderTerms() {
  const selectedCount = Object.values(state.terms).filter(Boolean).length;
  const allChecked = selectedCount === 3;
  const requiredChecked = state.terms.service && state.terms.privacy;

  return `
    <section class="screen terms-screen">
      <header class="top-header">
        <button class="back-button" type="button" data-action="back-signup" aria-label="회원가입으로 돌아가기">${icon("back")}</button>
        <h1>약관 동의</h1>
        <span></span>
      </header>

      <h2>PLANIT 이용을 위해<br />약관에 동의해 주세요</h2>

      <div class="terms-list">
        <button class="all-terms" type="button" role="checkbox" aria-checked="${allChecked}" data-action="toggle-all-terms">${renderTermCheckbox(allChecked)}<strong>전체 동의</strong></button>

        <div class="term-row">
          <button class="term-main" type="button" role="checkbox" aria-checked="${state.terms.service}" data-action="toggle-term" data-term="service">${renderTermCheckbox(state.terms.service)}<span><strong>[필수]</strong> 서비스 이용약관</span></button>
          <button class="term-detail" type="button" data-action="open-terms-detail" data-term="service" aria-label="서비스 이용약관 상세">${icon("chevron")}</button>
        </div>
        <div class="term-row">
          <button class="term-main" type="button" role="checkbox" aria-checked="${state.terms.privacy}" data-action="toggle-term" data-term="privacy">${renderTermCheckbox(state.terms.privacy)}<span><strong>[필수]</strong> 개인정보 수집·이용 동의</span></button>
          <button class="term-detail" type="button" data-action="open-terms-detail" data-term="privacy" aria-label="개인정보 수집 이용 동의 상세">${icon("chevron")}</button>
        </div>
        <div class="term-row">
          <button class="term-main" type="button" role="checkbox" aria-checked="${state.terms.notification}" data-action="toggle-term" data-term="notification">${renderTermCheckbox(state.terms.notification)}<span><b>[선택]</b> 일정 알림 수신 동의</span></button>
        </div>
      </div>

      <button class="primary-button terms-submit" type="button" data-action="complete-signup" ${requiredChecked ? "" : "disabled"}>가입 완료</button>
      ${renderTermsDetailDialog()}
    </section>
  `;
}

// 입력값: 저장된 일정 객체
// 출력값: 마감, 그룹, 개인 중 하나의 구분
// 기능: 홈 마감 목록과 달력의 표시 종류를 같은 기준으로 맞춘다.
function getScheduleKind(eventItem) {
  if (eventItem.category === "과제" || /제출|마감/.test(eventItem.title)) return "deadline";
  return eventItem.category === "그룹" || getEventGroups(eventItem.id).length ? "group" : "personal";
}

// 입력값: 저장된 일정 객체
// 출력값: 홈과 캘린더에 표시할 요약
// 기능: 일정의 시간, 제목, 위치와 구분을 목록에서 사용할 형식으로 반환한다.
function toScheduleListItem(eventItem) {
  return {
    id: eventItem.id,
    time: eventItem.allDay ? "종일" : eventItem.start || "시간 미정",
    title: eventItem.title,
    meta: eventItem.location || "",
    type: getScheduleKind(eventItem),
  };
}

// 입력값: 선택한 날의 일정과 목록 필터
// 출력값: 시간, 과목 또는 일정 정보가 있는 목록 HTML
// 기능: 수업은 시간표로 연결하고 개인·그룹 일정은 상세 화면으로 연결한다.
function renderScheduleItems(schedules, filter) {
  const visible = filter === "all" ? schedules : schedules.filter((schedule) => schedule.type === filter);
  if (!visible.length) {
    const message = { class: "이날은 수업이 없어요", personal: "이날은 개인 일정이 없어요" };
    return `<div class="schedule-empty">${icon("calendar")}<strong>${message[filter] || (state.selectedDate === deviceTodayKey ? "오늘은 일정이 없어요" : "이날은 일정이 없어요")}</strong><p>+ 버튼으로 공지 사진이나 직접 입력으로 추가해요</p></div>`;
  }

  return visible.map((schedule) => {
    const attributes = schedule.type === "class"
      ? `data-action="open-home-timetable" data-day="${schedule.day}"`
      : `data-action="open-event" data-event-id="${escapeAttribute(schedule.id)}"`;
    return `
      <button class="schedule-card is-${schedule.type}" type="button" ${attributes}>
        <span class="schedule-time">${escapeAttribute(schedule.time)}</span>
        <span class="schedule-copy">
          <strong>${escapeAttribute(schedule.title)}</strong>
          ${schedule.meta ? `<small>${escapeAttribute(schedule.meta)}</small>` : ""}
        </span>
      </button>`;
  }).join("");
}

// 입력값: YYYY-MM-DD 형식의 홈 날짜
// 출력값: 날짜 제목, 마감 목록과 시간순 수업·일정
// 기능: 같은 날의 수업과 일정을 합치고 마감 일정은 별도 목록으로 표시한다.
function getHomeContent(dateKey) {
  const [year, month, day] = dateKey.split("-").map(Number);
  const weekday = ["일", "월", "화", "수", "목", "금", "토"][new Date(year, month - 1, day, 12).getDay()];
  const events = getVisibleEvents().filter((item) => item.date === dateKey);
  const deadlines = events.filter((event) => getScheduleKind(event) === "deadline");
  const appointments = events.filter((event) => !deadlines.includes(event)).map((item) => {
    const entry = toScheduleListItem(item);
    const meta = [item.location, ...getEventGroups(item.id).map(({ name }) => name)].filter(Boolean).join(" · ");
    return { ...entry, meta };
  });
  const classes = state.timetable.filter((item) => item.day === weekday).map((item) => {
    const slot = state.periodTimes.find((entry) => entry.period === item.period);
    const time = getClassTime(item);
    return {
      day: weekday,
      time: time?.start || "시간 미정",
      title: item.title,
      meta: [slot?.label || `${item.period}교시`, item.room].filter(Boolean).join(" · "),
      type: "class",
    };
  });

  return {
    heading: `${month}월 ${day}일 ${weekday}요일`,
    deadlines,
    schedules: [...classes, ...appointments].sort((first, second) => {
      return Number(second.time === "종일") - Number(first.time === "종일") || first.time.localeCompare(second.time);
    }),
  };
}

// 입력값: YYYY-MM-DD 형식의 기준 날짜
// 출력값: 해당 날짜가 속한 주의 일요일부터 토요일까지의 정보
// 기능: 홈 날짜 선택 줄을 사용자의 기기 날짜에 맞춰 만든다.
function getHomeWeekDates(dateKey) {
  const [year, month, day] = dateKey.split("-").map(Number);
  const referenceDate = new Date(year, month - 1, day, 12);
  const weekStart = referenceDate.getDate() - referenceDate.getDay();

  return Array.from({ length: 7 }, (_, index) => {
    const currentDate = new Date(year, month - 1, weekStart + index, 12);
    return {
      dateKey: toDateKey(currentDate.getFullYear(), currentDate.getMonth() + 1, currentDate.getDate()),
      dayNumber: currentDate.getDate(),
      weekday: ["일", "월", "화", "수", "목", "금", "토"][index],
      isSunday: index === 0,
    };
  });
}

// 입력값: 현재 화면 이름
// 출력값: 하단 내비게이션 HTML 문자열
// 기능: 홈, 시간표, 캘린더, 마이 메뉴를 이동하고 현재 탭을 표시한다.
function renderBottomNav(activeView) {
  const activeTab = ["settings", "groups", "notifications"].includes(activeView) ? "my" : activeView;
  const navItems = [
    ["home", "홈", "home"],
    ["timetable", "시간표", "timetable"],
    ["calendar", "캘린더", "calendar"],
    ["my", "마이", "user"],
  ];

  return `<nav class="bottom-nav" aria-label="주요 메뉴">${navItems
    .map(([view, label, iconName]) => {
      const selected = activeTab === view;
      return `<button class="nav-item ${selected ? "is-active" : ""}" type="button" data-action="navigate" data-view="${view}" ${selected ? 'aria-current="page"' : ""}>${icon(iconName)}<span>${label}</span></button>`;
    })
    .join("")}</nav>`;
}

// 입력값: 없음
// 출력값: 메인 홈 화면 HTML 문자열
// 기능: 기기 날짜 기준 주간 날짜와 마감, 수업·일정 시간표를 표시한다.
function renderHome() {
  const filters = [["all", "전체"], ["class", "수업"], ["personal", "개인"]];
  const { heading, deadlines, schedules } = getHomeContent(state.selectedDate);
  const isToday = state.selectedDate === deviceTodayKey;
  const dates = getHomeWeekDates(deviceTodayKey);
  const showDeadlines = deadlines.length > 0 && state.homeFilter !== "class";
  const menuOpen = state.addMenuOpen;

  return `
    <section class="screen home-screen">
      <div class="home-scroll" ${menuOpen ? "inert" : ""}>
        <header class="home-toolbar">
          <p class="home-greeting">안녕하세요, ${escapeAttribute(getGreetingName())}님!</p>
          <h1>${heading}</h1>
          <button type="button" data-action="navigate" data-view="notifications" aria-label="알림">${icon("bell")}</button>
        </header>
        <div class="date-strip" role="group" aria-label="이번 주 날짜">
          ${dates.map(({ dateKey, dayNumber, weekday, isSunday }) => {
            const selected = dateKey === state.selectedDate;
            return `<button class="date-item ${selected ? "is-selected" : ""} ${isSunday ? "is-sunday" : ""}" type="button" data-action="select-date" data-date="${dateKey}" aria-pressed="${selected}" ${dateKey === deviceTodayKey ? 'aria-current="date"' : ""}><small>${weekday}</small><strong>${dayNumber}</strong></button>`;
          }).join("")}
        </div>
        ${!state.timetable.length ? `<section class="home-timetable-prompt">
          ${icon("timetable")}<h2>시간표를 먼저 등록해 주세요</h2>
          <p>수업과 개인 일정을 한 줄로 모아 보여 드려요</p>
          <button class="primary-button" type="button" data-action="navigate" data-view="timetable">시간표 등록하기</button>
        </section>` : ""}
        ${showDeadlines ? `<section class="home-deadlines">
          <h2>${isToday ? "오늘 마감" : "마감"} <b>${deadlines.length}</b></h2>
          <div>
            ${deadlines.map((item) => {
              const due = item.allDay ? "" : item.end || item.start;
              return `<button type="button" data-action="open-event" data-event-id="${item.id}"><strong>${escapeAttribute(item.title)}</strong><span>${due ? `${escapeAttribute(due)}까지` : "종일"}</span></button>`;
            }).join("")}
          </div>
        </section>` : ""}

        <section class="schedule-section" aria-label="${heading} 일정">
          <div class="schedule-heading">
            <h2>${isToday ? "오늘 일정" : "선택한 날 일정"}</h2>
            ${schedules.length ? `<div class="schedule-filters" role="group" aria-label="일정 필터">
              ${filters.map(([value, label]) => `<button class="${state.homeFilter === value ? "is-active" : ""}" type="button" data-action="set-filter" data-filter="${value}" aria-pressed="${state.homeFilter === value}">${label}</button>`).join("")}
            </div>` : ""}
          </div>
          ${isToday && schedules.length + deadlines.length ? `<p class="today-count">${schedules.length + deadlines.length}개의 일정이 있습니다!</p>` : ""}
          <div class="schedule-list">${renderScheduleItems(schedules, state.homeFilter)}</div>
        </section>
      </div>
      <div ${menuOpen ? "inert" : ""}>${renderBottomNav("home")}</div>
      ${menuOpen ? '<div class="sheet-scrim home-menu-shade" data-action="toggle-add-menu"></div>' : ""}
      <div class="home-add-menu">
        <div class="home-add-options" id="home-add-options" role="group" aria-label="일정 추가 방법" ${menuOpen ? "" : "hidden"}>
          <button type="button" data-action="open-notice-upload">${icon("image")}사진으로 추가</button>
          <button type="button" data-action="new-event">${icon("pencil")}직접 입력</button>
        </div>
        <button class="home-add-button" type="button" data-action="toggle-add-menu" aria-label="${menuOpen ? "일정 추가 메뉴 닫기" : "일정 추가"}" aria-controls="home-add-options" aria-expanded="${menuOpen}">${icon(menuOpen ? "close" : "plus")}</button>
      </div>
    </section>`;
}

// 입력값: 수업 정보 또는 빈 값, 새 수업의 기본 교시
// 출력값: 없음
// 기능: 새 수업 또는 기존 수업의 값을 수업 편집 상태에 준비한다.
function openClassEditor(classItem = null, defaultPeriod = 1) {
  const afterSchool = state.periodTimes.find((item) => item.isAfterSchool) ?? defaultAfterSchoolPeriod;
  const fixedTime = classItem?.fixedTime;
  state.editingClassId = classItem?.id ?? null;
  state.classFormError = "";
  state.classDraft = {
    day: classItem?.day ?? state.selectedWeekday,
    period: String(classItem?.period ?? defaultPeriod),
    title: classItem?.title ?? "",
    teacher: classItem?.teacher ?? "",
    room: classItem?.room ?? "",
    fixedTimeEnabled: Boolean(fixedTime),
    fixedStart: fixedTime?.start ?? afterSchool.start,
    fixedEnd: fixedTime?.end ?? afterSchool.end,
  };
  state.classEditorOpen = true;
}

// 입력값: 과목 이름
// 출력값: 공백과 대소문자를 정리한 과목 이름
// 기능: 같은 과목을 찾을 때 사용할 비교 기준을 만든다.
function normalizeSubjectTitle(title) {
  return title.trim().replace(/\s+/g, " ").toLocaleLowerCase("ko-KR");
}

// 입력값: 없음
// 출력값: 수업 편집 바텀시트 HTML 문자열
// 기능: 과목명, 교시, 교사와 교실을 입력해 수업을 추가하거나 수정한다.
function renderClassEditor() {
  if (!state.classEditorOpen) return "";
  const afterSchool = Number(state.classDraft.period) === defaultAfterSchoolPeriod.period;
  const fixed = afterSchool && state.classDraft.fixedTimeEnabled;

  return `
    <div class="sheet-scrim" data-action="close-class-editor"></div>
    <section class="bottom-sheet class-editor-sheet" aria-modal="true" role="dialog">
      <div class="sheet-handle"></div>
      <div class="sheet-title-row"><h2>${state.editingClassId ? "수업 수정" : "수업 추가"}</h2><button type="button" data-action="close-class-editor" aria-label="닫기">${icon("close")}</button></div>
      <form class="class-form" data-form="class" novalidate>
        ${state.classFormError ? `<p class="class-form-error" role="alert">${escapeAttribute(state.classFormError)}</p>` : ""}
        <label class="compact-field"><span>과목명</span><input name="title" value="${escapeAttribute(state.classDraft.title)}" placeholder="과목명을 입력해 주세요" /></label>
        <div class="field-pair">
          <label class="compact-field"><span>요일</span><select name="day">${timetableWeekdays.map((day) => `<option ${day === state.classDraft.day ? "selected" : ""}>${day}</option>`).join("")}</select></label>
          <label class="compact-field"><span>교시</span><select name="period">${state.periodTimes.map(({ period, label }) => `<option value="${period}" ${String(period) === state.classDraft.period ? "selected" : ""}>${label || `${period}교시`}</option>`).join("")}</select></label>
        </div>
        <div class="class-fixed-time" ${afterSchool ? "" : "hidden"}>
          <label class="class-fixed-toggle"><input type="checkbox" name="fixedTimeEnabled" ${state.classDraft.fixedTimeEnabled ? "checked" : ""} /> <span>이 방과후 일정을 고정시간으로 설정할까요?</span></label>
          <p class="class-time-hint">${fixed ? "이 수업은 아래 시간에 매주 표시돼요." : "기본 방과후 시간을 사용해요."}</p>
          <fieldset class="field-pair class-fixed-fields" ${fixed ? "" : "hidden disabled"}>
            <legend class="sr-only">고정 시간</legend>
            <label class="compact-field"><span>시작 시간</span><input type="time" name="fixedStart" value="${escapeAttribute(state.classDraft.fixedStart)}" /></label>
            <label class="compact-field"><span>종료 시간</span><input type="time" name="fixedEnd" value="${escapeAttribute(state.classDraft.fixedEnd)}" /></label>
          </fieldset>
        </div>
        <div class="field-pair">
          <label class="compact-field"><span>선생님</span><input name="teacher" value="${escapeAttribute(state.classDraft.teacher)}" placeholder="선생님" /></label>
          <label class="compact-field"><span>교실</span><input name="room" value="${escapeAttribute(state.classDraft.room)}" placeholder="교실" /></label>
        </div>
        <div class="class-form-actions">
          ${state.editingClassId ? `<button class="secondary-button delete-class-button" type="button" data-action="delete-class" data-class-id="${state.editingClassId}">삭제</button>` : ""}
          <button class="primary-button" type="submit">저장</button>
        </div>
      </form>
    </section>`;
}

// 입력값: 시간표에 저장한 수업
// 출력값: 수업의 시작·종료 시간
// 기능: 방과후 수업의 고정시간을 우선하고 일반 수업은 교시 시간을 사용한다.
function getClassTime(classItem) {
  if (classItem.period === defaultAfterSchoolPeriod.period && classItem.fixedTime) return classItem.fixedTime;
  return state.periodTimes.find((entry) => entry.period === classItem.period);
}

// 입력값: 교시 번호
// 출력값: 교시 또는 방과후 표시 문자열
// 기능: 시간표와 설정 목록에서 같은 교시 이름을 사용한다.
function getTimetablePeriodLabel(period) {
  const periodItem = state.periodTimes.find((item) => item.period === period);
  return periodItem?.label || `${period}교시`;
}

// 입력값: 교시 정보와 기기 기준 오늘의 평일 요일
// 출력값: 한 교시의 시간 및 월~금 수업 셀 HTML 문자열
// 기능: 정규 교시의 요일별 과목과 빈 칸을 표시한다.
function renderTimetablePeriodRow(periodItem, todayWeekday) {
  const { period, start, label } = periodItem;
  const periodLabel = label || `${period}교시`;
  const compactLabel = label || String(period);
  const cells = timetableWeekdays.map((day) => {
    const classItem = state.timetable.find((item) => item.day === day && item.period === period);
    const todayClass = day === todayWeekday ? " is-today" : "";
    if (!classItem) {
      return `<button class="timetable-cell is-empty${todayClass}" type="button" data-action="add-class-for-slot" data-day="${day}" data-period="${period}" aria-label="${day}요일 ${periodLabel} 수업 추가">${icon("plus")}</button>`;
    }
    return `<button class="timetable-cell${todayClass}" type="button" data-action="edit-class" data-class-id="${classItem.id}" data-day="${day}"><strong>${escapeAttribute(classItem.title)}</strong>${classItem.room ? `<small>${escapeAttribute(classItem.room)}</small>` : ""}</button>`;
  }).join("");
  const lunch = period === 4 ? `<div class="timetable-lunch">점심시간 ${state.lunchTime.start} – ${state.lunchTime.end}</div>` : "";
  return `<div class="timetable-time" aria-label="${periodLabel}"><strong>${compactLabel}</strong><small>${start}</small></div>${cells}${lunch}`;
}

// 입력값: 기기 기준 오늘의 평일 요일
// 출력값: 선택한 요일의 방과후 수업 목록
// 기능: 같은 요일의 여러 방과후 수업을 시간순으로 표시하고 각각 편집할 수 있게 한다.
function renderAfterSchool(todayWeekday) {
  const day = state.selectedWeekday;
  const period = defaultAfterSchoolPeriod.period;
  const classes = state.timetable.filter((item) => item.day === day && item.period === period)
    .sort((first, second) => (getClassTime(first)?.start ?? "").localeCompare(getClassTime(second)?.start ?? ""));
  return `
    <section class="after-school-panel" aria-label="방과후 수업">
      <h2>방과후</h2>
      <div class="after-school-days" role="group" aria-label="방과후 수업 요일">
        ${renderWeekdayButtons({ todayWeekday })}
      </div>
      ${classes.length ? `<div class="after-school-list">${classes.map((item) => {
        const { start, end } = getClassTime(item) ?? defaultAfterSchoolPeriod;
        return `<button class="after-school-card${day === todayWeekday ? " is-today" : ""}" type="button" data-action="edit-class" data-class-id="${item.id}"><span><strong>${escapeAttribute(item.title)}</strong><small>${escapeAttribute(start)}–${escapeAttribute(end)}${item.room ? ` · ${escapeAttribute(item.room)}` : ""}</small></span>${item.fixedTime ? '<span class="fixed-time-badge">고정</span>' : ""}</button>`;
      }).join("")}</div>` : `<p class="after-school-empty">${day}요일 방과후 수업이 없어요.</p>`}
      <button class="secondary-button after-school-add" type="button" data-action="add-class-for-slot" data-day="${day}" data-period="${period}">${icon("plus")} 방과후 수업 추가</button>
    </section>`;
}

// 입력값: 버튼 클래스와 오늘 표시를 붙일 요일
// 출력값: 월~금 선택 버튼 HTML 문자열
// 기능: 선택한 요일과 오늘의 요일을 구분해 표시한다.
function renderWeekdayButtons({ className = "", todayWeekday } = {}) {
  return timetableWeekdays.map((day) => `<button class="${className}" type="button" data-action="select-weekday" data-day="${day}" aria-pressed="${day === state.selectedWeekday}" aria-label="${day}요일"${day === todayWeekday ? ' aria-current="date"' : ""}>${day}</button>`).join("");
}

// 입력값: 시간표를 처음 만드는 상태인지 여부와 오늘의 평일 요일
// 출력값: 월요일부터 금요일까지의 전체 시간표 격자 HTML 문자열
// 기능: 요일과 수업을 같은 열에 놓고 빈 시간표에서는 요일만 표시한다.
function renderTimetableClasses(isEmpty, todayWeekday) {
  const periods = state.periodTimes.filter(({ isAfterSchool }) => !isAfterSchool);
  const regularRows = isEmpty ? "" : periods.map((period) => renderTimetablePeriodRow(period, todayWeekday)).join("");
  return `<div class="timetable-grid ${periods.length > 6 ? "has-extra-periods" : ""}"><span class="timetable-corner" aria-hidden="true"></span>${renderWeekdayButtons({ className: "timetable-weekday", todayWeekday })}${regularRows}</div>`;
}

// 입력값: 없음
// 출력값: 내 시간표 화면 HTML 문자열
// 기능: 학급의 월~금 전체 시간표와 시간표 편집 진입 기능을 표시한다.
function renderTimetable() {
  const isEmpty = !state.timetable.length;
  const todayWeekday = timetableWeekdays[new Date().getDay() - 1];
  const menuOpen = state.addMenuOpen;
  const school = [state.profile.school, state.profile.grade].filter(Boolean).join(" · ");
  return `
    <section class="screen timetable-screen">
      <header class="timetable-header">
        <div><h1>내 시간표</h1><p>${school ? `${escapeAttribute(school)} · ` : ""}월~금</p></div>
        <button type="button" data-action="open-timetable-settings">${icon("pencil")}편집</button>
      </header>
      <div class="timetable-grid-wrap">
        ${state.timetableImportNotice ? `<p class="timetable-import-notice" role="status">${escapeAttribute(state.timetableImportNotice)}</p>` : ""}
        ${renderTimetableClasses(isEmpty, todayWeekday)}
        ${isEmpty ? `<section class="timetable-empty">
          ${icon("timetable")}
          <strong>등록된 수업이 없어요</strong>
          <p>교시 시간을 정하고 과목을 넣어 주세요</p>
          <button class="primary-button" type="button" data-action="open-timetable-settings">시간표 만들기</button>
          <button class="timetable-photo-button" type="button" data-action="open-timetable-import">${icon("image")}사진으로 시간표 가져오기</button>
        </section>` : renderAfterSchool(todayWeekday)}
      </div>
      <div ${menuOpen || state.classEditorOpen ? "inert" : ""}>${renderBottomNav("timetable")}</div>
      ${menuOpen ? '<div class="sheet-scrim home-menu-shade" data-action="toggle-add-menu"></div>' : ""}
      ${state.classEditorOpen ? "" : `<div class="home-add-menu timetable-add-menu">
        <div class="home-add-options" id="timetable-add-options" role="group" aria-label="수업 추가 방법" ${menuOpen ? "" : "hidden"}>
          <button type="button" data-action="open-timetable-import">${icon("image")}사진으로 추가</button>
          <button type="button" data-action="add-class">${icon("pencil")}직접 입력</button>
        </div>
        <button class="home-add-button" type="button" data-action="toggle-add-menu" aria-label="${menuOpen ? "수업 추가 메뉴 닫기" : "수업 추가"}" aria-controls="timetable-add-options" aria-expanded="${menuOpen}">${icon(menuOpen ? "close" : "plus")}</button>
      </div>`}
      ${renderClassEditor()}
    </section>`;
}

// 입력값: 수업의 요일, 교시와 과목명
// 출력값: 사진 가져오기에서 중복을 확인할 키
// 기능: 방과후에는 같은 요일에 여러 과목을 가져올 수 있게 과목명까지 비교한다.
function getTimetableSlotKey({ day, period, title }) {
  const slot = `${day}:${period}`;
  return period === defaultAfterSchoolPeriod.period ? `${slot}:${normalizeSubjectTitle(title)}` : slot;
}

// 입력값: 없음
// 출력값: 사진 가져오기에서 고를 수 있는 교시 목록
// 기능: 서버가 읽은 교시 시간이 있으면 그 시간을 덮어쓰고, 방과후 교시와 읽지 않은 교시는 기존 값을 유지한다.
function getImportPeriodTimes() {
  const incoming = state.timetableImport?.extracted?.periodTimes;
  if (!incoming?.length) return state.periodTimes;
  const merged = new Map(state.periodTimes.map((item) => [item.period, item]));
  for (const { period, start, end } of incoming) {
    if (period !== defaultAfterSchoolPeriod.period) merged.set(period, { ...merged.get(period), period, start, end });
  }
  return [...merged.values()].sort((first, second) => first.period - second.period);
}

// 입력값: 수업 후보
// 출력값: 해당 칸의 기존 과목 안내
// 기능: 사진에서 읽은 수업이 기존 수업과 겹치는지 보여 준다.
function getImportSlotNote(candidate) {
  const slot = getTimetableSlotKey(candidate);
  const existing = state.timetable.find((item) => getTimetableSlotKey(item) === slot);
  return existing ? `현재 과목 · ${existing.title}` : "";
}

// 입력값: 사진에서 읽은 수업 후보와 목록 번호
// 출력값: 확인할 수업 입력칸 HTML
// 기능: 과목, 요일, 교시를 바로 고치고 저장할 항목을 선택하게 한다.
function renderTimetableImportRow(candidate, index) {
  const field = (name) => `data-import-index="${index}" data-import-field="${name}"`;
  const slotNote = getImportSlotNote(candidate);
  return `
    <fieldset class="timetable-import-row">
      <legend class="sr-only">수업 ${index + 1}</legend>
      <div class="timetable-import-row-heading">
        <label><input type="checkbox" ${field("included")} ${candidate.included ? "checked" : ""} /> 저장 선택</label>
        ${candidate.needsReview ? '<span class="timetable-review-badge">확인 필요</span>' : ""}
        <button type="button" data-action="remove-import-class" data-index="${index}" aria-label="수업 ${index + 1} 빼기">${icon("close")}</button>
      </div>
      <label class="compact-field"><span>과목명</span><input type="text" ${field("title")} value="${escapeAttribute(candidate.title)}" placeholder="과목명을 입력해 주세요" /></label>
      <div class="field-pair">
        <label class="compact-field"><span>요일</span><select ${field("day")}><option value="">선택</option>${timetableWeekdays.map((day) => `<option value="${day}" ${candidate.day === day ? "selected" : ""}>${day}요일</option>`).join("")}</select></label>
        <label class="compact-field"><span>교시</span><select ${field("period")}><option value="">선택</option>${getImportPeriodTimes().map(({ period }) => `<option value="${period}" ${candidate.period === period ? "selected" : ""}>${getTimetablePeriodLabel(period)}</option>`).join("")}</select></label>
      </div>
      <p class="timetable-import-slot-note" ${slotNote ? "" : "hidden"}>${escapeAttribute(slotNote)}</p>
    </fieldset>`;
}

// 입력값: 없음
// 출력값: 시간표 사진 선택, 분석, 결과 확인 화면
// 기능: 원본을 보며 수업 후보를 검토한 후 시간표에 넣을 수 있게 한다.
function renderTimetableImport() {
  const draft = state.timetableImport;
  const reviewing = draft.stage === "review";
  const reading = draft.stage === "reading";
  const selectedCount = draft.candidates.filter(({ included }) => included).length;
  const image = draft.previewUrl ? `<img src="${escapeAttribute(draft.previewUrl)}" alt="선택한 시간표 원본" />` : "";
  const photoButtons = `<div class="notice-upload-actions">
    <button class="secondary-button" type="button" data-action="choose-timetable-photo">${icon("image")}${image ? "다른 사진" : "사진 선택"}</button>
    <button class="secondary-button" type="button" data-action="take-timetable-photo">${icon("camera")}촬영하기</button>
  </div>`;
  const preview = image
    ? `<div class="preview-image-wrap">${image}</div><p class="timetable-photo-filename">${escapeAttribute(draft.fileName)}</p>${photoButtons}`
    : `<section class="upload-dropzone notice-box timetable-photo-box">
        <span class="upload-icon">${icon("timetable")}</span>
        <strong>시간표 사진을 올려 주세요</strong>
        <p>월~금과 교시가 모두 보이는 사진을 골라 주세요.</p>
        ${photoButtons}
      </section>`;

  return `
    <section class="screen timetable-import-screen">
      <header class="board-page-header notice-upload-header">
        <button type="button" data-action="close-timetable-import" aria-label="시간표로 돌아가기">${icon("back")}</button>
        <h1>${draft.returnView === "my" ? "시간표 다시 등록하기" : "시간표 사진 가져오기"}</h1><span></span>
      </header>
      <form class="timetable-import-form" data-form="timetable-import" novalidate>
        <div class="notice-upload-content timetable-import-content">
          ${reviewing ? `
            <h2>수업을 확인해 주세요</h2>
            ${draft.candidates.length ? "<p>요일·교시·과목명을 확인하고 저장할 수업을 골라 주세요.</p>" : "<p>읽은 수업이 없어요. 요일과 교시가 잘 보이는 사진을 다시 올리거나 과목을 직접 입력해 주세요.</p>"}
            ${draft.warnings?.length ? `<ul class="timetable-import-warnings">${draft.warnings.map((warning) => `<li><span class="timetable-review-badge">확인 필요</span> ${escapeAttribute(warning)}</li>`).join("")}</ul>` : ""}
            ${image ? `<details class="timetable-source"><summary>원본 사진 보기</summary><div class="preview-image-wrap">${image}</div></details>` : ""}
            ${photoButtons}
            ${draft.candidates.length ? `
              <label class="timetable-import-replace">
                <input type="checkbox" data-import-field="replaceExisting" ${draft.replaceExisting ? "checked" : ""} />
                <span>겹치는 칸의 기존 과목 바꾸기<small>선택을 끄면 이미 수업이 있는 칸은 건너뛰어요.</small></span>
              </label>` : ""}
            <div class="timetable-import-rows">${draft.candidates.map(renderTimetableImportRow).join("")}</div>
            <button class="secondary-button timetable-review-add" type="button" data-action="add-import-class">${icon("plus")}과목 더 입력하기</button>`
            : reading ? `<div class="timetable-reading" role="status">
                ${api ? "<h2>시간표를 읽는 중이에요</h2><p>사진 크기에 따라 1분 가까이 걸릴 수 있어요.</p>" : '<h2>시간표를 읽고 있어요</h2><p data-ocr-status>글자 인식 모델을 준비하고 있어요.</p>'}
                <progress max="100" aria-label="사진 인식 진행 상태"></progress>
              </div>
              <div class="preview-image-wrap">${image}</div>`
            : preview}
          ${!reviewing && !reading && !image ? '<p class="notice-upload-note">JPG, PNG · 최대 10MB</p>' : ""}
          <input type="file" id="timetable-photo" class="sr-only" accept="image/jpeg,image/png" tabindex="-1" aria-hidden="true" />
          <input type="file" id="timetable-camera-photo" class="sr-only" accept="image/jpeg,image/png" capture="environment" tabindex="-1" aria-hidden="true" />
        </div>
        <div class="notice-upload-footer timetable-import-footer">
          <p class="timetable-import-error" role="alert" ${draft.error || draft.failure ? "" : "hidden"}>${escapeAttribute(draft.error || draft.failure?.message || "")}</p>
          ${reviewing ? `<button class="primary-button" type="submit" ${selectedCount ? "" : "disabled"}>${selectedCount ? `${selectedCount}개 수업 저장하기` : "수업 저장하기"}</button>`
            : reading ? '<button class="secondary-button" type="button" data-action="cancel-timetable-reading">분석 취소</button>'
            : draft.failure?.code === "AI_DAILY_LIMIT_REACHED" ? '<button class="primary-button" type="button" data-action="manual-timetable-entry">직접 입력</button>'
            : draft.failure ? `<div class="notice-upload-actions"><button class="secondary-button" type="button" data-action="manual-timetable-entry">직접 입력</button><button class="primary-button" type="button" data-action="analyze-timetable-photo">다시 시도</button></div>`
            : `<button class="primary-button" type="button" data-action="analyze-timetable-photo" ${image ? "" : "disabled"}>사진 읽기</button>`}
        </div>
      </form>
    </section>`;
}

// 입력값: 사진 가져오기 입력 요소
// 출력값: 없음
// 기능: 편집 중인 수업과 겹치는 과목 안내를 초점을 유지하며 갱신한다.
function updateTimetableImportInput(input) {
  const draft = state.timetableImport;
  const { importField: field, importIndex } = input.dataset;
  if (field === "replaceExisting") {
    draft.replaceExisting = input.checked;
  } else {
    const candidate = draft.candidates[Number(importIndex)];
    if (!candidate || !["included", "title", "day", "period"].includes(field)) return;
    candidate[field] = field === "included" ? input.checked : field === "period" ? Number(input.value) : input.value;
    if (field === "day" || field === "period" || (field === "title" && candidate.period === defaultAfterSchoolPeriod.period)) {
      const note = input.closest(".timetable-import-row").querySelector(".timetable-import-slot-note");
      note.textContent = getImportSlotNote(candidate);
      note.hidden = !note.textContent;
    }
  }
  const selectedCount = draft.candidates.filter(({ included }) => included).length;
  const button = app.querySelector('[data-form="timetable-import"] [type="submit"]');
  button.disabled = !selectedCount;
  button.textContent = selectedCount ? `${selectedCount}개 수업 저장하기` : "수업 저장하기";
  draft.error = "";
  app.querySelector(".timetable-import-error").hidden = true;
}

// 입력값: 사용자가 선택한 사진 파일
// 출력값: 없음
// 기능: 파일을 검증하고 검토용 원본을 새로 표시한다.
function selectTimetablePhoto(file) {
  const draft = state.timetableImport;
  if (!draft || draft.stage === "reading") return;
  draft.error = getImageFileError(file);
  if (!draft.error) {
    if (draft.previewUrl) URL.revokeObjectURL(draft.previewUrl);
    draft.previewUrl = URL.createObjectURL(file);
    draft.fileName = file.name;
    draft.file = file;
    draft.failure = null;
    draft.warnings = [];
    draft.extracted = null;
    draft.candidates = [];
    draft.replaceExisting = false;
    draft.stage = "preview";
  }
  renderApp();
}

// 입력값: 없음
// 출력값: 없음
// 기능: 로컬 사진을 읽어 검토 단계로 보내고 취소된 분석 결과는 폐기한다.
async function readTimetablePhoto() {
  const draft = state.timetableImport;
  if (!draft.previewUrl || draft.stage === "reading") return;
  if (api) {
    await readTimetablePhotoFromServer(draft);
    return;
  }
  const controller = new AbortController();
  draft.controller = controller;
  draft.stage = "reading";
  draft.error = "";
  renderApp();

  try {
    const { recognizeTimetablePhoto } = await import("./timetable-ocr.js");
    if (controller.signal.aborted) return;
    const candidates = await recognizeTimetablePhoto(draft.previewUrl, state.periodTimes, {
      signal: controller.signal,
      onProgress: ({ status, progress }) => {
        if (controller.signal.aborted) return;
        const recognizing = status === "recognizing text";
        const message = recognizing ? "사진 속 요일과 과목을 읽고 있어요." : "글자 인식 모델을 준비하고 있어요.";
        const statusText = app.querySelector("[data-ocr-status]");
        if (statusText && statusText.textContent !== message) statusText.textContent = message;
        const bar = app.querySelector(".timetable-reading progress");
        if (recognizing && bar) bar.value = Math.round(progress * 100);
      },
    });
    if (controller.signal.aborted) return;
    draft.candidates = candidates.map((candidate) => ({ ...candidate, included: !candidate.needsReview }));
    draft.stage = "review";
  } catch {
    if (controller.signal.aborted) return;
    draft.stage = "preview";
    draft.error = "사진을 읽지 못했어요. 파일과 인터넷 연결을 확인하고 다시 시도해 주세요.";
  } finally {
    if (draft.controller === controller) draft.controller = null;
    if (!controller.signal.aborted) renderApp();
  }
}

// 입력값: 시간표 사진 가져오기 상태
// 출력값: 없음
// 기능: 시간표 사진을 서버에 보내 읽은 결과를 검토 단계로 보낸다. 90초가 넘으면 시간 초과 안내를 보이고, 취소하거나 늦게 온 응답은 버린다.
async function readTimetablePhotoFromServer(draft) {
  const run = { aborted: false, timedOut: false, abort() { this.aborted = true; } };
  draft.controller = run;
  draft.stage = "reading";
  draft.error = "";
  draft.failure = null;
  renderApp();
  let timerId;
  const timeout = new Promise((resolve) => {
    timerId = window.setTimeout(() => resolve("timeout"), window.PLANIT_EXTRACT_TIMEOUT_MS ?? 90000);
  });
  try {
    const result = await Promise.race([api.extractTimetable(draft.file), timeout]);
    if (run.aborted) return;
    if (result === "timeout") {
      run.aborted = true;
      run.timedOut = true;
      draft.stage = "preview";
      draft.failure = { code: "TIMEOUT", message: "시간이 오래 걸리고 있어요. 다시 시도해 주세요." };
      return;
    }
    const extracted = planitApi.mappers.timetableExtractFromServer(result);
    draft.extracted = extracted;
    draft.warnings = extracted.warnings;
    draft.candidates = extracted.candidates.map((candidate) => ({ ...candidate, included: !candidate.needsReview }));
    draft.replaceExisting = false;
    draft.stage = "review";
  } catch (error) {
    if (run.aborted || error.code === "UNAUTHORIZED") return;
    draft.stage = "preview";
    draft.failure = { code: error.code, message: planitApi.getErrorMessage(error) };
  } finally {
    window.clearTimeout?.(timerId);
    if (draft.controller === run) draft.controller = null;
    if ((run.timedOut || !run.aborted) && state.timetableImport === draft) renderApp();
  }
}

// 입력값: 서버가 읽은 시간표 결과(없을 수 있음)
// 출력값: 없음
// 기능: 읽은 교시·점심·조회/청소/종례 시간을 반영한다. 읽지 못한(null) 값은 기존 설정을 유지한다.
function applyExtractedTimes(extracted) {
  if (!extracted) return;
  state.periodTimes = getImportPeriodTimes();
  if (extracted.lunchTime) state.lunchTime = { ...extracted.lunchTime };
  for (const [key, value] of Object.entries(extracted.routineTimes ?? {})) {
    if (value && state.routineTimes[key]) state.routineTimes[key] = { ...state.routineTimes[key], ...value, label: value.label || state.routineTimes[key].label };
  }
}

// 입력값: 없음
// 출력값: 수업 저장 여부
// 기능: 선택한 수업을 검증해 빈 칸에 추가하고 명시적으로 허용된 경우만 기존 수업을 교체한다.
function saveTimetableImport() {
  const draft = state.timetableImport;
  const selected = draft.candidates.filter(({ included }) => included);
  const periods = new Set(getImportPeriodTimes().map(({ period }) => period));
  const slots = new Map();
  if (!selected.length || selected.some(({ title, day, period }) => !title.trim() || !timetableWeekdays.includes(day) || !periods.has(period))) {
    draft.error = "저장할 수업의 과목명, 요일, 교시를 모두 입력해 주세요.";
    return false;
  }
  for (const candidate of selected) slots.set(getTimetableSlotKey(candidate), candidate);
  if (slots.size !== selected.length) {
    draft.error = "같은 교시 또는 방과후 과목이 두 번 선택됐어요. 겹친 입력을 확인해 주세요.";
    return false;
  }

  const occupied = new Map();
  for (const item of state.timetable) {
    const key = getTimetableSlotKey(item);
    if (!occupied.has(key)) occupied.set(key, item);
  }
  const replacements = new Map();
  const additions = [];
  let nextId = Math.max(Date.now(), ...state.timetable.map(({ id }) => Number(id) + 1));
  let overlaps = 0;
  for (const [key, candidate] of slots) {
    const existing = occupied.get(key);
    const title = candidate.title.trim();
    const subject = normalizeSubjectTitle(title);
    if (existing && normalizeSubjectTitle(existing.title) === subject) continue;
    if (existing && !draft.replaceExisting) {
      overlaps += 1;
      continue;
    }
    const classItem = { id: existing?.id ?? nextId++, day: candidate.day, period: candidate.period, title, teacher: candidate.teacher ?? "", room: candidate.room ?? "" };
    if (existing) replacements.set(existing.id, classItem);
    else additions.push(classItem);
  }

  const savedCount = replacements.size + additions.length;
  if (!savedCount) {
    draft.error = overlaps ? "선택한 칸에 이미 다른 수업이 있어요. 기존 과목을 바꾸거나 빈 칸을 골라 주세요." : "선택한 수업이 이미 시간표에 있어요.";
    return false;
  }
  state.timetable = state.timetable.map((item) => replacements.get(item.id) ?? item).concat(additions);
  applyExtractedTimes(draft.extracted);
  const afterSchool = additions.find(({ period }) => period === defaultAfterSchoolPeriod.period);
  if (afterSchool) state.selectedWeekday = afterSchool.day;
  state.timetableImportNotice = `${savedCount}개 수업을 반영했어요.${overlaps ? ` 기존 수업이 있는 ${overlaps}개 칸은 건너뛰었어요.` : ""}`;
  if (draft.previewUrl) URL.revokeObjectURL(draft.previewUrl);
  state.timetableImport = null;
  state.currentView = "timetable";
  return true;
}

// 입력값: 사진 가져오기 버튼의 동작과 데이터
// 출력값: 없음
// 기능: 파일 선택, 분석 취소, 검토 목록 편집과 뒤로 가기를 처리한다.
function handleTimetableImportClick(action, dataset) {
  const draft = state.timetableImport;
  if (action === "choose-timetable-photo" || action === "take-timetable-photo") {
    app.querySelector(action === "choose-timetable-photo" ? "#timetable-photo" : "#timetable-camera-photo").click();
    return;
  }
  if (action === "analyze-timetable-photo") {
    void readTimetablePhoto();
    return;
  }
  if (action === "cancel-timetable-reading") {
    draft.controller?.abort();
    draft.stage = "preview";
  }
  if (action === "manual-timetable-entry") {
    draft.failure = null;
    draft.error = "";
    draft.candidates = [];
    draft.stage = "review";
  }
  if (action === "close-timetable-import") {
    draft.controller?.abort();
    if (draft.previewUrl) URL.revokeObjectURL(draft.previewUrl);
    state.timetableImport = null;
    state.currentView = draft.returnView;
  }
  const scrollTop = action === "remove-import-class" ? app.querySelector(".timetable-import-content").scrollTop : 0;
  if (action === "add-import-class") {
    draft.candidates.push({ title: "", day: "", period: 0, included: true, needsReview: false });
    draft.error = "";
  }
  if (action === "remove-import-class") {
    draft.candidates.splice(Number(dataset.index), 1);
    draft.error = "";
  }
  renderApp();
  if (action === "add-import-class") {
    app.querySelector('.timetable-import-row:last-child input[type="text"]')?.focus();
  }
  if (action === "remove-import-class") {
    app.querySelector(".timetable-import-content").scrollTop = scrollTop;
  }
}

// 입력값: 없음
// 출력값: 요일별 과목 설정 HTML 문자열
// 기능: 등록한 수업을 요일별로 확인하고 수정·삭제할 수 있게 표시한다.
function renderSubjectSettings() {
  const day = state.selectedWeekday;
  const classes = state.timetable.filter((item) => item.day === day)
    .sort((first, second) => first.period - second.period || (getClassTime(first)?.start ?? "").localeCompare(getClassTime(second)?.start ?? ""));
  return `<div class="settings-content">
    <div class="settings-weekdays" role="group" aria-label="수업 요일">${renderWeekdayButtons()}</div>
    <section class="settings-day" aria-label="${day}요일 수업">
      ${classes.length ? classes.map((item) => {
        const time = getClassTime(item);
        const place = [item.room, item.teacher].filter(Boolean).join(" · ");
        return `<button class="settings-class" type="button" data-action="edit-class" data-class-id="${item.id}">
          <span><b>${getTimetablePeriodLabel(item.period)}</b>${time ? `<small>${time.start} – ${time.end}</small>` : ""}</span>
          <span><strong>${escapeAttribute(item.title)}</strong>${place ? `<small>${escapeAttribute(place)}</small>` : ""}</span>${icon("chevron")}
        </button>`;
      }).join("") : '<p class="settings-empty">등록된 수업이 없어요</p>'}
      <button class="dashed-action" type="button" data-action="add-class-for-day" data-day="${day}">${icon("plus")}수업 추가</button>
    </section>
  </div>`;
}

// 입력값: 없음
// 출력값: 없음
// 기능: 저장된 교시·점심시간을 사용자가 수정할 임시 상태로 복사한다.
function prepareTimetableTimeDraft() {
  state.timetableTimeDraft = {
    periods: state.periodTimes.map((period) => ({ ...period })),
    lunch: { ...state.lunchTime },
    routines: Object.fromEntries(Object.entries(state.routineTimes).map(([key, routine]) => [key, { ...routine }])),
  };
  state.timetableTimeError = "";
}

// 입력값: 교시 및 점심시간 임시 설정
// 출력값: 모든 종료 시간이 시작 시간보다 늦은지 여부
// 기능: 잘못된 시간 범위가 시간표에 적용되지 않도록 검증한다.
function isTimetableTimeDraftValid(draft) {
  const validRoutines = Object.values(draft.routines).every((routine) => !routine.end || routine.start < routine.end);
  return draft.periods.every((period) => period.start < period.end) && draft.lunch.start < draft.lunch.end && validRoutines;
}

// 입력값: 생활 일정 키와 시간 정보
// 출력값: 조회·청소·종례 시간 설정 행 HTML 문자열
// 기능: 정규 교시 외 학교 일과도 직접 설정할 수 있는 입력 행을 만든다.
function renderRoutineSettingRow(key, routine) {
  const optionalLabel = key === "homeroom" ? "(선택)" : "";
  return `<div class="period-setting-row routine-setting-row"><strong>${routine.label}</strong><label><span>시작</span><input type="time" data-time-kind="routine" data-routine="${key}" data-time-field="start" value="${routine.start}" /></label><i>—</i><label><span>종료${optionalLabel}</span><input type="time" data-time-kind="routine" data-routine="${key}" data-time-field="end" value="${routine.end}" /></label></div>`;
}

// 입력값: 없음
// 출력값: 교시 시간 설정 HTML 문자열
// 기능: 조회, 각 교시, 점심, 청소, 종례와 방과후 시간을 직접 입력하고 시간표에 적용하게 한다.
function renderPeriodSettings() {
  const draft = state.timetableTimeDraft ?? { periods: state.periodTimes, lunch: state.lunchTime, routines: state.routineTimes };
  const lunchRow = `<div class="period-setting-row lunch-setting-row"><strong>점심</strong><label><span>시작</span><input type="time" data-time-kind="lunch" data-time-field="start" value="${draft.lunch.start}" /></label><i>—</i><label><span>종료</span><input type="time" data-time-kind="lunch" data-time-field="end" value="${draft.lunch.end}" /></label></div>`;
  const regularPeriodRows = draft.periods.filter((period) => !period.isAfterSchool).map(({ period, start, end, label }) => `<div class="period-setting-row"><strong>${label || `${period}교시`}</strong><label><span>시작</span><input type="time" data-time-kind="period" data-period="${period}" data-time-field="start" value="${start}" /></label><i>—</i><label><span>종료</span><input type="time" data-time-kind="period" data-period="${period}" data-time-field="end" value="${end}" /></label></div>${period === 4 ? lunchRow : ""}`).join("");
  const afterSchoolRows = draft.periods.filter((period) => period.isAfterSchool).map(({ period, start, end, label }) => `<div class="period-setting-row after-school-setting-row"><strong>${label || "방과후"}</strong><label><span>시작</span><input type="time" data-time-kind="period" data-period="${period}" data-time-field="start" value="${start}" /></label><i>—</i><label><span>종료</span><input type="time" data-time-kind="period" data-period="${period}" data-time-field="end" value="${end}" /></label></div>`).join("");
  return `<div class="settings-content period-settings"><p class="time-settings-caption">교시마다 시작·종료 시간을 정해요.</p>
    ${state.timetableTimeError ? `<p class="time-settings-error" role="alert">${icon("warning")}${state.timetableTimeError}</p>` : ""}
    ${regularPeriodRows}${afterSchoolRows}
    <details class="routine-settings"><summary>조회·청소·종례 시간</summary>
      ${renderRoutineSettingRow("morning", draft.routines.morning)}${renderRoutineSettingRow("cleaning", draft.routines.cleaning)}${renderRoutineSettingRow("homeroom", draft.routines.homeroom)}
    </details></div>`;
}

// 입력값: 없음
// 출력값: 시간표 설정 화면 HTML 문자열
// 기능: 요일별 과목과 교시 시간을 나누어 관리한다.
function renderTimetableSettings() {
  return `
    <section class="screen settings-screen timetable-settings-screen">
      <header class="board-page-header notice-upload-header"><button type="button" data-action="navigate" data-view="timetable" aria-label="시간표로 돌아가기">${icon("back")}</button><h1>시간표 설정</h1><button class="header-text-button" type="button" data-action="apply-timetable-times">저장</button></header>
      <div class="segment-control" role="group" aria-label="시간표 설정">
        ${[["periods", "교시 시간"], ["subjects", "요일별 과목"]].map(([tab, label]) => `<button class="${state.timetableSettingsTab === tab ? "is-active" : ""}" type="button" data-action="set-timetable-tab" data-tab="${tab}" aria-pressed="${state.timetableSettingsTab === tab}">${label}</button>`).join("")}
      </div>
      ${state.timetableSettingsTab === "subjects" ? renderSubjectSettings() : renderPeriodSettings()}
      ${renderClassEditor()}
    </section>`;
}

// 입력값: 연도, 월, 일
// 출력값: YYYY-MM-DD 형식의 날짜 문자열
// 기능: 캘린더 셀과 일정 데이터가 공통으로 사용할 날짜 키를 만든다.
function toDateKey(year, month, day) {
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

// 입력값: 일정의 YYYY-MM-DD 날짜 문자열
// 출력값: 실제 달력에 존재하는 날짜인지 여부
// 기능: 직접 입력과 사진 분석 후보에 같은 날짜 검증을 적용한다.
function isValidDateKey(dateKey) {
  if (!/^\d{4}-\d{2}-\d{2}$/u.test(dateKey)) return false;
  const [year, month, day] = dateKey.split("-").map(Number);
  const date = new Date(year, month - 1, day, 12);
  return toDateKey(date.getFullYear(), date.getMonth() + 1, date.getDate()) === dateKey;
}

// 입력값: YYYY-MM-DD 형식의 날짜 문자열
// 출력값: 한국어 날짜 표시 문자열
// 기능: 일정 상세와 입력 화면에 읽기 쉬운 날짜를 표시한다.
function formatKoreanDate(dateKey) {
  const [year, month, day] = dateKey.split("-").map(Number);
  const weekday = ["일", "월", "화", "수", "목", "금", "토"][new Date(year, month - 1, day).getDay()];
  return `${year}년 ${month}월 ${day}일 ${weekday}요일`;
}

// 입력값: 완료 뒤 돌아갈 화면
// 출력값: 새 일정에 사용할 YYYY-MM-DD 형식의 날짜 문자열
// 기능: 홈과 캘린더에서 고른 날짜를 새 일정에 연결한다.
function getDefaultEventDate(returnView) {
  if (returnView === "calendar") {
    return toDateKey(state.calendarYear, state.calendarMonth, state.calendarSelectedDay);
  }
  if (returnView === "home") return state.selectedDate;
  return deviceTodayKey;
}

// 입력값: 일정 객체 또는 빈 값, 완료 뒤 돌아갈 화면
// 출력값: 없음
// 기능: 화면 맥락에 맞는 날짜로 새 일정을 준비하거나 기존 일정을 편집한다.
function openEventForm(eventItem = null, returnView = "calendar") {
  state.eventFormMode = eventItem ? "edit" : "create";
  state.eventReturnView = returnView;
  state.eventFormError = "";
  const group = returnView === "groupDetail" ? getMyGroups().find(({ id }) => id === state.selectedGroupId) : undefined;
  state.eventDraft = eventItem
    ? { title: eventItem.title, category: eventItem.category, date: eventItem.date, start: eventItem.start, end: eventItem.end, allDay: eventItem.allDay, location: eventItem.location, preparation: eventItem.preparation || "", memo: eventItem.memo, alarm: eventItem.alarm, repeat: eventItem.repeat || "반복 안 함", sharedGroupId: String(getEventGroups(eventItem.id)[0]?.id ?? "") }
    : { title: "", category: group ? "그룹" : "개인", date: getDefaultEventDate(returnView), start: "09:00", end: "10:00", allDay: false, location: "", preparation: "", memo: "", alarm: group?.alarm || "10분 전", repeat: "반복 안 함", sharedGroupId: String(group?.id ?? "") };
  state.dateTimeDraft = null;
  state.alarmPickerOpen = false;
  state.currentView = "eventForm";
}

// 입력값: 연도와 월
// 출력값: 앞뒤 달을 포함해 해당 월을 채우는 날짜
// 기능: 캘린더와 날짜 선택 팝업의 요일 줄을 같은 기준으로 나눈다.
function getCalendarDates(year, month) {
  const firstWeekday = new Date(year, month - 1, 1, 12).getDay();
  const daysInMonth = new Date(year, month, 0, 12).getDate();
  const cellCount = Math.ceil((firstWeekday + daysInMonth) / 7) * 7;
  return Array.from({ length: cellCount }, (_, index) => new Date(year, month - 1, index - firstWeekday + 1, 12));
}

// 입력값: 없음
// 출력값: 현재 월의 달력 날짜 버튼 HTML
// 기능: 앞뒤 달 날짜를 포함한 달력에 공유, 개인, 마감 표시를 그린다.
function renderCalendarGrid() {
  const { calendarYear: year, calendarMonth: month, calendarSelectedDay: selectedDay } = state;
  const chosenDateKey = toDateKey(year, month, selectedDay);
  const eventsByDate = new Map();

  for (const item of getVisibleEvents()) {
    if (!eventsByDate.has(item.date)) eventsByDate.set(item.date, []);
    eventsByDate.get(item.date).push(item);
  }

  return getCalendarDates(year, month).map((date, index) => {
    const day = date.getDate();
    const dateKey = toDateKey(date.getFullYear(), date.getMonth() + 1, day);
    const events = eventsByDate.get(dateKey) ?? [];
    const selected = dateKey === chosenDateKey;
    const classes = [
      "calendar-day",
      date.getMonth() + 1 !== month && "is-outside",
      index % 7 === 0 && "is-sunday",
      selected && "is-selected",
    ].filter(Boolean).join(" ");
    const dots = events.slice(0, 3).map((item) => `<i class="calendar-dot is-${getScheduleKind(item)}"></i>`);
    const markers = events.length ? `<span class="calendar-day-markers" aria-hidden="true">${dots.join("")}${events.length > 3 ? "<b>+</b>" : ""}</span>` : "";
    return `<button class="${classes}" type="button" data-action="select-calendar-date" data-date="${dateKey}" aria-pressed="${selected}" aria-label="${date.getMonth() + 1}월 ${day}일${events.length ? `, 일정 ${events.length}개` : ""}" ${dateKey === deviceTodayKey ? 'aria-current="date"' : ""}><span class="calendar-day-number">${day}</span>${markers}</button>`;
  }).join("");
}

// 입력값: 날짜별 또는 검색 결과 일정 목록, 일정 날짜 표시 여부
// 출력값: 시간이 왼쪽, 일정과 구분이 오른쪽에 있는 카드 HTML
// 기능: 일정의 종류를 보여 주고 일정 상세로 연결한다.
function renderCalendarEvents(events, showDate = false) {
  if (!events.length) {
    return `<div class="calendar-empty"><strong>등록된 일정이 없어요</strong><p>+ 버튼으로 일정을 추가할 수 있어요.</p></div>`;
  }

  const kindLabels = { group: "공유", personal: "개인", deadline: "마감" };
  return [...events].sort((first, second) => {
    if (showDate && first.date !== second.date) return first.date.localeCompare(second.date);
    if (Boolean(first.allDay) !== Boolean(second.allDay)) return first.allDay ? -1 : 1;
    return (first.start || "").localeCompare(second.start || "");
  }).map((item) => {
    const entry = toScheduleListItem(item);
    const group = entry.type === "group" ? getEventGroups(item.id).map(({ name }) => name).join(", ") : "";
    const deadlineTime = item.end || item.start;
    const meta = entry.type === "deadline"
      ? ["마감", item.allDay || !deadlineTime ? "종일" : `${deadlineTime}까지`].join(" · ")
      : [entry.meta, group].filter(Boolean).join(" · ");
    const description = [showDate ? formatKoreanDate(item.date).replace(/^\d+년 /, "") : "", meta].filter(Boolean).join(" · ");

    return `
      <button class="calendar-event" type="button" data-action="open-event" data-event-id="${escapeAttribute(entry.id)}">
        <span class="event-time">${escapeAttribute(entry.time)}</span>
        <span class="event-summary">
          <strong>${escapeAttribute(entry.title)}</strong>
          ${description ? `<small>${escapeAttribute(description)}</small>` : ""}
        </span>
        <span class="calendar-event-badge is-${entry.type}">${kindLabels[entry.type]}</span>
      </button>`;
  }).join("");
}

// 입력값: 없음
// 출력값: 캘린더 화면 HTML 문자열
// 기능: 월 이동과 일정 종류 필터, 선택한 날짜의 일정을 표시한다.
function renderCalendar() {
  const { calendarYear: year, calendarMonth: month, calendarSelectedDay: day, calendarFilter } = state;
  const dateKey = toDateKey(year, month, day);
  const events = getVisibleEvents().filter((item) => item.date === dateKey);
  const visible = calendarFilter === "all" ? events : events.filter((item) => getScheduleKind(item) === calendarFilter);
  const legend = [["group", "공유"], ["personal", "개인"], ["deadline", "마감"]];
  const selectedDateText = formatKoreanDate(dateKey).replace(/^\d+년 /, "");

  return `
    <section class="screen calendar-screen">
      <div class="calendar-scroll">
        <header class="calendar-board-header">
          <h1>캘린더</h1>
          <div>
            <button type="button" data-action="toggle-search" aria-label="일정 검색">${icon("search")}</button>
            <button type="button" data-action="new-event" aria-label="일정 추가">${icon("plus")}</button>
          </div>
        </header>
        <div class="month-heading">
          <button type="button" data-action="change-month" data-offset="-1" aria-label="이전 달">${icon("back")}</button>
          <strong>${year}년 ${month}월</strong>
          <button type="button" data-action="change-month" data-offset="1" aria-label="다음 달">${icon("chevron")}</button>
        </div>
        <div class="calendar-weekdays"><span>일</span><span>월</span><span>화</span><span>수</span><span>목</span><span>금</span><span>토</span></div>
        <div class="calendar-grid">${renderCalendarGrid()}</div>
        <div class="calendar-legend" aria-label="일정 종류 필터">
          ${legend.map(([kind, label]) => `<button type="button" data-action="set-calendar-filter" data-filter="${kind}" aria-pressed="${calendarFilter === kind}"><i class="calendar-dot is-${kind}"></i>${label}</button>`).join("")}
        </div>
        <section class="calendar-agenda">
          <div class="agenda-heading"><h2>${selectedDateText}</h2><em>일정 ${visible.length}</em></div>
          <div class="calendar-event-list">${renderCalendarEvents(visible)}</div>
        </section>
      </div>
      ${renderBottomNav("calendar")}
    </section>`;
}

// 입력값: 아이콘 이름, 항목 제목, 항목 값
// 출력값: 일정 상세 정보 행 HTML 문자열
// 기능: 날짜·장소·메모·알림 정보를 같은 형식으로 표시한다.
function renderEventInfoRow(iconName, label, value) {
  return `<div class="event-info-row"><span class="event-info-icon">${icon(iconName)}</span><div><small>${label}</small><p>${escapeAttribute(value || "없음")}</p></div></div>`;
}

// 입력값: 없음
// 출력값: 일정 삭제 확인 팝업 HTML 문자열
// 기능: 실수로 일정을 삭제하지 않도록 마지막 확인 단계를 표시한다.
function renderDeleteEventDialog() {
  if (!state.eventDeleteOpen) return "";
  return `<div class="sheet-scrim"></div><section class="confirm-dialog" role="alertdialog" aria-modal="true"><h2>일정을 삭제할까요?</h2><p>삭제한 일정은 다시 복구할 수 없어요.</p><div><button type="button" data-action="cancel-delete-event">취소</button><button class="danger-button" type="button" data-action="confirm-delete-event">삭제</button></div></section>`;
}

// 입력값: 없음
// 출력값: 선택한 일정의 상세 화면 HTML 문자열
// 기능: 일정의 모든 정보를 확인하고 수정·삭제·공유 기능으로 연결한다.
function renderEventDetail() {
  const eventItem = getVisibleEvents().find((item) => item.id === state.selectedEventId);
  if (!eventItem) {
    state.currentView = "calendar";
    return renderCalendar();
  }
  const timeText = eventItem.allDay ? "종일" : [eventItem.start, eventItem.end].filter(Boolean).join(" – ");
  const dateText = formatKoreanDate(eventItem.date).replace(/^\d+년 (.+) (.)요일$/u, "$1 ($2)");
  const editable = canEditEvent(eventItem);
  const groups = getEventGroups(eventItem.id);
  const sharedGroups = groups.map(({ name }) => name).join(", ") || "공유 안 함";
  const kind = getScheduleKind(eventItem);
  const hasModal = state.eventDeleteOpen || state.groupShareOpen;
  return `
    <section class="screen event-detail-screen">
      <header class="board-page-header notice-upload-header" ${hasModal ? "inert" : ""}><button type="button" data-action="navigate" data-view="${state.eventDetailReturnView}" aria-label="뒤로">${icon("back")}</button><h1 class="sr-only">일정 상세</h1>${editable ? '<button class="header-text-button" type="button" data-action="edit-event">수정</button>' : "<span></span>"}</header>
      <div class="event-detail-scroll" ${hasModal ? "inert" : ""}>
        <div class="event-title-block">
          <div class="event-detail-badges"><span class="calendar-event-badge is-${kind}">${{ group: "공유", personal: "개인", deadline: "마감" }[kind]}</span>${groups.length ? `<span class="calendar-event-badge is-personal">${escapeAttribute(sharedGroups)}</span>` : ""}</div>
          <h2>${escapeAttribute(eventItem.title)}</h2>
        </div>
        <div class="event-info-card">
          ${renderEventInfoRow("clock", "날짜·시간", [dateText, timeText].filter(Boolean).join("\n"))}
          ${eventItem.location ? renderEventInfoRow("pin", "장소", eventItem.location) : ""}
          ${eventItem.preparation ? renderEventInfoRow("note", "준비물", eventItem.preparation) : ""}
          ${eventItem.memo ? renderEventInfoRow("note", "메모", eventItem.memo) : ""}
          ${editable ? `<button class="event-info-row detail-share-button" type="button" data-action="open-share-groups">${icon("users")}<span><small>공유 그룹</small><strong>${escapeAttribute(sharedGroups)}</strong></span>${icon("chevron")}</button>` : renderEventInfoRow("users", "공유 그룹", sharedGroups)}
          ${eventItem.alarm ? renderEventInfoRow("bell", "알림", eventItem.alarm) : ""}
          ${eventItem.repeat && eventItem.repeat !== "반복 안 함" ? renderEventInfoRow("refresh", "반복", eventItem.repeat) : ""}
        </div>
        ${editable ? `<button class="delete-outline-button" type="button" data-action="open-delete-event">${icon("trash")}일정 삭제</button>` : ""}
      </div>
      ${renderDeleteEventDialog()}
      ${renderShareGroupDialog()}
    </section>`;
}

// 입력값: 없음
// 출력값: 날짜와 시간 선택 바텀시트 HTML 문자열
// 기능: 일정 날짜, 시작 시간, 종료 시간을 한 번에 수정한다.
function renderDateTimePicker() {
  const draft = state.dateTimeDraft;
  if (!draft) return "";
  const dates = getCalendarDates(draft.year, draft.month);
  return `<div class="sheet-scrim" data-action="close-date-time-picker"></div>
    <section class="bottom-sheet picker-sheet" role="dialog" aria-modal="true" aria-labelledby="date-time-heading" tabindex="-1">
      <div class="sheet-handle"></div>
      <div class="sheet-title-row"><h2 id="date-time-heading">날짜·시간 선택</h2><button type="button" data-action="close-date-time-picker" aria-label="닫기">${icon("close")}</button></div>
      <div class="month-heading"><button type="button" data-action="shift-date-picker-month" data-offset="-1" aria-label="이전 달">${icon("back")}</button><strong>${draft.year}년 ${draft.month}월</strong><button type="button" data-action="shift-date-picker-month" data-offset="1" aria-label="다음 달">${icon("chevron")}</button></div>
      <div class="picker-calendar" aria-label="날짜 선택">
        ${["일", ...timetableWeekdays, "토"].map((day) => `<small>${day}</small>`).join("")}
        ${dates.map((date) => {
          const key = toDateKey(date.getFullYear(), date.getMonth() + 1, date.getDate());
          return `<button class="calendar-day ${key === draft.date ? "is-selected" : ""} ${date.getMonth() + 1 !== draft.month ? "is-outside" : ""} ${date.getDay() === 0 ? "is-sunday" : ""}" type="button" data-action="pick-event-date" data-date="${key}" aria-label="${formatKoreanDate(key)}" aria-pressed="${key === draft.date}"><span class="calendar-day-number">${date.getDate()}</span></button>`;
        }).join("")}
      </div>
      <div class="picker-fields"><div class="field-pair">
        <label class="compact-field"><span>시작</span><input type="time" data-date-time-field="start" value="${escapeAttribute(draft.start)}" ${draft.allDay ? "disabled" : ""} /></label>
        <label class="compact-field"><span>종료</span><input type="time" data-date-time-field="end" value="${escapeAttribute(draft.end)}" ${draft.allDay ? "disabled" : ""} /></label>
      </div><label class="switch-row"><span>종일</span><input type="checkbox" data-date-time-field="allDay" ${draft.allDay ? "checked" : ""} /></label></div>
      ${state.dateTimeError ? `<p class="event-form-error" role="alert">${icon("warning")}${state.dateTimeError}</p>` : ""}
      <button class="primary-button" type="button" data-action="save-date-time">확인</button>
    </section>`;
}

// 입력값: 없음
// 출력값: 알림 선택 바텀시트 HTML 문자열
// 기능: 일정 전에 받을 알림 시간을 선택한다.
function renderAlarmPicker() {
  if (!state.alarmPickerOpen) return "";
  const alarms = ["알림 없음", "정시", "10분 전", "30분 전", "1시간 전", "1일 전"];
  return `<div class="sheet-scrim" data-action="close-alarm-picker"></div><section class="bottom-sheet alarm-sheet" role="dialog" aria-modal="true" aria-labelledby="alarm-heading" tabindex="-1"><div class="sheet-handle"></div><div class="sheet-title-row"><h2 id="alarm-heading">알림</h2><button type="button" data-action="close-alarm-picker" aria-label="닫기">${icon("close")}</button></div><div class="alarm-options">${alarms.map((alarm) => `<button class="${state.eventDraft.alarm === alarm ? "is-selected" : ""}" type="button" aria-pressed="${state.eventDraft.alarm === alarm}" data-action="select-alarm" data-alarm="${alarm}"><i></i><span>${alarm}</span></button>`).join("")}</div><button class="primary-button" type="button" data-action="close-alarm-picker">완료</button></section>`;
}

// 입력값: 없음
// 출력값: 일정 추가·수정 화면 HTML 문자열
// 기능: 일정의 제목, 종류, 날짜, 시간, 장소, 메모와 알림을 입력받는다.
function renderEventForm() {
  const isEditing = state.eventFormMode === "edit";
  const draft = state.eventDraft;
  const hasModal = state.dateTimeDraft || state.alarmPickerOpen;
  const isGroup = draft.category === "그룹";
  const date = isValidDateKey(draft.date) ? formatKoreanDate(draft.date).replace(/^\d+년 (.+) (.)요일$/u, "$1 ($2)") : "날짜 선택";
  const time = draft.allDay ? "종일" : [draft.start, draft.end].filter(Boolean).join(" – ") || "시간 선택";
  const alarmsLabel = draft.alarm === "정시" ? "일정 시작 시간" : draft.alarm;
  return `
    <section class="screen event-form-screen">
      <header class="board-page-header notice-upload-header" ${hasModal ? "inert" : ""}><button type="button" data-action="cancel-event-form" aria-label="취소">${icon("close")}</button><h1>${isEditing ? "일정 수정" : "일정 추가"}</h1><span></span></header>
      <form id="event-form" class="event-form board-event-form" data-form="event" novalidate ${hasModal ? "inert" : ""}>
        <div class="segment-control event-type-segments" role="group" aria-label="일정 종류">
          <button class="${isGroup ? "" : "is-active"}" type="button" data-action="select-event-category" data-category="개인" aria-pressed="${!isGroup}">${icon("user")}<span>개인 일정</span></button>
          <button class="${isGroup ? "is-active" : ""}" type="button" data-action="select-event-category" data-category="그룹" aria-pressed="${isGroup}">${icon("users")}<span>그룹 일정</span></button>
        </div>
        <label class="compact-field"><span>제목</span><input name="title" value="${escapeAttribute(draft.title)}" placeholder="일정 제목" /></label>
        <div class="compact-field"><span>날짜·시간</span><div class="field-pair event-date-summary">
          <button type="button" data-action="open-date-time-picker" aria-label="날짜 ${date}">${icon("calendar")}${date}</button>
          <button type="button" data-action="open-date-time-picker" aria-label="시간 ${time}">${icon("clock")}${escapeAttribute(time)}</button>
        </div></div>
        <label class="compact-field"><span>장소</span><input name="location" value="${escapeAttribute(draft.location)}" placeholder="장소" /></label>
        <label class="compact-field"><span>준비물</span><input name="preparation" value="${escapeAttribute(draft.preparation)}" placeholder="준비물" /></label>
        <label class="compact-field"><span>메모</span><textarea name="memo" placeholder="메모">${escapeAttribute(draft.memo)}</textarea></label>
        <div class="event-form-options">
          <label class="event-form-option">${icon("users")}<span>공유 그룹</span><select name="sharedGroupId"><option value="">${isGroup ? "그룹 선택" : "공유 안 함"}</option>${getMyGroups().map((group) => `<option value="${group.id}" ${draft.sharedGroupId === String(group.id) ? "selected" : ""}>${escapeAttribute(group.name)}</option>`).join("")}</select></label>
          <button class="event-form-option" type="button" data-action="open-alarm-picker">${icon("bell")}<span>알림</span><small>${escapeAttribute(alarmsLabel)}</small>${icon("chevron")}</button>
          <label class="event-form-option">${icon("refresh")}<span>반복</span><select name="repeat">${["반복 안 함", "매일", draft.repeat?.startsWith("매주") ? draft.repeat : `매주 ${formatKoreanDate(draft.date).slice(-3)}`].map((repeat) => `<option ${draft.repeat === repeat ? "selected" : ""}>${escapeAttribute(repeat)}</option>`).join("")}</select></label>
        </div>
        ${state.eventFormError ? `<p class="event-form-error" role="alert">${icon("warning")}${state.eventFormError}</p>` : ""}
      </form>
      <footer class="event-form-footer" ${hasModal ? "inert" : ""}>
        <p class="submit-hint event-submit-hint" ${draft.title.trim() ? "hidden" : ""}>제목을 입력하면 저장할 수 있어요.</p>
        <button class="primary-button event-submit" type="submit" form="event-form" ${draft.title.trim() ? "" : "disabled"}>저장</button>
      </footer>
      ${renderDateTimePicker()}${renderAlarmPicker()}
    </section>`;
}

// 입력값: 없음
// 출력값: 분석 예시 일정 후보 배열
// 기능: 교체 가능한 이미지 분석 단계의 정적 데모 결과를 만든다.
function createExtractionCandidates() {
  const thirdPeriod = state.periodTimes.find(({ period }) => period === 3);
  const defaults = { selected: true, category: "개인", start: "", end: "", location: "", preparation: "", memo: "", allDay: true, alarm: "10분 전", repeat: "반복 안 함", uncertain: [] };
  return [
    { ...defaults, id: 201, title: "수학 수행평가", date: "2026-10-29", start: thirdPeriod?.start ?? "", end: thirdPeriod?.end ?? "", allDay: !thirdPeriod, period: "3교시", preparation: "계산기", source: "수학 수행평가 / 10월 29일 3교시" },
    { ...defaults, id: 202, title: "과학 발표", date: "2026-10-27", location: "과학실", source: "과학 발표 / 10월 27일 / 과학실" },
    { ...defaults, id: 203, title: "영어 단어 시험", date: "", source: "영어 단어 시험 / 11월 첫째 주", uncertain: ["날짜"] },
  ];
}

// 입력값: 없음
// 출력값: 이미지 파일 선택 영역 HTML 문자열
// 기능: JPEG·PNG 파일을 선택하거나 드래그할 수 있는 첫 업로드 상태를 표시한다.
function renderUploadDropzone() {
  return `
    <section class="upload-dropzone notice-box">
      <span class="upload-icon">${icon("image")}</span>
      <strong>공지 사진을 올려 주세요</strong>
      <p>사진 속 날짜·장소·준비물을 찾아<br />일정 후보로 정리해 드려요</p>
      <div class="notice-upload-actions">
        <button class="secondary-button" type="button" data-action="choose-notice-file">${icon("image")}사진 선택</button>
        <button class="secondary-button" type="button" data-action="open-camera">${icon("camera")}촬영하기</button>
      </div>
      <input id="notice-image" class="sr-only" type="file" accept="image/jpeg,image/png" tabindex="-1" />
    </section>`;
}

// 입력값: 없음
// 출력값: 선택한 이미지 미리보기 HTML 문자열
// 기능: 분석 전에 파일명과 원본 이미지를 확인하고 다시 선택할 수 있게 한다.
function renderUploadPreview() {
  return `
    <div class="upload-preview">
      <div class="preview-image-wrap"><img src="${escapeAttribute(state.upload.previewUrl)}" alt="선택한 안내문 미리보기" /></div>
      <div class="preview-file-row">
        <span>${icon("image")}</span>
        <div><strong>${escapeAttribute(state.upload.fileName)}</strong><small>${(state.upload.fileSize / 1024 / 1024).toFixed(1)}MB</small></div>
      </div>
      <div class="notice-upload-actions preview-actions">
        <button class="secondary-button" type="button" data-action="choose-notice-file">${icon("refresh")}사진 교체</button>
        <button class="secondary-button remove-photo-button" type="button" data-action="reset-upload">${icon("trash")}삭제</button>
      </div>
      <input id="notice-image" class="sr-only" type="file" accept="image/jpeg,image/png" tabindex="-1" />
    </div>`;
}

// 입력값: 제목, 설명, 아이콘 이름
// 출력값: 이미지 분석 오류·빈 결과 상태 HTML 문자열
// 기능: 분석 실패와 일정 미검출 상태에 맞는 안내와 재시도 버튼을 표시한다.
function renderAnalysisMessage(title, description, iconName, canRetry = true) {
  const retry = iconName === "warning" && state.upload.previewUrl && state.upload.failureCode !== "AI_DAILY_LIMIT_REACHED";
  return `<div class="analysis-message"><span>${icon(iconName)}</span><h2>${title}</h2><p>${escapeAttribute(description)}</p><div class="analysis-message-actions"><button class="secondary-button" type="button" data-action="reset-upload">다른 사진 선택</button>${canRetry ? `<button class="primary-button" type="button" data-action="${retry ? "analyze-image" : "new-event"}">${retry ? "다시 시도" : "직접 입력"}</button>` : ""}</div></div>`;
}

// 입력값: 없음
// 출력값: 이미지 업로드·미리보기·분석 상태 화면 HTML 문자열
// 기능: 이미지 분석 흐름의 업로드부터 로딩·실패·빈 결과까지 상태별 화면을 제공한다.
function renderUpload() {
  let content = renderUploadDropzone();
  if (state.upload.status === "preview") content = renderUploadPreview();
  const isAnalyzing = state.upload.status === "analyzing";
  if (isAnalyzing) content = `<div class="notice-analyzing" role="status">
    <div class="preview-image-wrap"><img src="${escapeAttribute(state.upload.previewUrl)}" alt="분석할 공지 사진" /><div><i aria-hidden="true"></i><strong>일정을 찾고 있어요</strong></div></div>
    ${api ? '<p class="analysis-wait-note">사진 한 장에 20~30초쯤 걸려요. 화면을 닫지 말고 기다려 주세요.</p>' : ""}
    <ol><li>${icon("check")}사진 확인</li><li>날짜·일정 찾기</li><li>결과 정리</li></ol>
  </div>`;
  if (state.upload.status === "error") content = renderAnalysisMessage("이미지를 분석하지 못했어요", state.upload.error || "이미지가 선명한지 확인하고 다시 시도해 주세요.", "warning", state.upload.retriable !== false);
  if (state.upload.status === "timeout") content = renderAnalysisMessage("시간이 오래 걸리고 있어요", "다시 시도해 주세요.", "warning");
  if (state.upload.status === "empty") content = renderAnalysisMessage("찾은 일정이 없어요", (state.upload.warnings ?? []).join(" ") || "날짜와 일정 내용이 잘 보이는 안내문으로 다시 시도해 주세요.", "calendar");

  const isIdle = state.upload.status === "idle";
  const canAnalyze = state.upload.status === "preview" && state.upload.previewUrl;
  return `
    <section class="screen upload-screen notice-upload-screen">
      <header class="board-page-header notice-upload-header">
        <button type="button" data-action="${isAnalyzing ? "cancel-analysis" : "close-notice-upload"}" aria-label="뒤로">${icon("back")}</button>
        <h1>공지 사진으로 추가</h1><span></span>
      </header>
      <div class="notice-upload-content">
        ${content}
        ${isIdle ? `
          <section class="notice-upload-tips">
            <h2>이렇게 올리면 정확해요</h2>
            <ul>
              <li>${icon("check")} 글자가 잘 보이게 정면에서 찍어 주세요</li>
              <li>${icon("check")} 한 장에 일정이 여러 개 있어도 괜찮아요</li>
              <li>${icon("check")} JPG, PNG · 최대 10MB</li>
            </ul>
          </section>` : ""}
        ${isIdle || canAnalyze ? `<p class="notice-upload-note">찾은 일정을 확인한 후 캘린더에 등록할 수 있어요.</p>` : ""}
      </div>
      ${isIdle || canAnalyze ? `<div class="notice-upload-footer"><button class="primary-button" type="button" data-action="analyze-image" ${canAnalyze ? "" : "disabled"}>분석 시작</button></div>` : ""}
      ${isAnalyzing ? '<div class="notice-upload-footer"><button class="secondary-button" type="button" data-action="cancel-analysis">분석 취소</button></div>' : ""}
    </section>`;
}

// 입력값: 없음
// 출력값: 없음
// 기능: 새 카메라 화면을 준비하고 기기 촬영 옵션을 선택할 수 있게 한다.
function openCamera() {
  const supported = typeof navigator !== "undefined" && Boolean(navigator.mediaDevices?.getUserMedia);
  state.camera = { status: supported ? "idle" : "fallback", stream: null };
  state.currentView = "camera";
}

// 입력값: 없음
// 출력값: 안내문 촬영 화면 HTML 문자열
// 기능: 실제 카메라 영상과 촬영, 사진 선택 버튼을 분리해서 표시한다.
function renderCamera() {
  const { status = "fallback" } = state.camera ?? {};
  const live = status === "live";
  const opening = status === "opening";
  const native = status === "fallback";
  const action = live ? "capture-camera" : native ? "open-native-camera" : "allow-camera";
  const label = live ? "촬영하기" : opening ? "카메라를 여는 중" : native ? "기기 카메라 열기" : "카메라 켜기";
  return `
    <section class="screen camera-screen">
      <header class="board-page-header camera-header"><button type="button" data-action="navigate" data-view="upload" aria-label="이미지 등록으로 돌아가기">${icon("back")}</button><h1>카메라로 촬영</h1><span></span></header>
      <div class="camera-content">
        <div class="camera-viewfinder">
          ${live ? '<video id="live-camera" autoplay playsinline muted aria-label="카메라 미리보기"></video>' : `<div class="camera-placeholder"><span>${icon("camera")}</span><p>${opening ? "카메라 연결을 기다리고 있어요." : native ? "기기 카메라나 갤러리에서 사진을 추가할 수 있어요." : "카메라를 켜면 미리보기가 표시돼요."}</p></div>`}
        </div>
        <p class="camera-guide">${live ? "안내문의 네 모서리와 날짜가 모두 보이게 맞춰 주세요." : "날짜와 글자가 선명하게 보이는 사진을 골라 주세요."}</p>
      </div>
      <div class="camera-controls">
        <button class="primary-button" type="button" data-action="${action}" ${live || opening ? "disabled" : ""}>${icon("camera")}${label}</button>
        <button class="secondary-button" type="button" data-action="choose-camera-gallery">${icon("image")}사진 선택</button>
        <input id="camera-gallery" type="file" accept="image/jpeg,image/png" hidden />
        <input id="camera-image" type="file" accept="image/jpeg,image/png" capture="environment" hidden />
      </div>
    </section>`;
}

// 입력값: 없음
// 출력값: 없음
// 기능: 사용자가 카메라 켜기를 선택했을 때 후면 카메라 미리보기를 요청한다.
async function startCamera() {
  const camera = state.camera;
  if (!camera || camera.status !== "idle") return;
  camera.status = "opening";
  renderApp();
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" } }, audio: false });
    if (state.camera !== camera) {
      stream.getTracks().forEach((track) => track.stop());
      return;
    }
    camera.stream = stream;
    camera.status = "live";
    stream.getVideoTracks()[0]?.addEventListener("ended", () => {
      if (state.camera !== camera) return;
      camera.stream = null;
      camera.status = "fallback";
      renderApp();
    }, { once: true });
  } catch {
    if (state.camera !== camera) return;
    camera.status = "fallback";
  }
  renderApp();
}

// 입력값: 없음
// 출력값: 없음
// 기능: 촬영 화면을 나가면 카메라 사용을 종료한다.
function releaseCamera() {
  const stream = state.camera?.stream;
  state.camera = null;
  stream?.getTracks().forEach((track) => track.stop());
}

// 입력값: 사용자가 누른 촬영 버튼
// 출력값: 없음
// 기능: 현재 프레임을 JPEG로 담아 기존 사진 확인 화면으로 보낸다.
function captureCameraPhoto(button) {
  const camera = state.camera;
  const video = app.querySelector("#live-camera");
  if (!video?.videoWidth || !video.videoHeight) return;
  const ratio = Math.min(1, 1920 / Math.max(video.videoWidth, video.videoHeight));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(video.videoWidth * ratio);
  canvas.height = Math.round(video.videoHeight * ratio);
  const context = canvas.getContext("2d");
  if (!context) return;
  button.disabled = true;
  context.drawImage(video, 0, 0, canvas.width, canvas.height);
  canvas.toBlob((blob) => {
    if (state.camera !== camera) return;
    if (blob) processImageFile(new File([blob], "촬영한 안내문.jpg", { type: "image/jpeg" }), "camera");
    else button.disabled = false;
  }, "image/jpeg", 0.9);
}

// 입력값: 없음
// 출력값: 촬영 이미지 확인 화면 HTML 문자열
// 기능: 선택한 사진의 가독성을 확인하고 분석 또는 재촬영으로 이동하게 한다.
function renderCameraReview() {
  return `<section class="screen camera-review-screen">
    <header class="board-page-header camera-header"><button type="button" data-action="retake-photo" aria-label="촬영 화면으로 돌아가기">${icon("back")}</button><h1>사진 확인</h1><span></span></header>
    <div class="camera-review-scroll">
      <div class="review-image"><img src="${escapeAttribute(state.upload.previewUrl)}" alt="선택한 안내문 사진" /></div>
      <p class="camera-guide">날짜와 일정 글자가 잘 보이는지 확인해 주세요.</p>
    </div>
    <div class="camera-controls">
      <button class="primary-button" type="button" data-action="use-camera-photo">이 사진으로 분석하기</button>
      <button class="secondary-button" type="button" data-action="retake-photo">다시 찍기</button>
    </div>
  </section>`;
}

// 입력값: 분석된 일정 후보 객체
// 출력값: 등록 전에 사용자가 확인해야 하는지 여부
// 기능: 날짜가 올바르지 않거나 AI가 모호하다고 표시한 필드가 남아 있으면 등록할 수 없게 한다.
function isCandidateUnresolved(candidate) {
  return candidate.selected && (!isValidDateKey(candidate.date) || candidate.uncertain.length > 0);
}

// 입력값: 후보, 오류를 보일 필드 묶음 이름(title, date, time, other)
// 출력값: 해당 필드 옆에 보일 서버 오류 문구 HTML
// 기능: CANDIDATE_VALIDATION_FAILED의 후보별 오류를 어느 항목의 오류인지에 따라 나눠 보인다.
function renderCandidateErrors(candidate, group) {
  const groups = {
    CANDIDATE_TITLE_MISSING: "title", CANDIDATE_DATE_MISSING: "date", CANDIDATE_DATE_UNCERTAIN: "date", INVALID_DATE: "date",
    INVALID_TIME: "time", INVALID_TIME_RANGE: "time", CANDIDATE_TIME_INCOMPLETE: "time",
  };
  return (candidate.errors ?? []).filter(({ code }) => (groups[code] ?? "other") === group)
    .map(({ message }) => `<p class="candidate-error" role="alert">${icon("warning")}${escapeAttribute(message)}</p>`).join("");
}

// 입력값: 분석된 일정 후보 객체
// 출력값: 선택·수정 가능한 일정 후보 카드 HTML 문자열
// 기능: AI가 추출한 각 일정과 확인이 필요한 필드를 구분해 표시한다.
function renderCandidateCard(candidate) {
  const needsDate = !isValidDateKey(candidate.date) || candidate.uncertain.includes("날짜");
  const timing = candidate.period || (candidate.allDay ? "" : `${candidate.start}–${candidate.end}`);
  const dateText = needsDate ? "날짜 확인 필요" : formatKoreanDate(candidate.date).replace(/^\d+년 (.+) (.)요일$/u, "$1 ($2)");
  const dateAndTime = [dateText, !needsDate && timing, candidate.uncertain.includes("시간") && "시간 확인 필요"].filter(Boolean).join(" · ");
  const otherUncertain = candidate.uncertain.filter((field) => field !== "날짜");
  const lineClass = (field) => (candidate.uncertain.includes(field) ? "candidate-date-warning" : "");
  return `<article class="candidate-card ${candidate.selected ? "is-selected" : ""} ${needsDate && candidate.selected ? "needs-date" : ""}">
    <label class="candidate-check">
      <input type="checkbox" data-candidate-select="${candidate.id}" aria-label="${escapeAttribute(candidate.title)} 선택" ${candidate.selected ? "checked" : ""} />
      <span aria-hidden="true">${icon("check")}</span>
    </label>
    <div class="candidate-main">
      <h3 class="${lineClass("제목")}">${escapeAttribute(candidate.title || "제목 없음")}</h3>
      ${renderCandidateErrors(candidate, "title")}
      <p class="${needsDate || candidate.uncertain.includes("시간") ? "candidate-date-warning" : ""}">${icon("calendar")}${escapeAttribute(dateAndTime)}</p>
      ${renderCandidateErrors(candidate, "date")}${renderCandidateErrors(candidate, "time")}
      ${candidate.location || candidate.uncertain.includes("장소") ? `<p class="${lineClass("장소")}">${icon("pin")}${escapeAttribute(candidate.location || "장소 확인 필요")}</p>` : ""}
      ${candidate.preparation || candidate.uncertain.includes("준비물") ? `<p class="${lineClass("준비물")}">${icon("note")}${escapeAttribute(candidate.preparation || "준비물 확인 필요")}</p>` : ""}
      ${candidate.repeat && candidate.repeat !== "반복 안 함" ? `<p class="${lineClass("반복")}">${icon("refresh")}${escapeAttribute(candidate.repeat)}</p>` : ""}
      ${needsDate && candidate.source ? `<p>${icon("note")}원문: ${escapeAttribute(candidate.source)}</p>` : ""}
      ${(candidate.warnings ?? []).map((warning) => `<p class="candidate-note">${escapeAttribute(warning)}</p>`).join("")}
      ${renderCandidateErrors(candidate, "other")}
    </div>
    <button class="candidate-edit" type="button" data-action="edit-candidate" data-candidate-id="${candidate.id}" aria-label="${escapeAttribute(candidate.title)} 수정">수정</button>
    ${needsDate && candidate.selected ? `<div class="candidate-warning"><p>${icon("warning")}공지에 정확한 날짜가 없어요</p><button type="button" data-action="edit-candidate" data-candidate-id="${candidate.id}">날짜 입력</button></div>` : ""}
    ${!needsDate && otherUncertain.length && candidate.selected ? `<div class="candidate-warning"><p>${icon("warning")}확인이 필요해요: ${escapeAttribute(otherUncertain.join(", "))}</p><button type="button" data-action="edit-candidate" data-candidate-id="${candidate.id}">확인하기</button></div>` : ""}
  </article>`;
}

// 입력값: 없음
// 출력값: 추출 일정 수정 바텀시트 HTML 문자열
// 기능: 분석 후보의 모호하거나 잘못된 정보를 등록 전에 직접 수정한다.
function renderCandidateEditor() {
  const draft = state.candidateDraft;
  if (!draft) return "";
  const needsDate = !isValidDateKey(draft.date);
  return `<div class="sheet-scrim" data-action="close-candidate-editor"></div>
    <section class="bottom-sheet candidate-editor-sheet" role="dialog" aria-modal="true" aria-labelledby="candidate-editor-title" tabindex="-1">
      <div class="sheet-handle"></div>
      <div class="sheet-title-row"><h2 id="candidate-editor-title">추출 일정 수정</h2><button type="button" data-action="close-candidate-editor" aria-label="닫기">${icon("close")}</button></div>
      <form class="candidate-form" data-form="candidate" novalidate>
        ${draft.source ? `<p class="candidate-source-line">${icon("note")}원문 · ${escapeAttribute(draft.source)}</p>` : ""}
        <label class="compact-field"><span>제목</span><input name="title" value="${escapeAttribute(draft.title)}" placeholder="일정 제목" /></label>
        ${renderCandidateErrors(draft, "title")}
        <label class="compact-field"><span>날짜</span><input type="date" name="date" value="${escapeAttribute(draft.date)}" aria-invalid="${needsDate}" aria-describedby="candidate-date-help" />
          <small id="candidate-date-help" class="candidate-date-warning" ${needsDate ? "" : "hidden"}>공지에 날짜가 없어서 직접 골라 주세요</small></label>
        ${renderCandidateErrors(draft, "date")}
        <div class="field-pair">
          <label class="compact-field"><span>시작 시간</span><input type="time" name="start" value="${escapeAttribute(draft.start)}" /></label>
          <label class="compact-field"><span>종료 시간</span><input type="time" name="end" value="${escapeAttribute(draft.end)}" /></label>
        </div>
        ${renderCandidateErrors(draft, "time")}
        <label class="compact-field"><span>장소</span><input name="location" value="${escapeAttribute(draft.location)}" placeholder="공지에 없음" /></label>
        <details class="candidate-more-fields"><summary>준비물·메모</summary>
          <label class="compact-field"><span>준비물</span><input name="preparation" value="${escapeAttribute(draft.preparation)}" /></label>
          <label class="compact-field"><span>메모</span><textarea name="memo">${escapeAttribute(draft.memo)}</textarea></label>
        </details>
        ${renderCandidateErrors(draft, "other")}
        <p class="candidate-form-error" role="alert" ${state.candidateFormError ? "" : "hidden"}>${escapeAttribute(state.candidateFormError)}</p>
        <button class="primary-button" type="submit">저장</button>
      </form>
    </section>`;
}

// 입력값: 없음
// 출력값: 일정 등록 완료 팝업 HTML 문자열
// 기능: 선택한 분석 후보가 캘린더에 등록됐음을 알리고 캘린더로 이동시킨다.
function renderRegistrationComplete() {
  const saved = state.registrationComplete;
  if (!saved) return "";
  return `<div class="sheet-scrim"></div>
    <section class="complete-dialog" role="dialog" aria-modal="true" aria-labelledby="registration-title" tabindex="-1">
      <span>${icon("check")}</span><h2 id="registration-title">일정 ${saved.length}개를 등록했어요</h2>
      <p>홈과 캘린더에서 바로 볼 수 있어요</p>
      <ul class="saved-list">${saved.map(({ title, date }) => `<li><strong>${escapeAttribute(title)}</strong><time datetime="${date}">${formatKoreanDate(date).replace(/^\d+년 (.+) (.)요일$/u, "$1 ($2)")}</time></li>`).join("")}</ul>
      <div class="complete-dialog-actions">
        <button class="secondary-button" type="button" data-action="finish-registration" data-view="home">홈으로</button>
        <button class="primary-button" type="button" data-action="finish-registration" data-view="calendar">캘린더에서 보기</button>
      </div>
    </section>`;
}

// 입력값: 없음
// 출력값: 이미지 분석 결과 확인 화면 HTML 문자열
// 기능: 여러 일정 후보를 선택·수정한 뒤 한 번에 캘린더에 등록한다.
function renderExtractionResults() {
  const selected = state.extractionCandidates.filter((candidate) => candidate.selected);
  const unresolved = selected.filter(isCandidateUnresolved).length;
  const hasModal = state.candidateDraft || state.sourcePreviewOpen || state.registrationComplete;
  return `<section class="screen extraction-screen">
    <header class="board-page-header notice-upload-header" ${hasModal ? "inert" : ""}>
      <button type="button" data-action="navigate" data-view="upload" aria-label="사진으로 돌아가기">${icon("back")}</button>
      <h1>분석 결과 확인</h1>
      <button class="header-text-button" type="button" data-action="open-analysis-source" ${state.upload.previewUrl ? "" : "disabled"}>원본 보기</button>
    </header>
    <div class="result-scroll" ${hasModal ? "inert" : ""}>
      <div class="result-summary"><h2>일정 ${state.extractionCandidates.length}개를 찾았어요</h2><p>${api ? "" : "예시 결과 · "}등록할 일정을 고르고 확인해 주세요</p>${(state.upload.warnings ?? []).map((warning) => `<p class="candidate-note">${escapeAttribute(warning)}</p>`).join("")}</div>
      <div class="candidate-list">${state.extractionCandidates.map(renderCandidateCard).join("")}</div>
    </div>
    <footer class="result-actions" ${hasModal ? "inert" : ""}>
      ${unresolved ? `<p role="status">${icon("warning")}확인이 필요한 일정이 ${unresolved}개 있어요</p>` : ""}
      <button class="primary-button" type="button" data-action="register-candidates" ${!selected.length || unresolved ? "disabled" : ""}>일정 ${selected.length}개 등록</button>
    </footer>
    ${renderCandidateEditor()}
    ${state.sourcePreviewOpen ? `<div class="sheet-scrim" data-action="close-analysis-source"></div>
      <section class="bottom-sheet analysis-source-sheet" role="dialog" aria-modal="true" aria-labelledby="analysis-source-title" tabindex="-1">
        <div class="sheet-handle"></div><div class="sheet-title-row"><h2 id="analysis-source-title">원본 사진</h2><button type="button" data-action="close-analysis-source" aria-label="닫기">${icon("close")}</button></div>
        <img src="${escapeAttribute(state.upload.previewUrl)}" alt="${escapeAttribute(state.upload.fileName || "업로드한 공지 사진")}" />
      </section>` : ""}
    ${renderRegistrationComplete()}
  </section>`;
}

// 입력값: 아이콘 이름, 제목, 보조 설명, 실행 이름
// 출력값: 마이 화면의 메뉴 행 HTML 문자열
// 기능: 계정 관련 메뉴를 일관된 카드 형태로 표시한다.
function renderMyMenuRow(iconName, title, description, action) {
  return `<button class="my-menu-row" type="button" data-action="${action}"><span>${icon(iconName)}</span><span>${title}</span><small>${escapeAttribute(description)}</small>${icon("chevron")}</button>`;
}

// 입력값: 없음
// 출력값: 마이 화면 HTML 문자열
// 기능: 사용자 정보, 그룹 관리, 알림 설정과 로그아웃 기능을 표시한다.
function renderMy() {
  const { name, username, email, school, grade } = state.profile;
  const userName = name.trim() || username || "PLANIT";
  const schoolInfo = [school, grade].filter(Boolean).join(" · ");
  return `
    <section class="screen my-screen">
      <header class="feature-header my-header"><h1>마이</h1></header>
      <div class="my-scroll">
        <button class="profile-card" type="button" data-action="open-settings" aria-label="계정 설정">
          <span class="profile-avatar">${escapeAttribute(userName.slice(0, 1))}</span>
          <span><strong>${escapeAttribute(userName)}</strong>${email ? `<small>${escapeAttribute(email)}</small>` : ""}${schoolInfo ? `<small>${escapeAttribute(schoolInfo)}</small>` : ""}</span>
          ${icon("chevron")}
        </button>
        <section class="my-menu-card">
          <h2>설정</h2>
          ${renderMyMenuRow("timetable", "시간표 설정", schoolInfo, "open-timetable-settings")}
          ${state.timetable.length ? renderMyMenuRow("image", "시간표 다시 등록하기", "", "open-timetable-import") : ""}
          ${renderMyMenuRow("bell", "알림 설정", state.notificationEnabled ? "켜짐" : "꺼짐", "open-settings")}
          ${renderMyMenuRow("users", "공유 그룹", `${getMyGroups().length}개`, "open-groups")}
          ${renderMyMenuRow("image", "공지 사진으로 추가", "", "open-notice-upload")}
        </section>
        <section class="my-menu-card">
          <h2>정보</h2>
          ${renderMyMenuRow("note", "약관 및 개인정보 처리방침", "", "open-terms-info")}
          <p class="app-version"><span>앱 버전</span><span>1.0.0</span></p>
        </section>
        <button class="logout-button" type="button" data-action="logout">${icon("logout")} 로그아웃</button>
      </div>
      ${renderBottomNav("my")}
    </section>`;
}

// 입력값: 메뉴 제목, 현재 값, 실행 이름과 이동할 화면 또는 시간표 설정 탭
// 출력값: 설정 화면의 공통 메뉴 행 HTML 문자열
// 기능: 설정 항목을 같은 정렬과 터치 영역으로 표시한다.
function renderSettingsRow(title, value, action, view = "") {
  // 동작이 없는 행: 값이 있으면 누를 수 없는 표시용 행, 값이 없으면 누르면 "준비 중" 안내를 보여 준다.
  if (action === "noop" && value) return `<div class="settings-row is-static"><span>${title}</span><em>${value}</em></div>`;
  if (action === "noop") action = "show-coming-soon";
  const viewAttribute = view ? ` data-${action === "open-timetable-settings" ? "tab" : "view"}="${view}"` : "";
  return `<button class="settings-row" type="button" data-action="${action}"${viewAttribute}><span>${title}</span><em>${value || ""}</em>${icon("chevron")}</button>`;
}

// 입력값: 없음
// 출력값: 앱 설정 화면 HTML 문자열
// 기능: 프로필·캘린더·시간표·알림·보안·앱 정보를 한곳에서 관리하게 한다.
function renderSettings() {
  const { name, username, email, school, grade } = state.profile;
  const userName = name.trim() || username || "김플래닛";
  const schoolInfo = [school, grade].filter(Boolean).join(" · ");
  return `<section class="screen settings-main-screen"><div class="settings-main-scroll"><h1>설정</h1><section class="settings-profile-card"><span>${escapeAttribute(userName.slice(0, 1))}</span><div><strong>${escapeAttribute(userName)}</strong>${schoolInfo ? `<small>${escapeAttribute(schoolInfo)}</small>` : ""}${email ? `<small>${escapeAttribute(email)}</small>` : ""}</div><button type="button" data-action="navigate" data-view="profileEdit">${icon("chevron")}</button><button class="profile-edit-link" type="button" data-action="navigate" data-view="profileEdit">프로필 편집</button></section><h2>일정 및 캘린더</h2><section class="settings-card">${renderSettingsRow("기본 캘린더", "개인", "noop")}${renderSettingsRow("기본 알림", "10분 전", "noop")}${renderSettingsRow("시간대", "Asia/Seoul", "noop")}${renderSettingsRow("주 시작 요일", "일요일", "noop")}</section><h2>시간표</h2><section class="settings-card">${renderSettingsRow("교시 시간 설정", "", "open-timetable-settings", "periods")}${renderSettingsRow("요일별 과목 설정", "", "open-timetable-settings", "subjects")}</section><h2>알림</h2><section class="settings-card toggle-settings-card"><label><span>일정 알림</span><input type="checkbox" data-action="toggle-notification" ${state.notificationEnabled ? "checked" : ""} /></label><label><span>그룹 일정 변경 알림</span><input type="checkbox" data-action="toggle-group-notification" ${state.groupNotificationEnabled ? "checked" : ""} /></label><label><span>마감 알림</span><input type="checkbox" data-action="toggle-deadline-notification" ${state.deadlineNotificationEnabled ? "checked" : ""} /></label></section><h2>계정 및 보안</h2><section class="settings-card">${renderSettingsRow("비밀번호 변경", "", "noop")}${renderSettingsRow("로그인 기기 관리", "", "noop")}${renderSettingsRow("개인정보 처리방침", "", "open-terms-info")}${renderSettingsRow("이용약관", "", "open-terms-info")}</section><h2>앱 정보</h2><section class="settings-card">${renderSettingsRow("버전", "1.0.0", "noop")}${renderSettingsRow("문의하기", "", "noop")}${renderSettingsRow("오픈소스 라이선스", "", "noop")}</section><button class="logout-button" type="button" data-action="logout">로그아웃</button><p class="app-version">© 2026 PLANIT</p></div>${renderBottomNav("settings")}</section>`;
}

// 입력값: 없음
// 출력값: 프로필 편집 화면 HTML 문자열
// 기능: 이름·이메일·학교·학년과 관심 일정 유형을 수정하게 한다.
function renderProfileEdit() {
  const { name, username, email, school, grade } = state.profile;
  return `<section class="screen profile-edit-screen"><header class="board-page-header"><button type="button" data-action="navigate" data-view="settings">${icon("back")}<span>설정</span></button><h1>프로필 편집</h1><button class="header-text-button is-strong" type="submit" form="profile-form">저장</button></header><form id="profile-form" class="profile-edit-form" data-form="profile"><span class="large-avatar">${escapeAttribute((name.trim() || username || "플랜잇").slice(0, 1))}</span><button class="photo-change-button" type="button">사진 변경</button><section class="form-section-card"><label><span>이름</span><input name="name" value="${escapeAttribute(name)}" placeholder="${escapeAttribute(username || "이름 입력")}" /></label><label><span>이메일</span><input name="email" type="email" value="${escapeAttribute(email)}" placeholder="이메일 입력" ${api ? "readonly" : ""} /></label><label><span>학교</span><input name="school" value="${escapeAttribute(school)}" placeholder="학교 입력" /></label><label><span>학년</span><select name="grade"><option value="">미설정</option>${["1학년", "2학년", "3학년"].map((item) => `<option ${grade === item ? "selected" : ""}>${item}</option>`).join("")}</select></label></section><fieldset><legend>관심 일정 유형</legend><div class="interest-chips"><button class="is-selected" type="button">${icon("check")} 시험</button><button class="is-selected" type="button">${icon("check")} 수행평가</button><button type="button">과제</button><button class="is-selected" type="button">${icon("check")} 동아리</button></div></fieldset><section class="settings-card">${renderSettingsRow("비밀번호 변경", "", "noop")}<button class="delete-account-button" type="button">회원 탈퇴</button></section><button class="primary-button" type="submit">변경사항 저장</button></form></section>`;
}

// 입력값: 없음
// 출력값: 알림 목록 화면 HTML 문자열
// 기능: 일정·그룹 알림을 기간별로 보여 주고 유형 필터와 모두 읽음을 제공한다.
function renderNotifications() {
  const notifications = state.notifications;
  const filtered = state.notificationFilter === "all" ? notifications : notifications.filter((item) => item.type === state.notificationFilter);
  const sections = ["오늘", "이번 주", "이전 알림"];
  return `<section class="screen notifications-screen"><div class="notifications-scroll"><header><button type="button" data-action="navigate" data-view="home">${icon("back")}</button><button type="button" data-action="mark-all-read" ${state.notifications.some((item) => !item.isRead) ? "" : "disabled"}>모두 읽음</button></header><h1>알림</h1><div class="segment-control notification-segments"><button class="${state.notificationFilter === "all" ? "is-active" : ""}" type="button" data-action="set-notification-filter" data-filter="all">전체</button><button class="${state.notificationFilter === "event" ? "is-active" : ""}" type="button" data-action="set-notification-filter" data-filter="event">일정</button><button class="${state.notificationFilter === "group" ? "is-active" : ""}" type="button" data-action="set-notification-filter" data-filter="group">그룹</button></div>${sections.map((section) => { const items = filtered.filter((item) => item.section === section); return items.length ? `<section class="notification-section"><h2>${section}</h2><div class="notification-card">${items.map((item) => `<button class="${item.isRead ? "is-read" : "is-unread"}" type="button" data-action="read-notification" data-notification-id="${item.id}" aria-label="${item.isRead ? "읽은 알림" : "읽지 않은 알림"}: ${item.title}"><i></i><span><strong>${item.title}</strong><small>${icon(item.type === "group" ? "users" : "bell")}${item.meta}</small></span></button>`).join("")}</div></section>` : ""; }).join("")}</div>${renderBottomNav("")}</section>`;
}

// 입력값: 제목이나 장소 검색어
// 출력값: 검색 결과와 결과 제목 HTML 문자열
// 기능: 검색어가 있으면 저장된 일정에서 찾아 날짜순으로 표시한다.
function renderSearchResults(query) {
  const keyword = query.trim().toLocaleLowerCase("ko-KR");
  const events = getVisibleEvents();
  const results = keyword
    ? events.filter(({ title, location }) => [title, location].some((value) => value?.toLocaleLowerCase("ko-KR").includes(keyword)))
    : events.filter(({ date }) => date >= deviceTodayKey).sort((first, second) => first.date.localeCompare(second.date)).slice(0, 6);
  return `
    <h2>${keyword ? "검색 결과" : "다가오는 일정"}</h2>
    <div class="calendar-event-list">
      ${results.length ? renderCalendarEvents(results, true) : `<div class="calendar-empty"><strong>${keyword ? "검색 결과가 없어요" : "다가오는 일정이 없어요"}</strong></div>`}
    </div>`;
}

// 입력값: 없음
// 출력값: 일정 검색 화면 HTML 문자열
// 기능: 홈이나 캘린더에서 일정 제목과 장소를 검색하게 한다.
function renderSearch() {
  const returnView = state.searchReturnView;
  const returnLabel = returnView === "calendar" ? "캘린더" : "홈";
  return `
    <section class="screen search-screen">
      <header class="board-page-header"><button type="button" data-action="navigate" data-view="${returnView}">${icon("back")}<span>${returnLabel}</span></button><h1>일정 검색</h1><span></span></header>
      <div class="search-content">
        <label class="search-field">${icon("search")}<span class="sr-only">일정 제목 또는 장소</span><input type="search" name="schedule-search" value="${escapeAttribute(state.searchQuery)}" placeholder="일정 제목이나 장소를 검색해 보세요" /></label>
        <div data-search-results aria-live="polite">${renderSearchResults(state.searchQuery)}</div>
      </div>
    </section>`;
}

// 입력값: 없음
// 출력값: 서비스 약관 안내 화면 HTML 문자열
// 기능: 가입 시 동의한 서비스 이용 및 개인정보 안내를 다시 확인하게 한다.
function renderTermsInfo() {
  return `<section class="screen terms-info-screen"><header class="feature-header centered"><button type="button" data-action="navigate" data-view="settings" aria-label="설정으로 돌아가기">${icon("back")}</button><h1>이용약관 및 개인정보</h1><span></span></header><div class="terms-info-scroll"><section><h2>서비스 이용약관</h2><p>PLANIT은 안내문에서 추출한 일정 정보를 사용자가 확인하고 관리할 수 있도록 돕는 서비스입니다. 분석 결과는 자동 확정되지 않으며 등록 전에 사용자가 확인해야 합니다.</p></section><section><h2>개인정보 수집·이용 안내</h2><p>계정과 일정 제공에 필요한 최소 정보만 사용합니다. 이미지 원문과 민감 정보는 불필요하게 노출하거나 기록하지 않습니다.</p></section><section><h2>일정 알림 안내</h2><p>선택한 알림 시간에 따라 일정 시작 또는 마감 전에 안내합니다. 설정 화면에서 언제든 알림을 끌 수 있습니다.</p></section></div></section>`;
}

// 입력값: 없음
// 출력값: 그룹 만들기와 참여에 사용할 초기 입력값
// 기능: 새 그룹 폼의 기본 유형, 아이콘, 알림 시간을 준비한다.
function createGroupDraft() {
  return { name: "", code: "", description: "", type: "동아리", icon: "users", alarm: "10분 전" };
}

// 입력값: 없음
// 출력값: 현재 미리보기 계정의 그룹 구성원 정보
// 기능: 로그인 아이디를 그룹 구성원의 식별값으로 사용한다.
function getCurrentGroupMember() {
  return { username: state.profile.username, name: state.profile.name.trim() || state.profile.username || "플랜잇 사용자" };
}

// 입력값: 브라우저에 저장된 그룹
// 출력값: 없음
// 기능: 이전 그룹 데이터를 현재 계정의 참여 그룹으로 이어서 사용할 수 있게 한다.
function restoreGroupMembership(group) {
  if (Array.isArray(group.localMembers)) return;
  const member = getCurrentGroupMember();
  const isOwner = group.id === 1 || group.id > 4;
  group.localMembers = [member];
  group.ownerUsername = isOwner ? member.username : null;
  if (isOwner) group.members = group.members.slice(1);
}

// 입력값: 없음
// 출력값: 현재 계정이 참여 중인 그룹 목록
// 기능: 그룹 목록과 공유 대상에 같은 참여 조건을 적용한다.
function getMyGroups() {
  return state.groups.filter((group) => !group.localMembers || group.localMembers.some(({ username }) => username === state.profile.username));
}

// 입력값: 일정 ID
// 출력값: 현재 계정이 접근할 수 있는 공유 그룹
// 기능: 일정의 공유 대상과 그룹 권한을 확인한다.
function getEventGroups(eventId) {
  return getMyGroups().filter((group) => group.eventIds.includes(eventId));
}

// 입력값: 없음
// 출력값: 현재 계정이 볼 수 있는 일정
// 기능: 내 일정과 참여 그룹에서 공유한 일정을 캘린더와 검색에 제공한다.
function getVisibleEvents() {
  if (api) return state.events;
  const sharedWithMe = new Set(getMyGroups().flatMap(({ eventIds }) => eventIds));
  const linkedEvents = new Set(state.groups.flatMap(({ eventIds }) => eventIds));
  return state.events.filter((item) => {
    if (sharedWithMe.has(item.id)) return true;
    if (item.category === "그룹" && linkedEvents.has(item.id)) return false;
    return item.createdBy === undefined || item.createdBy === state.profile.username;
  });
}

// 입력값: 조회 가능한 일정
// 출력값: 일정 편집 권한
// 기능: 작성자 또는 그룹 일정의 그룹 소유자에게 편집 버튼을 제공한다.
function canEditEvent(item) {
  if (!item) return false;
  if (api) {
    if (item.sharedToMe) return false;
    if (item.isMine) return true;
    return Boolean(item.teamId) && state.groups.some((group) => group.id === item.teamId && group.myRole === "OWNER");
  }
  if (item.createdBy === undefined || item.createdBy === state.profile.username) return true;
  return item.category === "그룹" && getEventGroups(item.id).some((group) => group.ownerUsername === state.profile.username);
}

// 입력값: 일정과 선택한 공유 그룹 ID
// 출력값: 없음
// 기능: 현재 계정의 공유 대상과 그룹별 일정 목록을 함께 갱신한다.
function updateEventGroups(item, selectedIds) {
  const selected = [];
  for (const group of getMyGroups()) {
    if (selectedIds.includes(group.id)) {
      if (!group.eventIds.includes(item.id)) group.eventIds.push(item.id);
      selected.push(group.name);
    } else {
      group.eventIds = group.eventIds.filter((id) => id !== item.id);
    }
  }
  item.shared = selected.length > 0;
  item.sharedGroup = selected.join(", ") || "공유 안 함";
}

// 입력값: 초대 코드 또는 초대 링크
// 출력값: 해당 초대 코드의 그룹
// 기능: 대소문자와 앞뒤 공백을 정리해 초대 대상을 찾는다.
function findInvitedGroup(value) {
  const code = parseInviteCode(value);
  if (!code) return undefined;
  return state.groups.find((group) => group.code.toUpperCase() === code.toUpperCase());
}

// 입력값: 그룹
// 출력값: 표시 이름과 소유자 여부가 있는 구성원 목록
// 기능: 예시 구성원과 이 브라우저에서 참여한 계정을 함께 표시한다.
function getGroupRoster(group) {
  if (group.roster) return [...group.roster].sort((first, second) => Number(second.owner) - Number(first.owner));
  const sample = group.members.map((name, index) => ({ name, owner: group.ownerUsername == null && index === 0 }));
  const members = (group.localMembers ?? []).map(({ username, name }) => ({ name, owner: group.ownerUsername === username }));
  return [...members, ...sample].sort((first, second) => Number(second.owner) - Number(first.owner));
}

// 입력값: 참여 중인 그룹
// 출력값: 없음
// 기능: 이전 그룹에서 열었던 탭과 안내 상태를 초기화하고 상세 화면을 연다.
function showGroupDetail(group) {
  state.selectedGroupId = group.id;
  state.groupDetailTab = "events";
  state.groupNotice = "";
  state.groupLeaveOpen = false;
  state.currentView = "groupDetail";
}

// 입력값: 참여 중인 그룹
// 출력값: 없음
// 기능: 초대 코드 복사 성공 또는 직접 선택 안내를 표시한다.
async function copyGroupInviteCode(group) {
  let message = "초대 코드를 선택해서 복사해 주세요.";
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(group.code);
      message = "초대 코드를 복사했어요.";
    }
  } catch {
    // 브라우저에서 자동 복사를 허용하지 않으면 직접 선택할 수 있다.
  }
  if (state.currentView === "groupDetail" && state.selectedGroupId === group.id) {
    state.groupNotice = message;
    renderApp();
  }
}

// 입력값: 그룹 객체
// 출력값: 그룹 아이콘 HTML 문자열
// 기능: 선택한 대표 아이콘 또는 이름 첫 글자를 표시한다.
function renderGroupSymbol(group) {
  return `<span class="group-symbol color-${group.color}" aria-hidden="true">${group.icon ? icon(group.icon) : escapeAttribute(group.name.slice(0, 1))}</span>`;
}

// 입력값: 그룹 객체
// 출력값: 그룹 목록 카드 HTML 문자열
// 기능: 그룹 이름, 인원, 소유자 여부와 공유 일정 수를 보여 준다.
function renderGroupCard(group) {
  const seedTypes = { 1: "반", 2: "동아리", 3: "스터디", 4: "조별 과제" };
  return `<button class="group-card" type="button" data-action="open-group" data-group-id="${group.id}">
    <span class="group-list-icon">${icon(group.icon || "users")}</span>
    <span class="group-card-main"><strong>${escapeAttribute(group.name)}</strong><small>${escapeAttribute(group.type || seedTypes[group.id] || "그룹")} · 구성원 ${getGroupRoster(group).length}명 · 공유 일정 ${group.eventIds.length}개</small></span>${icon("chevron")}
  </button>`;
}

// 입력값: 그룹 추가 바텀시트에 표시할 탭
// 출력값: 그룹 목록 화면 HTML 문자열
// 기능: 참여 그룹을 확인하고 그룹 만들기 또는 코드 참여를 연다.
function renderGroups(sheet = "") {
  const groups = getMyGroups();
  return `<section class="screen groups-screen">
    <header class="board-page-header notice-upload-header" ${sheet ? "inert" : ""}><button type="button" data-action="navigate" data-view="my" aria-label="마이로 돌아가기">${icon("back")}</button><h1>공유 그룹</h1><button class="group-add-trigger" type="button" data-action="open-group-create" aria-label="그룹 추가">${icon("plus")}</button></header>
    <div class="groups-scroll" ${sheet ? "inert" : ""}>
      ${state.groupNotice ? `<p class="group-notice" role="status">${escapeAttribute(state.groupNotice)}</p>` : ""}
      ${groups.length ? `<div class="group-list">${groups.map(renderGroupCard).join("")}</div>` : '<p class="group-empty">아직 참여한 그룹이 없어요.</p>'}
      <button class="dashed-action" type="button" data-action="open-group-create">${icon("plus")}그룹 만들기 · 참여하기</button>
    </div>
    ${sheet ? `<div class="sheet-scrim" data-action="navigate" data-view="groups"></div>
      <section class="bottom-sheet group-modal-sheet" role="dialog" aria-modal="true" aria-label="그룹 만들기 또는 참여" tabindex="-1">
        <div class="sheet-handle"></div>
        <div class="segment-control group-segments" role="group" aria-label="그룹 추가 방법">
          <button class="${sheet === "create" ? "is-active" : ""}" type="button" data-action="open-group-create" aria-pressed="${sheet === "create"}">그룹 만들기</button>
          <button class="${sheet === "join" ? "is-active" : ""}" type="button" data-action="open-group-join" aria-pressed="${sheet === "join"}">초대 코드로 참여</button>
        </div>
        ${sheet === "create" ? renderGroupCreate() : renderGroupJoin()}
        <button class="group-close-button" type="button" data-action="navigate" data-view="groups">닫기</button>
      </section>` : ""}
  </section>`;
}

// 입력값: 없음
// 출력값: 그룹 만들기 폼 HTML 문자열
// 기능: 그룹 이름, 유형, 설명, 대표 아이콘과 기본 알림을 받는다.
function renderGroupCreate() {
  const draft = state.groupDraft;
  const types = ["반", "동아리", "스터디", "조별 과제", "기타"];
  const icons = [["users", "사람"], ["calendar", "달력"], ["lock", "자물쇠"], ["note", "노트"], ["timetable", "시간표"], ["bell", "알림"]];
  return `
      <form class="standalone-group-form" data-form="group" novalidate>
        <label class="board-input-card"><span>그룹 이름</span><input name="name" value="${escapeAttribute(draft.name)}" placeholder="예: 코딩 동아리" /></label>
        <fieldset><legend>그룹 유형</legend><div class="group-type-chips">${types.map((type) => `<button class="${draft.type === type ? "is-selected" : ""}" type="button" data-action="select-group-type" data-type="${type}" aria-pressed="${draft.type === type}">${type}</button>`).join("")}</div></fieldset>
        <details class="group-extra-fields" ${draft.extraOpen ? "open" : ""}><summary>설명·대표 아이콘·기본 알림</summary>
          <label class="board-input-card description-input"><span>그룹 설명</span><textarea name="description" placeholder="그룹을 소개해 주세요">${escapeAttribute(draft.description)}</textarea></label>
          <fieldset><legend>대표 아이콘</legend><div class="group-icon-picker">${icons.map(([name, title]) => `<button class="${draft.icon === name ? "is-selected" : ""}" type="button" data-action="select-group-icon" data-icon="${name}" aria-label="${title}" aria-pressed="${draft.icon === name}">${icon(name)}</button>`).join("")}</div></fieldset>
          <label class="inline-card-row"><span>그룹 일정 기본 알림</span><select name="alarm">${["알림 없음", "10분 전", "30분 전", "1시간 전"].map((alarm) => `<option ${draft.alarm === alarm ? "selected" : ""}>${alarm}</option>`).join("")}</select></label>
        </details>
        <p class="group-create-note">만들면 친구에게 공유할 초대 코드가 생겨요.</p>
        <p class="group-error" role="alert" ${state.groupError ? "" : "hidden"}>${escapeAttribute(state.groupError)}</p>
        <p class="submit-hint group-submit-hint" ${draft.name.trim() ? "hidden" : ""}>그룹 이름을 입력하면 만들 수 있어요.</p>
        <button class="primary-button" type="submit" ${draft.name.trim() ? "" : "disabled"}>만들기</button>
      </form>
    `;
}

// 입력값: 없음
// 출력값: 코드에 해당하는 그룹의 미리보기
// 기능: 참여 전 초대받은 그룹과 참여 여부를 표시한다.
function renderJoinPreview() {
  const group = findInvitedGroup(state.groupDraft.code);
  if (!group) return "";
  const joined = getMyGroups().some(({ id }) => id === group.id);
  return `<section class="join-preview">${renderGroupSymbol(group)}<h3>${escapeAttribute(group.name)}</h3><small>${joined ? "참여 중 · " : ""}구성원 ${getGroupRoster(group).length}명</small><p>${escapeAttribute(group.description)}</p></section>`;
}

// 입력값: 없음
// 출력값: 초대 코드 그룹 참여 폼 HTML 문자열
// 기능: 초대 코드를 확인한 후 사용자가 그룹에 참여하도록 연결한다.
function renderGroupJoin() {
  return `
      <form class="standalone-group-form join-group-form" data-form="group" novalidate>
        <label class="board-input-card"><span>초대 코드 또는 링크</span><input name="code" value="${escapeAttribute(state.groupDraft.code)}" placeholder="예: PL-7K2M-90" autocapitalize="characters" spellcheck="false" /></label>
        <div data-join-preview aria-live="polite">${renderJoinPreview()}</div>
        <p class="group-error" role="alert" ${state.groupError ? "" : "hidden"}>${escapeAttribute(state.groupError)}</p>
        <p class="submit-hint group-submit-hint" ${state.groupDraft.code.trim() ? "hidden" : ""}>초대 코드를 입력하면 참여할 수 있어요.</p>
        <button class="primary-button" type="submit" ${state.groupDraft.code.trim() ? "" : "disabled"}>그룹 참여하기</button>
      </form>
    `;
}

// 입력값: 그룹에 연결된 일정 ID
// 출력값: 공유 일정 목록 HTML 문자열
// 기능: 날짜와 시간순으로 공유 일정을 표시한다.
function renderGroupEvents(eventIds) {
  const events = state.events.filter((item) => eventIds.includes(item.id))
    .sort((first, second) => first.date.localeCompare(second.date) || (first.start ?? "").localeCompare(second.start ?? ""));
  if (!events.length) return '<p class="group-empty">아직 공유 일정이 없어요.</p>';
  return events.map((item) => `<button class="group-event-row" type="button" data-action="open-event" data-event-id="${item.id}"><span>${escapeAttribute(item.date.slice(5).replace("-", "/"))}</span><span><strong>${escapeAttribute(item.title)}</strong><small>${escapeAttribute(item.allDay ? "종일" : item.start)}${item.location ? ` · ${escapeAttribute(item.location)}` : ""}</small></span>${icon("chevron")}</button>`).join("");
}

// 입력값: 없음
// 출력값: 선택한 그룹 상세 화면 HTML 문자열
// 기능: 참여 그룹에서 공유 일정, 구성원과 초대 정보를 확인하게 한다.
function renderGroupDetail() {
  const group = getMyGroups().find(({ id }) => id === state.selectedGroupId);
  if (!group) return renderGroups();
  const members = getGroupRoster(group);
  const tab = state.groupDetailTab;
  const visibleMembers = tab === "members" ? members : members.slice(0, 3);
  const events = `<section class="group-section"><div class="group-section-heading"><h3>공유 일정</h3><button type="button" data-action="new-group-event">일정 추가</button></div><div class="group-event-list">${renderGroupEvents(group.eventIds)}</div></section>`;
  const roster = `<section class="group-section member-list-section">
    <div class="group-section-heading"><h3>구성원 ${members.length}명</h3>${members.length > 3 ? `<button type="button" data-action="set-group-detail-tab" data-tab="${tab === "members" ? "events" : "members"}">${tab === "members" ? "접기" : "전체 보기"}</button>` : ""}</div>
    ${visibleMembers.map(({ name, owner }) => `<div class="member-row"><span>${escapeAttribute(name.slice(0, 1))}</span><strong>${escapeAttribute(name)}</strong><em>${owner ? "소유자" : "구성원"}</em></div>`).join("")}
    </section>`;
  const info = `<section class="group-section group-info-section">
    <div class="group-section-heading"><h3>그룹 설정</h3></div>
    ${group.description ? `<p>${escapeAttribute(group.description)}</p>` : ""}
    <label class="group-notification-toggle">${icon("bell")}<span>그룹 일정 알림</span><input type="checkbox" data-action="toggle-current-group-notification" ${group.notifications !== false ? "checked" : ""} /></label>
    <button class="leave-group-button" type="button" data-action="leave-group">그룹 나가기</button>
  </section>`;
  return `<section class="screen group-detail-screen">
    <header class="board-page-header notice-upload-header" ${state.groupLeaveOpen ? "inert" : ""}>
      <button type="button" data-action="navigate" data-view="groups" aria-label="공유 그룹으로 돌아가기">${icon("back")}</button><h1>${escapeAttribute(group.name)}</h1>
      <button class="group-add-trigger" type="button" data-action="set-group-detail-tab" data-tab="${tab === "info" ? "events" : "info"}" aria-label="그룹 설정" aria-expanded="${tab === "info"}">${icon(tab === "info" ? "close" : "more")}</button>
    </header>
    <div class="group-detail-scroll" ${state.groupLeaveOpen ? "inert" : ""}>
      <div class="invite-code-card"><div><small>초대 코드</small><strong class="invite-code-value">${escapeAttribute(group.code)}</strong></div><button type="button" data-action="copy-group-code" aria-label="초대 코드 복사">${icon("link")}복사</button></div>
      ${state.groupNotice ? `<p class="group-notice" role="status">${escapeAttribute(state.groupNotice)}</p>` : ""}
      ${tab === "info" ? info : ""}
      ${events}${roster}
    </div>
    ${state.groupLeaveOpen ? `<div class="sheet-scrim" data-action="cancel-leave-group"></div><section class="confirm-dialog" role="alertdialog" aria-modal="true" aria-label="그룹 나가기 확인"><h2>그룹에서 나갈까요?</h2><p>초대 코드로 다시 참여할 수 있어요.</p><div><button type="button" data-action="cancel-leave-group">취소</button><button class="danger-button" type="button" data-action="confirm-leave-group">나가기</button></div></section>` : ""}
  </section>`;
}

// 입력값: 없음
// 출력값: 그룹 공유 선택 팝업 HTML 문자열
// 기능: 참여 중인 그룹을 골라 일정을 공유하거나 공유를 해제한다.
function renderShareGroupDialog() {
  if (!state.groupShareOpen) return "";
  const groups = getMyGroups();
  const groupEvent = state.events.find(({ id }) => id === state.selectedEventId)?.category === "그룹";
  const selectedIds = state.selectedShareGroupIds;
  return `
    <div class="sheet-scrim" data-action="close-share-groups"></div>
    <section class="bottom-sheet share-groups-sheet" role="dialog" aria-modal="true" aria-label="그룹에 공유">
      <div class="sheet-handle"></div>
      <div class="sheet-title-row"><h2>그룹에 공유</h2><button type="button" data-action="close-share-groups" aria-label="닫기">${icon("close")}</button></div>
      <p class="share-help">${groupEvent ? "그룹 일정을 공유할 그룹을 한 곳 이상 골라 주세요." : "이 일정을 함께 볼 그룹을 골라 주세요."}</p>
      ${groups.length ? `<div class="share-group-list">${groups.map((group) => {
        const selected = selectedIds.includes(group.id);
        return `<button class="${selected ? "is-selected" : ""}" type="button" data-action="toggle-share-group" data-group-id="${group.id}" aria-pressed="${selected}">${renderGroupSymbol(group)}<span><strong>${escapeAttribute(group.name)}</strong><small>${getGroupRoster(group).length}명</small></span><i>${selected ? icon("check") : ""}</i></button>`;
      }).join("")}</div><button class="primary-button" type="button" data-action="confirm-share-groups" ${groupEvent && !selectedIds.length ? "disabled" : ""}>${selectedIds.length ? "공유 설정 저장" : "공유 해제"}</button>` : '<p class="group-empty">마이에서 그룹을 만들거나 참여해 주세요.</p>'}
    </section>`;
}

// 입력값: 계정 이메일 주소
// 출력값: 이메일 형식의 유효 여부
// 기능: 가입과 비밀번호 찾기에서 입력한 이메일 형식을 확인한다.
function isAccountEmailValid(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
}

// 입력값: 가입 비밀번호
// 출력값: 조건별(letter, number, length) 충족 여부 객체
// 기능: 비밀번호가 영문, 숫자, 길이 조건을 각각 만족하는지 검사한다.
function getPasswordRules(password) {
  return { letter: /[A-Za-z]/.test(password), number: /\d/.test(password), length: password.length >= 8 };
}

// 입력값: 가입 비밀번호
// 출력값: 비밀번호 조건 체크 목록 HTML 문자열
// 기능: 조건을 충족한 항목만 체크 표시가 켜지는 목록을 만든다.
function renderPasswordRules(password) {
  const rules = getPasswordRules(password);
  const labels = [["letter", "영문 포함"], ["number", "숫자 포함"], ["length", "8자 이상"]];
  return `<ul class="auth-password-rules" id="signup-password-guide" aria-label="비밀번호 조건">${labels.map(([rule, label]) => `<li data-rule="${rule}" class="${rules[rule] ? "is-met" : ""}"><i>${icon("check")}</i>${label}</li>`).join("")}</ul>`;
}

// 입력값: 가입 비밀번호
// 출력값: 비밀번호 조건 충족 여부
// 기능: 가입에 사용하는 길이와 문자 조건을 검사한다.
function isSignupPasswordValid(password) {
  return Object.values(getPasswordRules(password)).every(Boolean);
}

// 입력값: 없음
// 출력값: 로그인 입력 완료 여부
// 기능: 아이디와 비밀번호 입력을 확인한다.
function isLoginReady() {
  return Boolean(state.login.username.trim() && state.login.password);
}

// 입력값: 없음
// 출력값: 회원가입 입력값의 유효 여부
// 기능: 가입에 필요한 아이디, 이메일, 비밀번호를 확인한다.
function isSignupValid() {
  const { username, email, password } = state.signup;
  return Boolean(username.trim() && isAccountEmailValid(email) && isSignupPasswordValid(password));
}

// 입력값: 없음
// 출력값: 비밀번호 찾기 입력값의 유효 여부
// 기능: 재설정 요청 확인 화면으로 가기 전에 가입 아이디와 이메일을 확인한다.
function isPasswordResetValid() {
  const { username, email } = state.passwordReset;
  return Boolean(username.trim() && isAccountEmailValid(email));
}

// 입력값: 미리보기 계정 아이디와 이메일
// 출력값: 없음
// 기능: 입력한 아이디와 이메일을 마이와 설정에 표시할 프로필로 설정한다.
function initializeProfile(username, email = "") {
  state.profile = { username, email, name: "", school: "", grade: "" };
  state.groups.forEach(restoreGroupMembership);
  for (const item of state.events) {
    if (item.temporary && item.createdBy === undefined) item.createdBy = username;
  }
}

// 입력값: 없음
// 출력값: 홈 인사에 쓸 이름
// 기능: 서버 연동 모드에서는 내 프로필 이름을, 로컬 미리보기에서는 기본 이름을 쓴다.
function getGreetingName() {
  const name = state.profile.name.trim() || state.profile.username;
  return name || (api ? "" : "서희");
}

// 입력값: GET /api/users/me 응답
// 출력값: 없음
// 기능: 서버의 내 정보를 화면의 프로필 상태로 옮긴다.
function applyProfile(me) {
  state.profile = { id: me.id, username: me.username || "", name: me.name || "", email: me.email || "", school: me.school || "", grade: me.grade || "" };
}

// 입력값: 서버 내 정보
// 출력값: 없음
// 기능: 로그인·가입·새로고침 복원 뒤 프로필을 적용하고 홈 데이터를 불러온다.
async function enterApp(me) {
  applyProfile(me);
  state.login = { username: "", password: "" };
  state.signup = { username: "", email: "", password: "" };
  state.passwordVisibility = { login: false, signup: false };
  state.authError = "";
  state.signupError = "";
  state.selectedDate = deviceTodayKey;
  const target = parseViewHash(window.location?.hash);
  state.currentView = target && !target.id ? target.view : "home";
  const loadAndRestore = async () => {
    await loadAllData();
    if (target?.id) await openHashTarget(target);
  };
  await runServerTask(loadAndRestore, { retry: loadAllData });
  state.hashReady = true;
  renderApp();
}

// 입력값: 없음
// 출력값: 현재 화면을 새로고침 뒤에 다시 열 수 있는 주소 해시(예: #calendar, #event/5)
// 기능: 목록·상세 화면은 그대로 가리키고, 작성 중인 폼·사진 분석·촬영 같은 화면은 부모 화면을 가리킨다.
function getViewHash() {
  const parents = {
    eventForm: "calendar", upload: "home", camera: "home", cameraReview: "home", extractionResults: "home", search: "home",
    profileEdit: "my", groupCreate: "groups", groupJoin: "groups", timetableSettings: "timetable",
    timetableImport: state.timetableImport?.returnView === "my" ? "my" : "timetable",
  };
  const view = state.currentView;
  if (view === "eventDetail" && state.selectedEventId !== null) return `#event/${state.selectedEventId}`;
  if (view === "groupDetail" && state.selectedGroupId !== null) return `#group/${state.selectedGroupId}`;
  const shown = restorableViewHashes[view] ? view : (parents[view] ?? "home");
  return `#${restorableViewHashes[shown] ?? "home"}`;
}

// 입력값: 주소 해시 문자열
// 출력값: { view, id } 또는 null(해시가 없거나 알 수 없을 때)
// 기능: 해시가 가리키는 화면과 일정·그룹 id를 읽는다. 복원할 수 없는 화면 이름은 무시한다.
function parseViewHash(hash) {
  const match = /^#([a-z-]+)(?:\/(\d+))?$/u.exec(hash ?? "");
  if (!match) return null;
  const [, name, rawId] = match;
  if (name === "event" || name === "group") return rawId ? { view: name === "event" ? "eventDetail" : "groupDetail", id: Number(rawId) } : null;
  const view = Object.keys(restorableViewHashes).find((key) => restorableViewHashes[key] === name);
  return view && !rawId ? { view, id: null } : null;
}

// 입력값: 일정 화면 id
// 출력값: 불러온 일정 객체 또는 null
// 기능: 목록에 없는 일정이면 서버에서 단건·기간 조회로 찾아 상세 화면에 쓸 수 있게 한다.
async function findEventForHash(id) {
  let item = state.events.find((entry) => entry.id === id);
  if (item) return item;
  let dateKey = "";
  if (id >= 100000000) {
    const digits = String(id % 100000000).padStart(8, "0");
    dateKey = `${digits.slice(0, 4)}-${digits.slice(4, 6)}-${digits.slice(6)}`;
  } else {
    try {
      dateKey = serverMappers.toKstParts((await api.getEvent(id)).startsAt).date;
    } catch (error) {
      if (error?.code === "UNAUTHORIZED") throw error;
      return null;
    }
  }
  await loadEvents(dateKey);
  item = state.events.find((entry) => entry.id === id);
  return item ?? null;
}

// 입력값: parseViewHash 결과
// 출력값: 없음
// 기능: 해시가 가리키는 화면으로 이동한다. 일정·그룹이 없으면 홈(그룹은 목록)으로 간다.
async function openHashTarget(target) {
  if (!target.id) state.currentView = target.view;
  state.addMenuOpen = false;
  state.eventDeleteOpen = false;
  state.classEditorOpen = false;
  state.groupLeaveOpen = false;
  state.groupShareOpen = false;
  if (target.view === "eventDetail") {
    const item = await findEventForHash(target.id);
    if (!item) {
      state.currentView = "home";
      return;
    }
    const [year, month, day] = item.date.split("-").map(Number);
    state.selectedEventId = item.id;
    state.eventDetailReturnView = "calendar";
    state.calendarYear = year;
    state.calendarMonth = month;
    state.calendarSelectedDay = day;
    state.currentView = "eventDetail";
  } else if (target.view === "groupDetail") {
    const exists = state.groups.some((group) => group.id === target.id);
    if (exists) state.selectedGroupId = target.id;
    state.currentView = exists ? "groupDetail" : "groups";
  } else {
    state.currentView = target.view;
  }
}

// 입력값: 없음
// 출력값: 없음
// 기능: 로그인한 뒤 화면이 바뀌면 주소 해시를 맞춘다. 처음이거나 해시가 비어 있으면 기록을 덮어쓰고, 이후에는 뒤로 가기가 되도록 기록을 쌓는다.
function syncViewHash() {
  if (!api || !state.hashReady || state.booting || !state.profile.id || !window.location || !window.history) return;
  const hash = getViewHash();
  if (window.location.hash === hash) return;
  if (parseViewHash(window.location.hash)) window.history.pushState(null, "", hash);
  else window.history.replaceState(null, "", hash);
}

// 입력값: 없음
// 출력값: 없음
// 기능: 뒤로 가기나 주소 직접 수정으로 해시가 바뀌면 그 화면으로 이동한다. 알 수 없는 해시는 홈으로 간다.
function handleHashChange() {
  if (!api || !state.hashReady || state.booting || !state.profile.id) return;
  if (window.location.hash === getViewHash()) return;
  const target = parseViewHash(window.location.hash) ?? { view: "home", id: null };
  if (!target.id) {
    void openHashTarget(target).then(renderApp);
    return;
  }
  state.hashReady = false;
  void runServerTask(() => openHashTarget(target), {
    onError: () => {
      state.currentView = "home";
      return true;
    },
  }).finally(() => {
    state.hashReady = true;
    renderApp();
  });
}

// 입력값: 없음
// 출력값: 없음
// 기능: 입력한 아이디와 비밀번호로 서버에 로그인하고 틀리면 로그인 화면에 이유를 보인다.
async function loginWithServer() {
  const { username, password } = state.login;
  state.authError = "";
  const me = await runServerTask(() => api.login(username.trim(), password), {
    onError: (error) => {
      state.authError = planitApi.getErrorMessage(error);
      return true;
    },
  });
  if (me) await enterApp(me);
}

// 입력값: 없음
// 출력값: 없음
// 기능: 약관 동의 내용과 함께 회원가입을 요청하고 성공하면 바로 로그인한다. 실패하면 가입 화면에 이유를 보인다.
async function signupWithServer() {
  if (!isSignupValid() || !state.terms.service || !state.terms.privacy) return;
  const { username, email, password } = state.signup;
  state.signupError = "";
  const agreements = { service: state.terms.service, privacy: state.terms.privacy, notification: state.terms.notification };
  const me = await runServerTask(() => api.signup({ username: username.trim(), email: email.trim(), password, agreements }), {
    onError: (error) => {
      state.signupError = planitApi.getErrorMessage(error);
      state.currentView = "signup";
      return true;
    },
  });
  if (me) await enterApp(me);
}

// 입력값: 없음
// 출력값: 없음
// 기능: 서버에 로그아웃을 알리고 화면의 개인 데이터를 모두 비운다.
async function logoutFromServer() {
  await api.logout();
  state.hashReady = false;
  window.history?.replaceState(null, "", `${window.location?.pathname ?? ""}${window.location?.search ?? ""}`);
  resetServerData();
  state.currentView = "login";
  state.login = { username: "", password: "" };
  state.passwordVisibility.login = false;
  state.groupShareOpen = false;
  state.groupLeaveOpen = false;
  state.dataStatus = { loading: 0, error: "" };
  renderApp();
}

// 입력값: 없음
// 출력값: 없음
// 기능: 이름·학교·학년을 서버에 저장하고 실패하면 서버의 값으로 되돌린다.
async function saveProfileToServer() {
  const { name, school, grade } = state.profile;
  const saved = await runServerTask(async () => {
    const me = await api.updateMe({ name: name.trim() || state.profile.username, school: school.trim(), grade });
    applyProfile(me);
    return true;
  }, {
    onError: (error) => {
      state.dataStatus.error = planitApi.getErrorMessage(error);
      void api.getMe().then((me) => { applyProfile(me); renderApp(); }).catch(() => {});
      return false;
    },
  });
  if (saved) state.currentView = "settings";
  renderApp();
}

// 입력값: 없음
// 출력값: 없음
// 기능: 새로고침해도 저장된 리프레시 토큰으로 로그인 상태를 복원한다. 서버가 꺼져 있으면 안내만 띄운다.
async function bootstrapSession() {
  if (!api.hasSession()) return;
  state.booting = true;
  renderApp();
  try {
    const me = await api.restoreSession();
    if (me) await enterApp(me);
  } catch (error) {
    state.dataStatus.error = planitApi.getErrorMessage(error);
  } finally {
    state.booting = false;
    renderApp();
  }
}

// 입력값: 없음
// 출력값: 없음
// 기능: 로그인 직후 시간표·그룹·일정·알림을 서버에서 한 번에 불러온다.
async function loadAllData() {
  await Promise.all([loadTimetable(), loadGroups(), loadEvents(state.selectedDate)]);
  await loadNotifications();
}

// 입력값: 없음
// 출력값: 없음
// 기능: 발송된 알림을 서버에서 받아 일정 제목이 들어간 문구로 바꾼다. 불러온 기간 밖의 일정 제목은 하나씩 조회한다.
async function loadNotifications() {
  const rawNotifications = await api.listNotifications("SENT");
  const titles = new Map(state.events.map((item) => [item.serverId, item.title]));
  const missingIds = [...new Set(rawNotifications.map(({ eventId }) => eventId).filter((id) => id && !titles.has(id)))];
  await Promise.all(missingIds.map((id) => api.getEvent(id).then((item) => titles.set(id, item.title)).catch(() => {})));
  state.notifications = rawNotifications.map((item) => serverMappers.notificationFromServer(item, titles)).sort((first, second) => second.id - first.id);
}

// 입력값: 밀리초
// 출력값: 그만큼 기다렸다가 풀리는 Promise
// 기능: 분석 결과를 확인하는 간격만큼 기다린다.
function waitForMilliseconds(milliseconds) {
  return new Promise((resolve) => { window.setTimeout(resolve, milliseconds); });
}

// 입력값: 현재 업로드 상태 객체
// 출력값: 없음
// 기능: 분석 중인 요청이 화면에서 취소되거나 바뀌지 않았는지 확인하며 2초마다 결과를 조회한다. 90초가 지나면 시간 초과 화면을 보인다.
async function pollAnalysis(upload) {
  const intervalMs = window.PLANIT_ANALYSIS_POLL_MS ?? 2000;
  const limitMs = window.PLANIT_ANALYSIS_TIMEOUT_MS ?? 90000;
  let networkFailures = 0;
  const isCurrent = () => state.upload === upload && upload.status === "analyzing";
  while (isCurrent()) {
    if (Date.now() - upload.startedAt > limitMs) {
      upload.status = "timeout";
      renderApp();
      return;
    }
    let analysis = null;
    try {
      analysis = await api.getAnalysis(upload.analysisId);
      networkFailures = 0;
    } catch (error) {
      if (error.code === "UNAUTHORIZED") return;
      networkFailures += 1;
      if (error.code !== "NETWORK" || networkFailures >= 3) {
        if (isCurrent()) showAnalysisFailure(upload, error.code, planitApi.getErrorMessage(error), true);
        return;
      }
    }
    if (!isCurrent()) return;
    if (analysis?.status === "needs_review") {
      applyAnalysisResult(upload, analysis);
      return;
    }
    if (analysis?.status === "failed") {
      showAnalysisFailure(upload, analysis.failureCode, planitApi.getErrorMessage(analysis.failureCode || "AI_PROVIDER_ERROR"), !["IMAGE_MISSING", "IMAGE_DELETED"].includes(analysis.failureCode));
      return;
    }
    await waitForMilliseconds(intervalMs);
  }
}

// 입력값: 업로드 상태 객체, 실패 코드, 사용자 문구, 다시 시도 가능 여부
// 출력값: 없음
// 기능: 분석 실패를 업로드 화면의 오류 상태로 바꾼다.
function showAnalysisFailure(upload, failureCode, message, retriable) {
  Object.assign(upload, { status: "error", failureCode: failureCode || "", error: message, retriable });
  renderApp();
}

// 입력값: 업로드 상태 객체, 서버의 needs_review 분석 응답
// 출력값: 없음
// 기능: 후보가 있으면 결과 확인 화면으로, 없으면 경고와 함께 빈 결과 화면으로 보낸다.
function applyAnalysisResult(upload, analysis) {
  upload.warnings = analysis.warnings || [];
  state.extractionCandidates = analysis.candidates.map(serverMappers.candidateFromServer);
  if (!state.extractionCandidates.length) {
    upload.status = "empty";
  } else {
    upload.status = "preview";
    state.currentView = "extractionResults";
  }
  renderApp();
}

// 입력값: 분석할 사진이 담긴 업로드 상태 객체
// 출력값: 없음
// 기능: 사진을 서버에 올리거나(처음), 이전 분석을 다시 시도하거나(실패), 이어서 기다리며(시간 초과) 분석 결과를 받는다.
async function startImageAnalysis(upload) {
  if (!upload.file && !upload.analysisId) {
    showAnalysisFailure(upload, "IMAGE_MISSING", planitApi.getErrorMessage("IMAGE_MISSING"), false);
    return;
  }
  const resumeOnly = upload.analysisId && upload.status === "timeout";
  const retryFailed = upload.analysisId && upload.status === "error" && upload.failureCode;
  state.currentView = "upload";
  Object.assign(upload, { status: "analyzing", error: "", failureCode: "", startedAt: Date.now() });
  renderApp();
  try {
    if (!upload.analysisId) upload.analysisId = (await api.createAnalysis(upload.file)).id;
    else if (retryFailed && !resumeOnly) await api.retryAnalysis(upload.analysisId);
  } catch (error) {
    if (error.code !== "UNAUTHORIZED" && state.upload === upload) showAnalysisFailure(upload, error.code, planitApi.getErrorMessage(error), error.code !== "IMAGE_DELETED");
    return;
  }
  await pollAnalysis(upload);
}

// 입력값: 수정한 후보와 편집창의 입력 초안
// 출력값: 없음
// 기능: 수정한 값을 서버 후보에 저장한다. 사용자가 확인했으므로 모호함 표시는 모두 해제한다.
async function saveCandidateToServer(candidate, draft) {
  const merged = { ...candidate, ...draft, title: draft.title.trim(), endDate: draft.date !== candidate.date ? "" : candidate.endDate };
  const updated = await runServerTask(() => api.updateCandidate(state.upload.analysisId, candidate.serverId, serverMappers.candidateToUpdateBody(merged, candidate.uncertainRaw)), {
    onError: (error) => {
      state.candidateFormError = planitApi.getErrorMessage(error);
      return true;
    },
  });
  if (!updated) return;
  Object.assign(candidate, serverMappers.candidateFromServer(updated), { selected: candidate.selected, errors: [] });
  state.candidateDraft = null;
  state.editingCandidateId = null;
  renderApp();
}

// 입력값: 없음
// 출력값: 없음
// 기능: 선택한 후보를 서버에서 일정으로 확정한다. 서버가 거절하면 후보마다 이유를 해당 항목 옆에 보인다.
async function confirmCandidatesOnServer() {
  const selected = state.extractionCandidates.filter((candidate) => candidate.selected);
  if (!selected.length) return;
  state.extractionCandidates.forEach((candidate) => { candidate.errors = []; });
  const confirmed = await runServerTask(async () => {
    await api.confirmAnalysis(state.upload.analysisId, selected.map(({ serverId }) => serverId));
    const saved = [...selected].sort((first, second) => first.date.localeCompare(second.date));
    await loadEvents(saved[0].date);
    const [year, month, day] = saved[0].date.split("-").map(Number);
    state.calendarYear = year;
    state.calendarMonth = month;
    state.calendarSelectedDay = day;
    state.calendarFilter = "all";
    state.registrationComplete = saved;
    return true;
  }, {
    onError: (error) => {
      if (error.code !== "CANDIDATE_VALIDATION_FAILED") return false;
      for (const item of error.details?.errors ?? []) {
        const candidate = state.extractionCandidates.find(({ serverId }) => serverId === item.candidateId);
        if (candidate) candidate.errors.push({ code: item.code, message: planitApi.getCandidateErrorMessage(item.code) });
      }
      state.dataStatus.error = planitApi.getErrorMessage(error);
      return true;
    },
  });
  if (confirmed) renderApp();
}

// 입력값: 읽음 처리할 알림 항목 목록
// 출력값: 없음
// 기능: 화면에서 먼저 읽음으로 바꾸고 서버에 저장한다. 실패하면 안 읽음으로 되돌리고 안내한다.
async function markNotificationsRead(items) {
  const targets = items.filter((item) => item && !item.isRead);
  if (!targets.length) return;
  targets.forEach((item) => { item.isRead = true; });
  renderApp();
  try {
    await Promise.all(targets.map((item) => api.readNotification(item.id)));
  } catch (error) {
    if (error.code !== "UNAUTHORIZED") {
      targets.forEach((item) => { item.isRead = false; });
      state.dataStatus.error = planitApi.getErrorMessage(error);
    }
    renderApp();
  }
}

// 입력값: 없음
// 출력값: 없음
// 기능: 내가 속한 그룹과 구성원을 서버에서 받아 화면의 그룹 목록으로 바꾸고 일정과 다시 연결한다.
async function loadGroups() {
  const teams = await api.listTeams();
  const memberLists = await Promise.all(teams.map((team) => api.listTeamMembers(team.id).catch(() => [])));
  state.groups = teams.map((team, index) => serverMappers.groupFromServer(team, memberLists[index], state.groups.find(({ id }) => id === team.id)));
  linkGroupEvents();
}

// 입력값: 없음
// 출력값: 없음
// 기능: 지금 보던 달을 기준으로 일정을 다시 불러온다(그룹 참여·탈퇴로 보이는 일정이 달라질 때 쓴다).
async function reloadEvents() {
  await loadEvents(state.eventWindowCenter ? `${state.eventWindowCenter}-01` : state.selectedDate);
}

// 입력값: 초대 코드 또는 초대 링크 문자열
// 출력값: 앞뒤 공백을 뺀 초대 코드 (링크면 안의 코드)
// 기능: 링크의 invite·code 값이나 # 뒤 코드를 꺼내 코드 입력과 같은 방식으로 다룬다.
function parseInviteCode(value) {
  let code = value.trim();
  if (/^https?:\/\//i.test(code)) {
    try {
      const url = new URL(code);
      code = url.searchParams.get("invite") || url.searchParams.get("code") || url.hash.replace(/^#(?:invite=)?/i, "");
    } catch {
      return "";
    }
  }
  return code.trim();
}

// 입력값: 없음
// 출력값: 없음
// 기능: 입력한 이름과 설명으로 그룹을 만들고 초대 코드가 보이는 그룹 설정 탭을 연다.
async function createGroupOnServer() {
  const draft = state.groupDraft;
  state.groupError = "";
  let team = null;
  const created = await runServerTask(async () => {
    team = await api.createTeam({ name: draft.name.trim(), description: draft.description.trim(), color: "violet" });
    await loadGroups();
    return true;
  }, {
    onError: (error) => {
      state.groupError = planitApi.getErrorMessage(error);
      return true;
    },
  });
  const group = created ? state.groups.find(({ id }) => id === team.id) : null;
  if (!group) return;
  Object.assign(group, { type: draft.type, icon: draft.icon });
  showGroupDetail(group);
  state.groupDetailTab = "info";
  state.groupDraft = createGroupDraft();
  renderApp();
}

// 입력값: 없음
// 출력값: 없음
// 기능: 초대 코드로 그룹에 참여한다. 없는 코드, 이미 참여한 그룹, 너무 많은 시도는 입력창 아래에 이유를 보인다.
async function joinGroupOnServer() {
  state.groupError = "";
  let team = null;
  const joined = await runServerTask(async () => {
    team = await api.joinTeam(parseInviteCode(state.groupDraft.code));
    await loadGroups();
    await reloadEvents();
    return true;
  }, {
    onError: (error) => {
      state.groupError = planitApi.getErrorMessage(error);
      return true;
    },
  });
  const group = joined ? state.groups.find(({ id }) => id === team.id) : null;
  if (!group) return;
  showGroupDetail(group);
  state.groupDraft = createGroupDraft();
  renderApp();
}

// 입력값: 나갈 그룹
// 출력값: 없음
// 기능: 내 계정을 그룹에서 빼고 목록과 일정을 다시 불러온다.
async function leaveGroupOnServer(group) {
  await runServerTask(async () => {
    await api.leaveTeam(group.id, state.profile.id);
    state.groupLeaveOpen = false;
    state.groupNotice = `${group.name} 그룹에서 나왔어요.`;
    state.currentView = "groups";
    await loadGroups();
    await reloadEvents();
  }, {
    onError: (error) => {
      state.groupLeaveOpen = false;
      state.dataStatus.error = planitApi.getErrorMessage(error);
      return true;
    },
  });
}

// 입력값: 없음
// 출력값: 없음
// 기능: 서버에 저장된 시간표(수업·교시 시간·점심·조회/청소/종례)를 받아 화면 상태로 바꾼다.
async function loadTimetable() {
  Object.assign(state, serverMappers.timetableFromServer(await api.getTimetable(), defaultTimetableSettings));
}

let timetableSaveQueue = Promise.resolve();
// 입력값: 없음
// 출력값: 저장이 끝나면 풀리는 Promise
// 기능: 화면의 시간표 전체를 서버에 저장한다. 연속 저장은 순서대로 처리하고, 실패하면 서버의 값으로 되돌린다.
function saveTimetableToServer() {
  timetableSaveQueue = timetableSaveQueue.then(async () => {
    let failed = false;
    await runServerTask(async () => {
      Object.assign(state, serverMappers.timetableFromServer(await api.saveTimetable(serverMappers.timetableToServer(state)), defaultTimetableSettings));
      return true;
    }, {
      onError: (error) => {
        failed = true;
        state.dataStatus.error = `시간표를 저장하지 못했어요. ${planitApi.getErrorMessage(error)}`;
        return true;
      },
    });
    if (failed) {
      try {
        await loadTimetable();
      } catch {
        // 되돌리기에 실패해도 위의 저장 실패 안내가 남는다.
      }
      renderApp();
    }
  });
  return timetableSaveQueue;
}

// 입력값: 기준 날짜 YYYY-MM-DD
// 출력값: 서버에서 한 번에 조회할 기간(from, to)과 기준 월(center)
// 기능: 기준 월의 앞뒤 한 달씩, 최대 366일 제한 안의 조회 기간을 만든다.
function getEventWindow(dateKey) {
  const [year, month] = dateKey.split("-").map(Number);
  const from = new Date(Date.UTC(year, month - 2, 1)).toISOString().slice(0, 10);
  const to = new Date(Date.UTC(year, month + 1, 0)).toISOString().slice(0, 10);
  return { from, to, center: `${year}-${String(month).padStart(2, "0")}` };
}

let eventLoadSequence = 0;
// 입력값: 기준 날짜 YYYY-MM-DD
// 출력값: 없음
// 기능: 기준 월 앞뒤 한 달의 일정을 서버에서 받아 화면 일정으로 바꾼다. 늦게 도착한 이전 요청의 결과는 버린다.
async function loadEvents(dateKey) {
  const sequence = ++eventLoadSequence;
  const { from, to, center } = getEventWindow(dateKey);
  const rawEvents = await api.listEvents(from, to);
  if (sequence !== eventLoadSequence) return;
  state.events = rawEvents.map((item) => serverMappers.eventFromServer(item, state.profile.id));
  state.eventWindowCenter = center;
  linkGroupEvents();
}

// 입력값: 없음
// 출력값: 없음
// 기능: 각 그룹에 속한 일정(그룹 일정과 공유받은 일정)의 id를 다시 계산한다.
function linkGroupEvents() {
  for (const group of state.groups) {
    group.eventIds = state.events.filter((item) => item.teamId === group.id || item.sharedTeamIds?.includes(group.id)).map((item) => item.id);
  }
}

// 입력값: 없음
// 출력값: 없음
// 기능: 홈이나 캘린더가 지금 보는 달이 불러온 기간 밖이면 그 달의 일정을 다시 불러온다.
function syncEventWindow() {
  if (!api || !state.profile.id || state.booting) return;
  const dateKey = state.currentView === "calendar" ? toDateKey(state.calendarYear, state.calendarMonth, 1) : state.currentView === "home" ? state.selectedDate : "";
  if (!dateKey || dateKey.slice(0, 7) === state.eventWindowCenter) return;
  const load = () => loadEvents(dateKey);
  void runServerTask(load, { retry: load });
}

// 입력값: 숫자 배열 두 개
// 출력값: 같은 값을 담고 있는지 여부
// 기능: 공유 그룹 목록이 바뀌었는지 순서와 상관없이 비교한다.
function hasSameIds(first, second) {
  return first.length === second.length && first.every((id) => second.includes(id));
}

// 입력값: 입력한 일정 값, 선택한 공유 그룹, 수정 중인 기존 일정(새 일정이면 undefined)
// 출력값: 없음
// 기능: 일정을 서버에 저장하고(충돌이면 최신 내용을 다시 불러옴), 알림 시각과 공유 그룹을 이어서 저장한 뒤 상세 화면으로 간다.
async function saveEventToServer(eventData, selectedGroup, existing) {
  const editing = Boolean(existing);
  let saved = null;
  let conflicted = false;
  const stored = await runServerTask(async () => {
    const body = serverMappers.eventToServerBody(eventData, existing);
    saved = editing ? await api.updateEvent(existing.serverId, body) : await api.createEvent(body);
    return true;
  }, {
    onError: (error) => {
      if (error.code === "EVENT_VERSION_CONFLICT") {
        conflicted = true;
        state.dataStatus.error = planitApi.getErrorMessage(error);
      } else {
        state.eventFormError = planitApi.getErrorMessage(error);
      }
      return true;
    },
  });
  if (conflicted) {
    await runServerTask(() => loadEvents(existing.date));
    state.dataStatus.error = planitApi.getErrorMessage("EVENT_VERSION_CONFLICT");
    const latest = state.events.find((item) => item.serverId === existing.serverId && item.date === existing.date);
    state.selectedEventId = latest?.id ?? null;
    state.currentView = latest ? "eventDetail" : state.eventDetailReturnView;
    renderApp();
    return;
  }
  if (!stored) return;

  await runServerTask(async () => {
    try {
      const reminderAt = serverMappers.alarmToReminderAt(saved.startsAt, eventData.alarm);
      if (reminderAt || editing) await api.setEventSettings(saved.id, { hidden: existing?.hidden ?? false, reminderAt, personalMemo: existing?.personalMemo ?? null });
      const wanted = selectedGroup ? [selectedGroup.id] : [];
      const unchanged = hasSameIds(existing?.sharedTeamIds ?? [], wanted);
      if (!saved.teamId && !unchanged) await api.setEventShares(saved.id, wanted);
    } catch (error) {
      state.dataStatus.error = `일정은 저장했지만 알림·공유 설정은 저장하지 못했어요. ${planitApi.getErrorMessage(error)}`;
    }
    const error = state.dataStatus.error;
    await loadEvents(eventData.date);
    state.dataStatus.error = error;
    const [year, month, day] = eventData.date.split("-").map(Number);
    const item = state.events.find((entry) => entry.serverId === saved.id && entry.date === eventData.date) ?? state.events.find((entry) => entry.serverId === saved.id);
    if (!editing) state.eventDetailReturnView = state.eventReturnView;
    state.calendarYear = year;
    state.calendarMonth = month;
    state.calendarSelectedDay = day;
    state.calendarFilter = "all";
    state.selectedEventId = item?.id ?? null;
    state.currentView = item ? "eventDetail" : state.eventReturnView;
  });
}

// 입력값: 없음
// 출력값: 없음
// 기능: 선택한 일정을 서버에서 지우고 목록으로 돌아간다. 반복 일정은 시리즈 전체가 지워진다.
async function deleteEventOnServer() {
  const item = state.events.find(({ id }) => id === state.selectedEventId);
  if (!item || !canEditEvent(item)) return;
  await runServerTask(async () => {
    await api.deleteEvent(item.serverId);
    state.selectedEventId = null;
    state.eventDeleteOpen = false;
    state.currentView = state.eventDetailReturnView;
    await loadEvents(item.date);
  }, {
    onError: (error) => {
      state.eventDeleteOpen = false;
      state.dataStatus.error = planitApi.getErrorMessage(error);
      return true;
    },
  });
}

// 입력값: 공유를 바꿀 일정, 선택한 그룹 id 목록
// 출력값: 없음
// 기능: 일정의 공유 그룹을 서버에 통째로 저장하고 일정을 다시 불러온다.
async function saveEventSharesToServer(item, groupIds) {
  await runServerTask(async () => {
    await api.setEventShares(item.serverId, groupIds);
    state.groupShareOpen = false;
    await loadEvents(item.date);
  }, {
    onError: (error) => {
      state.groupShareOpen = false;
      state.dataStatus.error = planitApi.getErrorMessage(error);
      return true;
    },
  });
}

// 입력값: 없음
// 출력값: 없음
// 기능: 현재 화면 상태에 맞는 화면을 앱 프레임 안에 렌더링한다.
function renderApp() {
  if (state.currentView !== "camera" && state.camera) releaseCamera();
  const scrollAreas = { home: ".home-scroll", timetable: ".timetable-grid-wrap", timetableSettings: ".settings-content", extractionResults: ".result-scroll", eventForm: ".board-event-form" };
  const scrollSelector = scrollAreas[state.currentView];
  const scrollTop = scrollSelector ? app.querySelector?.(scrollSelector)?.scrollTop : undefined;
  const views = {
    login: renderLogin,
    signup: renderSignup,
    passwordReset: renderPasswordReset,
    terms: renderTerms,
    home: renderHome,
    timetable: renderTimetable,
    timetableImport: renderTimetableImport,
    timetableSettings: renderTimetableSettings,
    calendar: renderCalendar,
    eventDetail: renderEventDetail,
    eventForm: renderEventForm,
    upload: renderUpload,
    camera: renderCamera,
    cameraReview: renderCameraReview,
    extractionResults: renderExtractionResults,
    my: renderMy,
    settings: renderSettings,
    profileEdit: renderProfileEdit,
    notifications: renderNotifications,
    search: renderSearch,
    termsInfo: renderTermsInfo,
    groups: renderGroups,
    groupCreate: () => renderGroups("create"),
    groupJoin: () => renderGroups("join"),
    groupDetail: renderGroupDetail,
  };
  persistTemporaryData();
  syncViewHash();
  const screenHtml = state.booting ? renderBooting() : (views[state.currentView] ?? renderHome)();
  app.innerHTML = screenHtml + (api ? renderDataStatus() : "") + (state.toast ? `<div class="toast" role="status">${escapeAttribute(state.toast)}</div>` : "");
  if (scrollTop !== undefined) app.querySelector(scrollSelector).scrollTop = scrollTop;
  app.querySelector?.('[role="dialog"][tabindex="-1"]')?.focus({ preventScroll: true });
  if (state.currentView === "camera" && state.camera?.stream) {
    const video = app.querySelector("#live-camera");
    const captureButton = app.querySelector('[data-action="capture-camera"]');
    video.addEventListener("loadeddata", () => { captureButton.disabled = false; }, { once: true });
    video.srcObject = state.camera.stream;
  }
}

// 입력값: 로그인, 회원가입 또는 비밀번호 찾기 폼
// 출력값: 없음
// 기능: 입력하면서 도움말과 제출 버튼의 상태를 갱신한다.
function syncAccountForm(form) {
  const { form: formName } = form.dataset;
  const submitButton = form.querySelector('[type="submit"]');
  if (formName === "login") {
    submitButton.disabled = !isLoginReady();
    return;
  }

  const { email } = state[formName];
  const hasEmailError = Boolean(email.trim()) && !isAccountEmailValid(email);
  form.querySelector("#account-email").setAttribute("aria-invalid", String(hasEmailError));
  form.querySelector("#account-email-error").hidden = !hasEmailError;
  if (formName === "signup") {
    const rules = getPasswordRules(state.signup.password);
    form.querySelectorAll("#signup-password-guide [data-rule]").forEach((item) => item.classList.toggle("is-met", rules[item.dataset.rule]));
    submitButton.disabled = !isSignupValid();
  } else {
    submitButton.disabled = !isPasswordResetValid();
  }
}

// 입력값: 폼 입력 이벤트
// 출력값: 없음
// 기능: 로그인과 회원가입 입력값을 상태에 저장하고 버튼 상태를 즉시 갱신한다.
function handleInput(event) {
  const input = event.target.closest("input, select, textarea");
  const form = event.target.closest("form");
  if (!input) return;

  if (state.currentView === "search" && input.name === "schedule-search") {
    state.searchQuery = input.value;
    app.querySelector("[data-search-results]").innerHTML = renderSearchResults(state.searchQuery);
    return;
  }

  if (input.dataset.importField && state.currentView === "timetableImport") {
    updateTimetableImportInput(input);
    return;
  }

  if (input.dataset.candidateSelect && state.currentView === "extractionResults" && !state.registrationComplete) {
    const candidate = state.extractionCandidates.find(({ id }) => id === Number(input.dataset.candidateSelect));
    if (candidate) {
      candidate.selected = input.checked;
      renderApp();
      app.querySelector?.(`[data-candidate-select="${candidate.id}"]`)?.focus();
    }
    return;
  }

  if (input.dataset.timeField && input.dataset.timeKind) {
    if (!state.timetableTimeDraft) prepareTimetableTimeDraft();
    if (input.dataset.timeKind === "lunch") {
      state.timetableTimeDraft.lunch[input.dataset.timeField] = input.value;
    } else if (input.dataset.timeKind === "routine") {
      state.timetableTimeDraft.routines[input.dataset.routine][input.dataset.timeField] = input.value;
    } else {
      const period = state.timetableTimeDraft.periods.find((entry) => entry.period === Number(input.dataset.period));
      if (period) period[input.dataset.timeField] = input.value;
    }
    state.timetableTimeError = "";
    return;
  }

  if (input.dataset.dateTimeField && state.dateTimeDraft) {
    state.dateTimeDraft[input.dataset.dateTimeField] = input.type === "checkbox" ? input.checked : input.value;
    if (input.type === "checkbox") renderApp();
    return;
  }

  if (!form) return;

  const { form: formName } = form.dataset;
  if (["login", "signup", "passwordReset"].includes(formName)) {
    if (api && (state.authError || state.signupError)) {
      state.authError = "";
      state.signupError = "";
      form.querySelector?.(".auth-form-error")?.remove();
    }
    state[formName][input.name] = input.value;
    syncAccountForm(form);
    return;
  }

  if (formName === "profile") {
    state.profile[input.name] = input.value;
  }

  if (form.dataset.form === "class") {
    state.classDraft[input.name] = input.type === "checkbox" ? input.checked : input.value;
    if (input.name === "period" || input.name === "fixedTimeEnabled") {
      const afterSchool = Number(state.classDraft.period) === defaultAfterSchoolPeriod.period;
      const fixed = afterSchool && state.classDraft.fixedTimeEnabled;
      form.querySelector(".class-fixed-time").hidden = !afterSchool;
      const fields = form.querySelector(".class-fixed-fields");
      fields.hidden = !fixed;
      fields.disabled = !fixed;
      form.querySelector(".class-time-hint").textContent = fixed ? "이 수업은 아래 시간에 매주 표시돼요." : "기본 방과후 시간을 사용해요.";
    }
    state.classFormError = "";
    form.querySelector(".class-form-error")?.remove();
  }

  if (form.dataset.form === "event") {
    state.eventDraft[input.name] = input.value;
    const submitButton = app.querySelector('.event-submit[form="event-form"]');
    if (submitButton) submitButton.disabled = !state.eventDraft.title.trim();
    const hint = app.querySelector?.(".event-submit-hint");
    if (hint) hint.hidden = Boolean(state.eventDraft.title.trim());
  }
  if (form.dataset.form === "candidate" && state.candidateDraft) {
    state.candidateDraft[input.name] = input.value;
    state.candidateFormError = "";
    form.querySelector(".candidate-form-error").hidden = true;
    if (input.name === "date") {
      const valid = isValidDateKey(input.value);
      input.setAttribute("aria-invalid", String(!valid));
      form.querySelector("#candidate-date-help").hidden = valid;
    }
  }
  if (form.dataset.form === "group") {
    state.groupDraft[input.name] = input.value;
    state.groupError = "";
    const joining = state.currentView === "groupJoin";
    const filled = (joining ? state.groupDraft.code : state.groupDraft.name).trim();
    form.querySelector('[type="submit"]').disabled = !filled;
    const hint = form.querySelector(".group-submit-hint");
    if (hint) hint.hidden = Boolean(filled);
    const groupError = form.querySelector(".group-error");
    if (groupError) groupError.hidden = true;
    if (joining) form.querySelector("[data-join-preview]").innerHTML = renderJoinPreview();
  }
}

// 입력값: 폼 제출 이벤트
// 출력값: 없음
// 기능: 유효한 로그인은 홈으로, 유효한 회원가입 정보는 약관 화면으로 이동시킨다.
function handleSubmit(event) {
  const form = event.target.closest("form");
  if (!form) return;
  event.preventDefault();

  if (form.dataset.form === "timetable-import" && state.timetableImport?.stage === "review") {
    if (saveTimetableImport()) {
      if (api) void saveTimetableToServer();
      renderApp();
    } else {
      const error = form.querySelector(".timetable-import-error");
      error.textContent = state.timetableImport.error;
      error.hidden = false;
    }
    return;
  }

  if (form.dataset.form === "login" && isLoginReady() && api) {
    void loginWithServer();
    return;
  }

  if (form.dataset.form === "login" && isLoginReady()) {
    const username = state.login.username.trim();
    if (state.profile.username !== username) initializeProfile(username);
    state.login = { username, password: "" };
    state.passwordVisibility.login = false;
    state.currentView = "home";
    renderApp();
    return;
  }

  if (form.dataset.form === "signup" && isSignupValid()) {
    state.currentView = "terms";
    renderApp();
    return;
  }

  if (form.dataset.form === "passwordReset" && isPasswordResetValid()) {
    state.passwordReset.confirmed = true;
    renderApp();
    return;
  }

  if (form.dataset.form === "profile" && api) {
    void saveProfileToServer();
    return;
  }

  if (form.dataset.form === "profile") {
    state.currentView = "settings";
    renderApp();
  }


  if (form.dataset.form === "class") {
    const { day, period: periodValue, title, teacher, room, fixedTimeEnabled, fixedStart, fixedEnd } = state.classDraft;
    const subjectTitle = title.trim();
    const period = Number(periodValue);
    const afterSchool = period === defaultAfterSchoolPeriod.period;
    const editing = state.timetable.find(({ id }) => id === state.editingClassId);
    const availablePeriod = state.periodTimes.some((item) => item.period === period);
    const occupied = !afterSchool && state.timetable.some((item) => item.day === day && item.period === period && item.id !== editing?.id);
    const sameSlot = editing?.day === day && editing.period === period;
    state.classFormError = "";
    if (!subjectTitle || !timetableWeekdays.includes(day) || !availablePeriod) {
      state.classFormError = "과목명과 요일, 교시를 입력해 주세요.";
    } else if (occupied && !sameSlot) {
      state.classFormError = "이 요일과 교시에는 이미 수업이 있어요.";
    } else if (afterSchool && fixedTimeEnabled && (!fixedStart || !fixedEnd || fixedStart >= fixedEnd)) {
      state.classFormError = "시작 시간을 입력하고 그보다 늦은 종료 시간을 골라 주세요.";
    }
    if (state.classFormError) {
      renderApp();
      return;
    }
    const fixedTime = afterSchool && fixedTimeEnabled ? { start: fixedStart, end: fixedEnd } : null;
    const classData = { day, period, title: subjectTitle, teacher, room, fixedTime };
    if (editing) {
      Object.assign(editing, classData);
    } else {
      const id = Math.max(Date.now(), ...state.timetable.map((item) => item.id + 1));
      state.timetable.push({ id, ...classData });
    }
    state.selectedWeekday = day;
    state.classEditorOpen = false;
    if (api) void saveTimetableToServer();
    renderApp();
  }


  if (form.dataset.form === "event" && state.eventDraft.title.trim()) {
    const { sharedGroupId, ...eventData } = state.eventDraft;
    const selectedGroup = getMyGroups().find(({ id }) => String(id) === sharedGroupId);
    const [year, month, day] = eventData.date.split("-").map(Number);
    state.eventFormError = "";
    if (!isValidDateKey(eventData.date)) {
      state.eventFormError = "유효한 일정 날짜를 골라 주세요.";
    } else if (!eventData.allDay && (!eventData.start || eventData.end <= eventData.start)) {
      state.eventFormError = "시작 시간을 입력하고 그보다 늦은 종료 시간을 골라 주세요.";
    } else if (eventData.category === "그룹" && !selectedGroup) {
      state.eventFormError = "일정을 공유할 그룹을 선택해 주세요.";
    }
    if (state.eventFormError) {
      renderApp();
      return;
    }

    const editing = state.eventFormMode === "edit";
    const existing = editing ? getVisibleEvents().find(({ id }) => id === state.selectedEventId) : null;
    if (editing && !canEditEvent(existing)) return;
    if (api) {
      void saveEventToServer(eventData, selectedGroup, existing);
      return;
    }
    const oldIds = existing ? getEventGroups(existing.id).map(({ id }) => id) : [];
    let groupIds = [];
    if (selectedGroup) groupIds = oldIds[0] === selectedGroup.id ? oldIds : [selectedGroup.id];
    const item = existing ?? { id: Math.max(Date.now(), ...state.events.map(({ id }) => id + 1)), temporary: true, createdBy: state.profile.username };
    Object.assign(item, eventData, { title: eventData.title.trim() });
    if (!existing) state.events.push(item);
    updateEventGroups(item, groupIds);
    state.selectedEventId = item.id;
    if (!editing) {
      state.eventDetailReturnView = state.eventReturnView;
    }
    state.calendarYear = year;
    state.calendarMonth = month;
    state.calendarSelectedDay = day;
    state.calendarFilter = "all";
    state.currentView = "eventDetail";
    renderApp();
  }


  if (form.dataset.form === "candidate" && state.candidateDraft) {
    const candidate = state.extractionCandidates.find((item) => item.id === state.editingCandidateId);
    const { title, date, start, end } = state.candidateDraft;
    if (!candidate) return;
    if (!title.trim() || !isValidDateKey(date) || ((start || end) && (!start || !end || start >= end))) {
      state.candidateFormError = !title.trim() ? "제목을 입력해 주세요." : !isValidDateKey(date)
        ? "등록할 날짜를 골라 주세요." : "시작 시간과 그보다 늦은 종료 시간을 골라 주세요.";
      renderApp();
      return;
    }
    if (api) {
      void saveCandidateToServer(candidate, state.candidateDraft);
      return;
    }
    const period = candidate.start === start && candidate.end === end ? candidate.period : "";
    Object.assign(candidate, state.candidateDraft, { title: title.trim(), allDay: !start, uncertain: [], period });
    state.candidateDraft = null;
    state.editingCandidateId = null;
    renderApp();
  }


  if (form.dataset.form === "group") {
    const draft = state.groupDraft;
    if (state.currentView === "groupCreate" && draft.name.trim() && api) {
      void createGroupOnServer();
      return;
    }
    if (state.currentView === "groupJoin" && draft.code.trim() && api) {
      void joinGroupOnServer();
      return;
    }
    if (state.currentView === "groupCreate" && draft.name.trim()) {
      const id = Math.max(Date.now(), ...state.groups.map((group) => group.id + 1));
      const group = { id, name: draft.name.trim(), description: draft.description.trim(), type: draft.type, icon: draft.icon, alarm: draft.alarm, code: `PL-${id.toString(36).toUpperCase()}`, color: "pink", members: [], localMembers: [getCurrentGroupMember()], ownerUsername: state.profile.username, eventIds: [] };
      state.groups.push(group);
      showGroupDetail(group);
      state.groupDetailTab = "info";
      state.groupDraft = createGroupDraft();
      renderApp();
      return;
    }
    if (state.currentView === "groupJoin" && draft.code.trim()) {
      const group = findInvitedGroup(draft.code);
      if (!group) {
        state.groupError = "초대 코드를 찾을 수 없어요. 받은 코드를 확인해 주세요.";
      } else {
        restoreGroupMembership(group);
        if (!group.localMembers.some(({ username }) => username === state.profile.username)) {
          group.localMembers.push(getCurrentGroupMember());
        }
        showGroupDetail(group);
        state.groupDraft = createGroupDraft();
      }
      renderApp();
    }
  }
}

// 입력값: 화면 클릭 이벤트
// 출력값: 없음
// 기능: 화면 이동, 비밀번호 표시, 약관 선택, 홈 필터와 추가 메뉴 동작을 처리한다.
function handleClick(event) {
  const target = event.target.closest("[data-action]");
  if (!target) return;
  const { action } = target.dataset;

  if (state.currentView === "timetableImport") {
    handleTimetableImportClick(action, target.dataset);
    return;
  }
  if (action === "open-timetable-import") {
    const returnView = state.currentView === "my" ? "my" : "timetable";
    state.addMenuOpen = false;
    state.timetableImport = { returnView, stage: "choose", previewUrl: "", fileName: "", candidates: [], replaceExisting: false, error: "", controller: null };
    state.timetableImportNotice = "";
    state.currentView = "timetableImport";
  }

  if (action === "open-signup") {
    state.login.password = "";
    state.passwordVisibility.login = false;
    state.terms = { service: false, privacy: false, notification: false };
    state.currentView = "signup";
  }
  if (action === "back-login") {
    if (state.currentView === "passwordReset" && state.passwordReset.confirmed) {
      state.login.username = state.passwordReset.username.trim();
    }
    state.passwordReset = { username: "", email: "", confirmed: false };
    state.signup.password = "";
    state.passwordVisibility.signup = false;
    state.currentView = "login";
  }
  if (action === "back-signup") state.currentView = "signup";
  if (action === "open-password-reset") {
    state.passwordReset = { username: state.login.username.trim(), email: "", confirmed: false };
    state.login.password = "";
    state.passwordVisibility.login = false;
    state.currentView = "passwordReset";
  }
  if (action === "edit-password-reset") state.passwordReset.confirmed = false;

  if (action === "toggle-password") {
    const field = target.dataset.passwordField;
    const shown = !state.passwordVisibility[field];
    state.passwordVisibility[field] = shown;
    target.closest(".input-wrap").querySelector("input").type = shown ? "text" : "password";
    target.setAttribute("aria-pressed", String(shown));
    return;
  }

  if (action === "toggle-term") {
    const term = target.dataset.term;
    state.terms[term] = !state.terms[term];
  }

  if (action === "toggle-all-terms") {
    const shouldSelectAll = !Object.values(state.terms).every(Boolean);
    Object.keys(state.terms).forEach((term) => {
      state.terms[term] = shouldSelectAll;
    });
  }

  if (action === "open-terms-detail") state.termsDetail = target.dataset.term;
  if (action === "close-terms-detail") state.termsDetail = null;
  if (action === "agree-detail-term") {
    state.terms[target.dataset.term] = true;
    state.termsDetail = null;
  }

  if (action === "complete-signup" && api) {
    void signupWithServer();
    return;
  }

  if (action === "complete-signup" && isSignupValid() && state.terms.service && state.terms.privacy) {
    const username = state.signup.username.trim();
    initializeProfile(username, state.signup.email.trim());
    state.login = { username, password: "" };
    state.signup = { username: "", email: "", password: "" };
    state.passwordVisibility.signup = false;
    state.currentView = "home";
  }

  if (action === "set-filter") state.homeFilter = target.dataset.filter;
  if (action === "set-calendar-filter") {
    state.calendarFilter = state.calendarFilter === target.dataset.filter ? "all" : target.dataset.filter;
  }
  if (action === "set-notification-filter") state.notificationFilter = target.dataset.filter;
  if (action === "select-date") {
    state.selectedDate = target.dataset.date;
    state.homeFilter = "all";
    state.addMenuOpen = false;
  }
  if (action === "show-coming-soon") showToast("준비 중이에요");
  if (action === "dismiss-data-error") state.dataStatus.error = "";
  if (action === "retry-load" && state.retryTask) {
    const task = state.retryTask;
    state.dataStatus.error = "";
    void runServerTask(task, { retry: task });
    return;
  }
  if (action === "toggle-add-menu") state.addMenuOpen = !state.addMenuOpen;

  if (action === "navigate") {
    state.currentView = target.dataset.view;
    state.addMenuOpen = false;
    state.classEditorOpen = false;
    state.groupLeaveOpen = false;
    state.groupShareOpen = false;
    if (state.currentView === "groups") state.groupNotice = "";
    if (api && state.currentView === "notifications") void runServerTask(loadNotifications, { retry: loadNotifications });
  }
  if (action === "toggle-search") {
    state.searchReturnView = state.currentView;
    state.searchQuery = "";
    state.addMenuOpen = false;
    state.currentView = "search";
  }
  if (action === "open-home-timetable") {
    state.selectedWeekday = target.dataset.day;
    state.addMenuOpen = false;
    state.currentView = "timetable";
  }
  if (action === "select-weekday") state.selectedWeekday = target.dataset.day;
  if (action === "open-timetable-settings") {
    prepareTimetableTimeDraft();
    state.timetableSettingsTab = target.dataset.tab || "subjects";
    state.currentView = "timetableSettings";
  }
  if (action === "set-timetable-tab") state.timetableSettingsTab = target.dataset.tab;
  if (action === "apply-timetable-times" && state.timetableTimeDraft) {
    if (!isTimetableTimeDraftValid(state.timetableTimeDraft)) {
      state.timetableTimeError = "종료 시간은 시작 시간보다 늦어야 해요.";
      state.timetableSettingsTab = "periods";
    } else {
      state.periodTimes = state.timetableTimeDraft.periods.map((period) => ({ ...period }));
      state.lunchTime = { ...state.timetableTimeDraft.lunch };
      state.routineTimes = Object.fromEntries(Object.entries(state.timetableTimeDraft.routines).map(([key, routine]) => [key, { ...routine }]));
      state.timetableTimeError = "";
      state.currentView = "timetable";
      if (api) void saveTimetableToServer();
    }
  }
  if (action === "add-class") {
    state.addMenuOpen = false;
    openClassEditor();
  }
  if (action === "add-class-for-slot") {
    state.selectedWeekday = target.dataset.day;
    openClassEditor(null, Number(target.dataset.period));
  }
  if (action === "add-class-for-day") {
    state.selectedWeekday = target.dataset.day;
    const freePeriod = state.periodTimes.find(({ period, isAfterSchool }) => !isAfterSchool && !state.timetable.some((item) => item.day === state.selectedWeekday && item.period === period));
    openClassEditor(null, freePeriod?.period ?? defaultAfterSchoolPeriod.period);
  }
  if (action === "edit-class") {
    const classItem = state.timetable.find((item) => item.id === Number(target.dataset.classId));
    if (classItem) openClassEditor(classItem);
  }
  if (action === "delete-class") {
    state.timetable = state.timetable.filter((item) => item.id !== Number(target.dataset.classId));
    state.classEditorOpen = false;
    if (api) void saveTimetableToServer();
  }
  if (action === "close-class-editor") state.classEditorOpen = false;

  if (action === "change-month") {
    const nextDate = new Date(state.calendarYear, state.calendarMonth - 1 + Number(target.dataset.offset), 1);
    state.calendarYear = nextDate.getFullYear();
    state.calendarMonth = nextDate.getMonth() + 1;
    state.calendarSelectedDay = 1;
  }
  if (action === "select-calendar-date") {
    const [year, month, day] = target.dataset.date.split("-").map(Number);
    state.calendarYear = year;
    state.calendarMonth = month;
    state.calendarSelectedDay = day;
    if (state.currentView === "home") {
      state.calendarFilter = "all";
      state.addMenuOpen = false;
      state.currentView = "calendar";
    }
  }
  if (action === "open-event") {
    const id = Number(target.dataset.eventId);
    if (!getVisibleEvents().some((item) => item.id === id)) return;
    state.eventDetailReturnView = ["groupDetail", "home", "search"].includes(state.currentView) ? state.currentView : "calendar";
    state.addMenuOpen = false;
    state.selectedEventId = id;
    state.currentView = "eventDetail";
  }
  if (action === "new-event") {
    state.addMenuOpen = false;
    const returnView = ["home", "calendar", "timetable", "groups", "settings", "upload"].includes(state.currentView) ? state.currentView : "calendar";
    openEventForm(null, returnView);
  }
  if (action === "edit-event") {
    const eventItem = getVisibleEvents().find((item) => item.id === state.selectedEventId);
    if (canEditEvent(eventItem)) openEventForm(eventItem, "eventDetail");
  }
  if (action === "cancel-event-form") state.currentView = state.eventReturnView;
  if (action === "open-delete-event") {
    state.eventDeleteOpen = canEditEvent(getVisibleEvents().find(({ id }) => id === state.selectedEventId));
  }
  if (action === "cancel-delete-event") state.eventDeleteOpen = false;
  if (action === "confirm-delete-event" && api) {
    void deleteEventOnServer();
    return;
  }
  if (action === "confirm-delete-event") {
    if (!canEditEvent(getVisibleEvents().find(({ id }) => id === state.selectedEventId))) return;
    state.events = state.events.filter((item) => item.id !== state.selectedEventId);
    state.groups.forEach((group) => {
      group.eventIds = group.eventIds.filter((id) => id !== state.selectedEventId);
    });
    state.selectedEventId = null;
    state.eventDeleteOpen = false;
    state.currentView = state.eventDetailReturnView;
  }
  if (action === "select-event-category") {
    state.eventDraft.category = target.dataset.category;
    if (state.eventDraft.category === "개인") {
      state.eventDraft.sharedGroupId = "";
    } else if (!state.eventDraft.sharedGroupId) {
      const groups = getMyGroups();
      const group = state.eventReturnView === "groupDetail" ? groups.find(({ id }) => id === state.selectedGroupId) : groups[0];
      state.eventDraft.sharedGroupId = String(group?.id ?? "");
    }
  }
  if (action === "open-date-time-picker") {
    const { date, start, end, allDay } = state.eventDraft;
    const [year, month] = (isValidDateKey(date) ? date : deviceTodayKey).split("-").map(Number);
    state.dateTimeDraft = { date, start, end, allDay, year, month };
    state.dateTimeError = "";
  }
  if (action === "close-date-time-picker") state.dateTimeDraft = null;
  if (action === "shift-date-picker-month" && state.dateTimeDraft) {
    const date = new Date(state.dateTimeDraft.year, state.dateTimeDraft.month - 1 + Number(target.dataset.offset), 1);
    state.dateTimeDraft.year = date.getFullYear();
    state.dateTimeDraft.month = date.getMonth() + 1;
  }
  if (action === "pick-event-date" && state.dateTimeDraft) {
    const date = target.dataset.date;
    const [year, month] = date.split("-").map(Number);
    Object.assign(state.dateTimeDraft, { date, year, month });
    state.dateTimeError = "";
  }
  if (action === "save-date-time" && state.dateTimeDraft) {
    const { date, start, end, allDay } = state.dateTimeDraft;
    if (!isValidDateKey(date) || (!allDay && (!start || !end || start >= end))) {
      state.dateTimeError = "날짜를 선택하고 시작·종료 시간을 확인해 주세요.";
    } else {
      Object.assign(state.eventDraft, { date, start, end, allDay });
      state.dateTimeDraft = null;
    }
  }
  if (action === "open-alarm-picker") state.alarmPickerOpen = true;
  if (action === "close-alarm-picker") state.alarmPickerOpen = false;
  if (action === "select-alarm") {
    state.eventDraft.alarm = target.dataset.alarm;
  }
  if (action === "open-notice-upload") {
    state.uploadReturnView = state.currentView;
    state.addMenuOpen = false;
    state.currentView = "upload";
  }
  if (action === "close-notice-upload") state.currentView = state.uploadReturnView;
  if (action === "choose-notice-file") {
    app.querySelector("#notice-image")?.click();
    return;
  }
  if (action === "reset-upload") {
    if (state.upload.previewUrl) URL.revokeObjectURL(state.upload.previewUrl);
    state.upload = { status: "idle", fileName: "", fileSize: 0, previewUrl: "", error: "" };
    state.extractionCandidates = [];
    state.currentView = "upload";
  }
  if (action === "cancel-analysis" && state.upload.status === "analyzing") {
    state.upload = { ...state.upload, status: "preview" };
  }
  if (action === "open-camera") openCamera();
  if (action === "allow-camera") {
    void startCamera();
    return;
  }
  if (action === "choose-camera-gallery" || action === "open-native-camera") {
    app.querySelector(action === "choose-camera-gallery" ? "#camera-gallery" : "#camera-image").click();
    return;
  }
  if (action === "capture-camera") {
    captureCameraPhoto(target);
    return;
  }
  if (action === "retake-photo") {
    if (state.upload.previewUrl) URL.revokeObjectURL(state.upload.previewUrl);
    state.upload = { status: "idle", fileName: "", fileSize: 0, previewUrl: "", error: "" };
    openCamera();
  }
  if ((action === "analyze-image" || action === "use-camera-photo") && state.upload.previewUrl && api) {
    void startImageAnalysis(state.upload);
    return;
  }
  if ((action === "analyze-image" || action === "use-camera-photo") && state.upload.previewUrl) {
    const upload = state.upload;
    state.currentView = "upload";
    upload.status = "analyzing";
    renderApp();
    window.setTimeout(() => {
      if (state.upload !== upload || upload.status !== "analyzing" || state.currentView !== "upload") return;
      if (upload.fileSize === 0) {
        upload.status = "empty";
      } else {
        state.extractionCandidates = createExtractionCandidates();
        upload.status = "preview";
        state.currentView = "extractionResults";
      }
      renderApp();
    }, 850);
    return;
  }
  if (action === "open-analysis-source") state.sourcePreviewOpen = Boolean(state.upload.previewUrl);
  if (action === "close-analysis-source") state.sourcePreviewOpen = false;
  if (action === "edit-candidate") {
    const candidate = state.extractionCandidates.find((item) => item.id === Number(target.dataset.candidateId));
    if (candidate) {
      state.editingCandidateId = candidate.id;
      state.candidateDraft = { ...candidate };
      state.candidateFormError = "";
    }
  }
  if (action === "close-candidate-editor") {
    state.editingCandidateId = null;
    state.candidateDraft = null;
    state.candidateFormError = "";
  }
  if (action === "register-candidates" && state.currentView === "extractionResults" && !state.registrationComplete && api) {
    if (!state.extractionCandidates.some(({ selected }) => selected) || state.extractionCandidates.some(isCandidateUnresolved)) return;
    void confirmCandidatesOnServer();
    return;
  }
  if (action === "register-candidates" && state.currentView === "extractionResults" && !state.registrationComplete) {
    const selected = state.extractionCandidates.filter((candidate) => candidate.selected)
      .sort((first, second) => first.date.localeCompare(second.date));
    if (!selected.length || selected.some(({ date, uncertain }) => !isValidDateKey(date) || uncertain.includes("날짜"))) return;
    const id = Math.max(Date.now(), ...state.events.map((item) => item.id + 1));
    const saved = selected.map(({ title, category, date, start, end, allDay, location, preparation, memo, alarm, repeat }, index) => ({
      id: id + index, title, category, date, start, end, allDay, location, preparation, memo, alarm, repeat,
      shared: false, sharedGroup: "공유 안 함", temporary: true, createdBy: state.profile.username,
    }));
    state.events.push(...saved);
    const [year, month, day] = saved[0].date.split("-").map(Number);
    state.calendarYear = year;
    state.calendarMonth = month;
    state.calendarSelectedDay = day;
    state.calendarFilter = "all";
    state.registrationComplete = saved;
  }
  if (action === "finish-registration" && state.registrationComplete) {
    state.registrationComplete = null;
    if (state.upload.previewUrl) URL.revokeObjectURL(state.upload.previewUrl);
    state.upload = { status: "idle", fileName: "", fileSize: 0, previewUrl: "", error: "" };
    state.extractionCandidates = [];
    state.currentView = target.dataset.view === "home" ? "home" : "calendar";
  }
  if (action === "open-groups") {
    state.groupNotice = "";
    state.currentView = "groups";
    if (api) void runServerTask(() => loadGroups().then(reloadEvents), { retry: () => loadGroups() });
  }
  if (action === "open-settings") state.currentView = "settings";
  if (action === "open-terms-info") state.currentView = "termsInfo";
  if (action === "toggle-notification") state.notificationEnabled = !state.notificationEnabled;
  if (action === "toggle-group-notification") state.groupNotificationEnabled = !state.groupNotificationEnabled;
  if (action === "toggle-deadline-notification") state.deadlineNotificationEnabled = !state.deadlineNotificationEnabled;
  if (api && (action === "mark-all-read" || action === "read-notification")) {
    const targets = action === "mark-all-read" ? state.notifications : state.notifications.filter((item) => item.id === Number(target.dataset.notificationId));
    void markNotificationsRead(targets);
    return;
  }
  if (action === "mark-all-read") state.notifications.forEach((item) => { item.isRead = true; });
  if (action === "read-notification") {
    const notification = state.notifications.find((item) => item.id === Number(target.dataset.notificationId));
    if (notification) notification.isRead = true;
  }
  if (action === "logout" && api) {
    void logoutFromServer();
    return;
  }
  if (action === "logout") {
    state.currentView = "login";
    state.login.password = "";
    state.passwordVisibility.login = false;
    state.groupShareOpen = false;
    state.groupLeaveOpen = false;
  }
  if (action === "open-group-create" || action === "open-group-join") {
    if (!["groupCreate", "groupJoin"].includes(state.currentView)) state.groupDraft = createGroupDraft();
    state.groupError = "";
    state.currentView = action === "open-group-create" ? "groupCreate" : "groupJoin";
  }
  if (action === "select-group-type") state.groupDraft.type = target.dataset.type;
  if (action === "select-group-icon") {
    state.groupDraft.icon = target.dataset.icon;
    state.groupDraft.extraOpen = true;
  }
  if (action === "set-group-detail-tab") {
    state.groupDetailTab = target.dataset.tab;
    state.groupNotice = "";
  }
  if (action === "open-group") {
    const group = getMyGroups().find(({ id }) => id === Number(target.dataset.groupId));
    if (group) showGroupDetail(group);
  }
  const activeGroup = state.currentView === "groupDetail" ? getMyGroups().find(({ id }) => id === state.selectedGroupId) : undefined;
  if (activeGroup) {
    if (action === "copy-group-code") {
      void copyGroupInviteCode(activeGroup);
      return;
    }
    if (action === "new-group-event") openEventForm(null, "groupDetail");
    if (action === "toggle-current-group-notification") activeGroup.notifications = activeGroup.notifications === false;
    if (action === "leave-group") state.groupLeaveOpen = true;
    if (action === "cancel-leave-group") state.groupLeaveOpen = false;
    if (action === "confirm-leave-group" && state.groupLeaveOpen && api) {
      void leaveGroupOnServer(activeGroup);
      return;
    }
    if (action === "confirm-leave-group" && state.groupLeaveOpen) {
      restoreGroupMembership(activeGroup);
      activeGroup.localMembers = activeGroup.localMembers.filter(({ username }) => username !== state.profile.username);
      state.groupLeaveOpen = false;
      state.groupNotice = `${activeGroup.name} 그룹에서 나왔어요.`;
      state.currentView = "groups";
    }
  }
  if (action === "open-share-groups") {
    const item = getVisibleEvents().find(({ id }) => id === state.selectedEventId);
    if (!canEditEvent(item)) return;
    state.groupShareOpen = true;
    state.selectedShareGroupIds = getEventGroups(state.selectedEventId).map((group) => group.id);
  }
  if (action === "close-share-groups") state.groupShareOpen = false;
  if (action === "toggle-share-group") {
    const groupId = Number(target.dataset.groupId);
    state.selectedShareGroupIds = state.selectedShareGroupIds.includes(groupId) ? state.selectedShareGroupIds.filter((id) => id !== groupId) : [...state.selectedShareGroupIds, groupId];
  }
  if (action === "confirm-share-groups") {
    const item = getVisibleEvents().find(({ id }) => id === state.selectedEventId);
    const groupIds = getMyGroups().map(({ id }) => id).filter((id) => state.selectedShareGroupIds.includes(id));
    if (!canEditEvent(item) || (item.category === "그룹" && !groupIds.length)) return;
    if (api) {
      void saveEventSharesToServer(item, groupIds);
      return;
    }
    updateEventGroups(item, groupIds);
    state.groupShareOpen = false;
  }

  syncEventWindow();
  renderApp();
}

// 입력값: 선택한 이미지 파일
// 출력값: 이미지 형식 또는 용량 오류, 또는 빈 문자열
// 기능: 공지 사진과 시간표 사진의 업로드 조건을 같은 기준으로 확인한다.
function getImageFileError(file) {
  if (!["image/jpeg", "image/png"].includes(file.type)) return "JPEG 또는 PNG 형식의 이미지만 올릴 수 있어요.";
  if (file.size > 10 * 1024 * 1024) return "이미지 용량은 10MB 이하로 올려 주세요.";
  return "";
}

// 입력값: 사용자가 선택하거나 드래그한 이미지 파일, 선택 경로 이름
// 출력값: 없음
// 기능: 이미지 형식과 용량을 검증하고 안전한 로컬 미리보기 주소를 만든다.
function processImageFile(file, source = "gallery") {
  const error = getImageFileError(file);
  if (state.upload.previewUrl) URL.revokeObjectURL(state.upload.previewUrl);
  state.currentView = "upload";
  if (error) {
    state.upload = { status: "error", fileName: file.name, fileSize: file.size, previewUrl: "", error };
    renderApp();
    return;
  }
  state.upload = { status: "preview", fileName: file.name, fileSize: file.size, previewUrl: URL.createObjectURL(file), error: "", ...(api ? { file } : {}) };
  state.currentView = source === "camera" ? "cameraReview" : "upload";
  renderApp();
}

// 입력값: 파일 선택 변경 이벤트
// 출력값: 없음
// 기능: 파일 선택창에서 고른 첫 이미지를 공통 검증 함수로 전달한다.
function handleFileChange(event) {
  const input = event.target.closest('input[type="file"]');
  if (!input) return;
  const [file] = input.files;
  if (!file) return;
  if (input.id === "timetable-photo" || input.id === "timetable-camera-photo") {
    selectTimetablePhoto(file);
    return;
  }
  const source = ["camera-image", "camera-gallery"].includes(input.id) ? "camera" : "gallery";
  processImageFile(file, source);
}

// 입력값: 파일 드래그 이벤트
// 출력값: 없음
// 기능: 업로드 영역의 브라우저 기본 동작을 막고 드래그 상태를 강조한다.
function handleDragOver(event) {
  const dropzone = event.target.closest(".upload-dropzone");
  if (!dropzone) return;
  event.preventDefault();
  dropzone.classList.add("is-dragging");
}

// 입력값: 파일 드래그 종료 이벤트
// 출력값: 없음
// 기능: 파일이 업로드 영역을 벗어나면 강조 상태를 해제한다.
function handleDragLeave(event) {
  const dropzone = event.target.closest(".upload-dropzone");
  if (dropzone) dropzone.classList.remove("is-dragging");
}

// 입력값: 파일 드롭 이벤트
// 출력값: 없음
// 기능: 업로드 영역에 놓은 첫 이미지를 공통 검증 함수로 전달한다.
function handleDrop(event) {
  const dropzone = event.target.closest(".upload-dropzone");
  if (!dropzone) return;
  event.preventDefault();
  dropzone.classList.remove("is-dragging");
  const [file] = event.dataTransfer.files;
  if (!file) return;
  if (state.currentView === "timetableImport") selectTimetablePhoto(file);
  else processImageFile(file);
}

app.addEventListener("input", handleInput);
app.addEventListener("change", handleFileChange);
app.addEventListener("dragover", handleDragOver);
app.addEventListener("dragleave", handleDragLeave);
app.addEventListener("drop", handleDrop);
app.addEventListener("submit", handleSubmit);
app.addEventListener("click", handleClick);
if (api) {
  window.addEventListener?.("hashchange", handleHashChange);
  void api.wakeServer();
  resetServerData();
  void bootstrapSession();
} else {
  restoreTemporaryData();
}
renderApp();

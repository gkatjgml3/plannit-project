const assert = require("node:assert/strict");
const test = require("node:test");

const periods = [{ period: 1 }, { period: 2 }, { period: 8, isAfterSchool: true }];

// 입력값: 요일 머리글, 교시 열과 과목이 있는 행 목록
// 출력값: 브라우저 OCR과 같은 블록 배열
// 기능: 외부 모델 호출 없이 칸 배정을 검사할 단어와 좌표를 만든다.
function createOcrBlocks(rows) {
  const lines = rows.map((row, rowIndex) => ({
    words: row.flatMap((text, columnIndex) => {
      if (!text) return [];
      const x = 80 + columnIndex * 140;
      const y = 40 + rowIndex * 70;
      return [{ text, confidence: 96, bbox: { x0: x - 20, x1: x + 20, y0: y - 10, y1: y + 10 } }];
    }),
  }));
  return [{ paragraphs: [{ lines }] }];
}

test("인식한 요일과 교시를 기준으로 과목과 방과후를 배치한다", async () => {
  const { parseTimetableBlocks } = await import("../js/timetable-ocr.js");
  const blocks = createOcrBlocks([
    ["교시", "월요일", "화", "수요일", "목", "금요일"],
    ["1교시", "국어", "수학", "", "JAVA", "과학"],
    ["2", "영어", "사회", "-", "", "미술"],
    ["방과후", "", "", "코딩", "", "합창"],
  ]);
  const result = parseTimetableBlocks(blocks, periods);

  assert.equal(result.length, 9);
  assert.ok(result.some(({ day, period, title }) => day === "목" && period === 1 && title === "JAVA"));
  assert.ok(result.some(({ day, period, title }) => day === "수" && period === 8 && title === "코딩"));
  assert.ok(!result.some(({ title }) => title === "-"));
});

test("요일을 읽지 못한 수업은 요일을 비워 두고 확인을 표시한다", async () => {
  const { parseTimetableBlocks } = await import("../js/timetable-ocr.js");
  const blocks = createOcrBlocks([
    ["교시", "월", "", "수", "목", "금"],
    ["1교시", "", "수학", "", "", ""],
  ]);

  assert.deepEqual(parseTimetableBlocks(blocks, periods), [
    { day: "", period: 1, title: "수학", needsReview: true },
  ]);
  assert.deepEqual(parseTimetableBlocks(createOcrBlocks([["학사 일정 안내"], ["과제 제출"]]), periods), []);
});

test("인쇄선은 지우고 짧은 글자 획은 보존한다", async () => {
  const { erasePrintedRules } = await import("../js/timetable-ocr.js");
  const width = 120;
  const height = 100;
  const data = new Uint8ClampedArray(width * height * 4).fill(255);
  const mark = (x, y) => data.fill(0, (y * width + x) * 4, (y * width + x) * 4 + 3);
  for (let x = 10; x <= 110; x += 1) mark(x, 25);
  for (let y = 10; y <= 90; y += 1) mark(15, y);
  for (let y = 60; y <= 72; y += 1) mark(70, y);

  assert.ok(erasePrintedRules(data, width, height));
  assert.equal(data[(25 * width + 40) * 4], 255);
  assert.equal(data[(35 * width + 15) * 4], 255);
  assert.equal(data[(66 * width + 70) * 4], 0);
});

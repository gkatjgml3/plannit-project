const ocrModuleUrl = "https://cdn.jsdelivr.net/npm/tesseract.js@6.0.1/dist/tesseract.esm.min.js";
const weekdays = ["월", "화", "수", "목", "금"];
const englishDays = ["mon", "tue", "wed", "thu", "fri"];

// 입력값: OCR 블록 배열
// 출력값: 좌표와 글자 높이가 있는 단어 목록
// 기능: 인식 결과에서 비어 있거나 좌표가 잘못된 항목을 걸러 낸다.
function getWords(blocks) {
  return (blocks ?? []).flatMap((block) => block.paragraphs).flatMap((paragraph) => paragraph.lines)
    .flatMap((line) => line.words).flatMap(({ text, confidence, bbox }) => {
      if (!text?.trim() || !bbox) return [];
      const { x0, x1, y0, y1 } = bbox;
      if (![x0, x1, y0, y1].every(Number.isFinite) || x1 <= x0 || y1 <= y0) return [];
      return [{ text: text.trim(), confidence, left: x0, right: x1, bottom: y1, x: (x0 + x1) / 2, y: (y0 + y1) / 2, height: y1 - y0 }];
    });
}

// 입력값: 인식된 단어
// 출력값: 월~금 순서 또는 -1
// 기능: 한글 요일 이름과 영문 요일 약자를 표 머리글로 식별한다.
function getDayIndex(text) {
  const day = text.normalize("NFKC").replace(/[.\s]/g, "").toLowerCase();
  const korean = day.match(/^([월화수목금])(?:요(?:일)?)?$/u);
  return korean ? weekdays.indexOf(korean[1]) : englishDays.indexOf(day);
}

// 입력값: 인식된 단어 목록
// 출력값: 요일 열의 중심과 머리글 좌표, 또는 null
// 기능: 가로로 정렬된 요일을 찾아 열을 나누고 읽지 못한 요일은 비워 둔다.
function findColumns(words) {
  const labels = words.map((word) => ({ ...word, dayIndex: getDayIndex(word.text) }))
    .filter((word) => word.dayIndex !== -1).sort((first, second) => first.y - second.y);
  let best = null;

  for (const anchor of labels) {
    const nearby = labels.filter((label) => Math.abs(label.y - anchor.y) <= Math.max(anchor.height, label.height) * 0.7);
    const matches = new Map();
    for (const label of nearby) {
      if (!matches.has(label.dayIndex) || matches.get(label.dayIndex).confidence < label.confidence) {
        matches.set(label.dayIndex, label);
      }
    }
    if (matches.size < 3 || matches.size <= (best?.count ?? 0)) continue;
    const ordered = [...matches.values()].sort((first, second) => first.dayIndex - second.dayIndex);
    const first = ordered[0];
    const last = ordered.at(-1);
    const spacing = (last.x - first.x) / (last.dayIndex - first.dayIndex);
    if (spacing < anchor.height * 1.25) continue;
    const positions = weekdays.map((day, index) => first.x + spacing * (index - first.dayIndex));
    if (ordered.some((label) => Math.abs(positions[label.dayIndex] - label.x) > spacing * 0.28)) continue;

    best = {
      count: matches.size,
      centers: positions.map((position, index) => matches.get(index)?.x ?? position),
      labels: weekdays.map((day, index) => matches.has(index) ? day : ""),
      spacing,
      bottom: Math.max(...ordered.map((label) => label.bottom)),
      y: anchor.y,
    };
  }
  return best;
}

// 입력값: 인식된 단어, 요일 열 정보, 현재 시간표의 교시
// 출력값: 좌표가 확인된 교시 목록
// 기능: 표 왼쪽에서 읽힌 교시 번호와 방과후 표시를 찾는다.
function findPeriods(words, columns, periods) {
  const margin = columns.centers[0] - columns.spacing / 2;
  const labels = words.filter((word) => word.y > columns.bottom && word.right < margin)
    .sort((first, second) => first.y - second.y);
  const allowed = new Set(periods.map(({ period }) => period));
  const afterSchool = periods.find(({ isAfterSchool }) => isAfterSchool)?.period;
  const found = [];
  for (const word of labels) {
    const compact = word.text.normalize("NFKC").replace(/[.\s]/g, "");
    const sameLine = labels.filter((label) => Math.abs(label.y - word.y) < word.height * 0.55)
      .sort((first, second) => first.left - second.left);
    const combined = sameLine.map((label) => label.text).join("");
    const regular = compact.match(/^(?:제)?([1-9])(?:교시|교)?$/u);
    const afterSchoolLabel = /^(?:방과후|방과후수업)$/u;
    const period = afterSchoolLabel.test(compact) || afterSchoolLabel.test(combined) ? afterSchool : Number(regular?.[1]);
    if (!allowed.has(period) || period <= (found.at(-1)?.period ?? 0)) continue;
    found.push({ period, y: word.y, isAfterSchool: period === afterSchool });
  }
  return found;
}

// 입력값: 한 칸에 들어간 OCR 단어
// 출력값: 과목명과 원본 확인 필요 여부
// 기능: 단어를 읽는 순서로 합치고 줄바꿈과 낮은 인식률을 표시한다.
function readClassName(words) {
  const lines = [];
  const sorted = [...words].sort((first, second) => first.y - second.y);
  for (const word of sorted) {
    const line = lines.find((entries) => Math.abs(word.y - entries[0].y) < word.height * 0.65);
    if (line) line.push(word);
    else lines.push([word]);
  }
  const title = lines.map((line) => line.sort((first, second) => first.left - second.left)
    .map((word, index) => {
      const previous = line[index - 1];
      return previous && word.left - previous.right > word.height * 0.18 ? ` ${word.text}` : word.text;
    }).join("")).join(" ").trim();
  return { title, needsReview: lines.length > 1 || words.some((word) => word.confidence < 78) };
}

// 입력값: OCR 블록 배열과 정규·방과후 교시
// 출력값: 읽힌 과목명, 요일, 교시 후보
// 기능: 표의 알려진 행과 열에 단어를 배치해 검토 가능한 수업을 만든다.
export function parseTimetableBlocks(blocks, periods) {
  const words = getWords(blocks);
  const columns = findColumns(words);
  if (!columns) return [];
  const rows = findPeriods(words, columns, periods);
  if (!rows.length) return [];

  const gaps = rows.slice(1).map((row, index) => {
    const previous = rows[index];
    return (row.y - previous.y) / (row.isAfterSchool ? 1 : row.period - previous.period);
  });
  gaps.push(rows[0].y - columns.y);
  gaps.sort((first, second) => first - second);
  const rowReach = gaps[Math.floor(gaps.length / 2)] * 0.55;
  const boundaries = columns.centers.slice(1).map((center, index) => (center + columns.centers[index]) / 2);
  boundaries.push(columns.centers.at(-1) + columns.spacing / 2);
  const left = columns.centers[0] - columns.spacing / 2;
  const cells = new Map();

  for (const word of words) {
    if (word.y <= columns.bottom || word.x < left || word.right - word.left > columns.spacing * 1.4) continue;
    const dayIndex = boundaries.findIndex((edge) => word.x < edge);
    if (dayIndex < 0) continue;
    const row = rows.reduce((closest, candidate) => Math.abs(candidate.y - word.y) < Math.abs(closest.y - word.y) ? candidate : closest);
    if (Math.abs(row.y - word.y) > rowReach) continue;
    const cellKey = row.period * weekdays.length + dayIndex;
    if (!cells.has(cellKey)) cells.set(cellKey, []);
    cells.get(cellKey).push(word);
  }

  return [...cells].sort(([first], [second]) => first - second).flatMap(([cellKey, wordsInCell]) => {
    const { title, needsReview } = readClassName(wordsInCell);
    if (!/\p{Letter}/u.test(title) || /^(?:점심(?:시간)?|조회|종례|청소|자습시간)$/u.test(title.replace(/\s/g, ""))) return [];
    const day = columns.labels[cellKey % weekdays.length];
    return [{ title, day, period: Math.floor(cellKey / weekdays.length), needsReview: needsReview || !day }];
  });
}

// 입력값: 픽셀 데이터, 이미지 크기와 선 방향
// 출력값: 검출한 가로선 또는 세로선의 픽셀 범위
// 기능: 글자보다 훨씬 긴 얇은 인쇄선을 표시해 OCR이 표 선을 글자로 읽지 않게 한다.
function findPrintedRules(data, width, height, vertical) {
  const lineLength = vertical ? height : width;
  const lineCount = vertical ? width : height;
  const minimum = Math.ceil(lineLength * 0.36);
  const maximumThickness = Math.max(4, Math.ceil(lineCount * 0.008));
  const rules = [];
  let band = [];

  for (let line = 0; line <= lineCount; line += 1) {
    let longest = null;
    let start = -1;
    let end = -1;
    if (line < lineCount) {
      for (let position = 0; position <= lineLength; position += 1) {
        const pixel = (vertical ? position * width + line : line * width + position) * 4;
        const dark = position < lineLength && (data[pixel] + 2 * data[pixel + 1] + data[pixel + 2]) < 840;
        if (dark) {
          if (start < 0) start = position;
          end = position;
        } else if (start >= 0 && (position > end + 2 || position === lineLength)) {
          if (end - start >= minimum && (!longest || end - start > longest.end - longest.start)) {
            longest = { line, start, end };
          }
          start = -1;
        }
      }
    }
    if (longest) {
      band.push(longest);
    } else {
      if (band.length && band.length <= maximumThickness) rules.push(...band);
      band = [];
    }
  }
  return rules;
}

// 입력값: RGBA 픽셀 데이터와 이미지 크기
// 출력값: 지운 픽셀 줄의 수
// 기능: 표 선을 흰색으로 바꾸고 원본 사진은 그대로 둔다.
export function erasePrintedRules(data, width, height) {
  const horizontal = findPrintedRules(data, width, height, false);
  const vertical = findPrintedRules(data, width, height, true);
  for (const [rules, verticalRule] of [[horizontal, false], [vertical, true]]) {
    for (const { line, start, end } of rules) {
      for (let position = start; position <= end; position += 1) {
        const pixel = (verticalRule ? position * width + line : line * width + position) * 4;
        data.fill(255, pixel, pixel + 4);
      }
    }
  }
  return horizontal.length + vertical.length;
}

// 입력값: 선택한 원본 이미지의 로컬 주소
// 출력값: OCR에 맞게 크기를 조절하고 표 선을 정리한 캔버스
// 기능: 시간표 사진을 브라우저에서 전처리한다.
async function prepareTimetableImage(imageUrl) {
  const image = new Image();
  image.src = imageUrl;
  await image.decode();
  const longestSide = Math.max(image.naturalWidth, image.naturalHeight);
  const scale = Math.min(2200 / longestSide, Math.max(1, 1100 / longestSide));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
  canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
  const context = canvas.getContext("2d", { willReadFrequently: true });
  context.fillStyle = "#fff";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  const pixels = context.getImageData(0, 0, canvas.width, canvas.height);
  if (erasePrintedRules(pixels.data, canvas.width, canvas.height)) context.putImageData(pixels, 0, 0);
  return canvas;
}

// 입력값: 로컬 사진 주소, 현재 교시, 진행 표시와 취소 신호
// 출력값: 확인이 필요한 과목 후보를 포함한 수업 목록
// 기능: 한글과 영문 글자를 브라우저에서 인식하고 모든 종료 경로에서 작업자를 정리한다.
export async function recognizeTimetablePhoto(imageUrl, periods, { signal, onProgress } = {}) {
  let worker;
  let finished = false;
  let stop;
  const stopped = new Promise((resolve, reject) => { stop = reject; });
  const cancel = () => stop(new DOMException("인식 취소", "AbortError"));
  const timeout = window.setTimeout(() => stop(new Error("글자 인식 시간 초과")), 60000);
  signal?.addEventListener("abort", cancel, { once: true });

  try {
    signal?.throwIfAborted();
    const [engine, canvas] = await Promise.race([
      Promise.all([import(ocrModuleUrl), prepareTimetableImage(imageUrl)]),
      stopped,
    ]);
    const { createWorker, PSM } = engine.default ?? engine;
    worker = await Promise.race([
      createWorker(["kor", "eng"], 1, { logger: (message) => onProgress?.(message), errorHandler: stop }).then((readyWorker) => {
        if (finished) void readyWorker.terminate();
        return readyWorker;
      }),
      stopped,
    ]);

    for (const mode of [PSM.SINGLE_BLOCK, PSM.SPARSE_TEXT]) {
      await Promise.race([worker.setParameters({ tessedit_pageseg_mode: mode }), stopped]);
      const { data } = await Promise.race([worker.recognize(canvas, {}, { blocks: true }), stopped]);
      const classes = parseTimetableBlocks(data.blocks, periods);
      if (classes.length) return classes;
    }
    return [];
  } finally {
    finished = true;
    window.clearTimeout(timeout);
    signal?.removeEventListener("abort", cancel);
    await worker?.terminate();
  }
}

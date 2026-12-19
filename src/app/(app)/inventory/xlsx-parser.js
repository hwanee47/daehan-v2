/* =========================================================================
   XLSX 파서 + '소재 관리 리스트' 그리드 해석 (라이브러리 없이)
   .xlsx = ZIP. DecompressionStream('deflate-raw')로 해제 후 XML 파싱.
   지원 양식:
     - 동인/대성형: 헤더(모델·NUT품번·소재규격·분류), 날짜는 윗줄, 라벨은 헤더 행
     - 해비코형:    헤더(모델·품명·강종·소재규격·분류), 날짜가 라벨과 같은 셀("17.08.15\n입고")
   해석 규칙:
     - 입고(+) / 납품(-) / 재고(시작 재고, +) 열은 각각 입출고 내역으로 변환
     - 현재재고·재고확인 열은 그 시점의 실제 잔고(절대값): 계산 잔고와 다르면 '재고 보정' 추가
     - 분류(대한/업체) 2행이 한 부품. 모델이 빈 하위 품목은 위 모델을 이어받음
   ========================================================================= */

/* ---- 최소 ZIP 리더 ---- */
async function unzip(arrayBuffer) {
  const bytes = new Uint8Array(arrayBuffer);
  const dv = new DataView(arrayBuffer);
  const files = {};
  const decoder = new TextDecoder();
  let i = 0;

  while (i + 4 <= bytes.length) {
    const sig = dv.getUint32(i, true);
    if (sig !== 0x04034b50) break;
    const method = dv.getUint16(i + 8, true);
    const flags = dv.getUint16(i + 6, true);
    let compSize = dv.getUint32(i + 18, true);
    const nameLen = dv.getUint16(i + 26, true);
    const extraLen = dv.getUint16(i + 28, true);
    const nameStart = i + 30;
    const name = decoder.decode(bytes.subarray(nameStart, nameStart + nameLen));
    const dataStart = nameStart + nameLen + extraLen;

    if (flags & 0x08 && compSize === 0) {
      let j = dataStart;
      while (j + 4 <= bytes.length) {
        const s = dv.getUint32(j, true);
        if (s === 0x08074b50 || s === 0x04034b50 || s === 0x02014b50) break;
        j++;
      }
      compSize = j - dataStart;
    }

    const compData = bytes.subarray(dataStart, dataStart + compSize);
    let content;
    if (method === 0) content = compData.slice();
    else if (method === 8) content = await inflateRaw(compData);
    else content = new Uint8Array(0);
    files[name] = content;

    i = dataStart + compSize;
    if (flags & 0x08) {
      if (dv.getUint32(i, true) === 0x08074b50) i += 16;
      else i += 12;
    }
  }
  return files;
}

async function inflateRaw(u8) {
  const ds = new DecompressionStream('deflate-raw');
  const stream = new Blob([u8]).stream().pipeThrough(ds);
  const buf = await new Response(stream).arrayBuffer();
  return new Uint8Array(buf);
}

/* ---- 셀 참조 → 행/열 ---- */
function refToRC(ref) {
  const m = /^([A-Z]+)(\d+)$/.exec(ref);
  if (!m) return null;
  let col = 0;
  for (const ch of m[1]) col = col * 26 + (ch.charCodeAt(0) - 64);
  return { col: col - 1, row: parseInt(m[2], 10) - 1 };
}

function decodeXml(s) {
  return String(s)
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(+n))
    .replace(/&amp;/g, '&');
}

function parseSharedStrings(xml) {
  if (!xml) return [];
  const out = [];
  const siRe = /<si>([\s\S]*?)<\/si>/g;
  let m;
  while ((m = siRe.exec(xml))) {
    const parts = [];
    const tRe = /<t[^>]*>([\s\S]*?)<\/t>/g;
    let tm;
    while ((tm = tRe.exec(m[1]))) parts.push(decodeXml(tm[1]));
    out.push(parts.join(''));
  }
  return out;
}

function parseSheet(sheetXml, shared) {
  const rows = [];
  // 빈 서식 행/셀(<row .../>, <c .../>)은 자기닫힘이므로 다음 요소를 삼키지 않게 lazy 매칭
  const rowRe = /<row\b([^>]*?)(?:\/>|>([\s\S]*?)<\/row>)/g;
  const cellRe = /<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g;
  let rowMatch;
  let seq = 0;
  while ((rowMatch = rowRe.exec(sheetXml))) {
    const rowNoM = /\br="(\d+)"/.exec(rowMatch[1] || '');
    const rowIdx = rowNoM ? parseInt(rowNoM[1], 10) - 1 : seq;
    seq = rowIdx + 1;
    const rowContent = rowMatch[2] || '';
    const rowArr = [];
    let cm;
    cellRe.lastIndex = 0;
    while ((cm = cellRe.exec(rowContent))) {
      const attrs = cm[1] || '';
      const inner = cm[2] || '';
      const refM = /r="([A-Z]+\d+)"/.exec(attrs);
      const tM = /t="([^"]+)"/.exec(attrs);
      const type = tM ? tM[1] : 'n';
      let value = '';
      if (type === 'inlineStr') {
        const tm = /<t[^>]*>([\s\S]*?)<\/t>/.exec(inner);
        value = tm ? decodeXml(tm[1]) : '';
      } else {
        const vm = /<v>([\s\S]*?)<\/v>/.exec(inner);
        const raw = vm ? vm[1] : '';
        if (type === 's') value = shared[parseInt(raw, 10)] || '';
        else value = decodeXml(raw);
      }
      const rc = refM ? refToRC(refM[1]) : null;
      const colIdx = rc ? rc.col : rowArr.length;
      rowArr[colIdx] = value;
    }
    rows[rowIdx] = rowArr;
  }
  // 비어 있는 행(구멍)은 빈 배열로 채움
  for (let i = 0; i < rows.length; i++) if (!rows[i]) rows[i] = [];
  return rows;
}

async function readXlsx(file) {
  const ab = await file.arrayBuffer();
  const files = await unzip(ab);
  const dec = new TextDecoder();
  const sharedXml = files['xl/sharedStrings.xml'] ? dec.decode(files['xl/sharedStrings.xml']) : '';
  const shared = parseSharedStrings(sharedXml);

  // sheet1, sheet2, ... 번호순. 헤더가 있는 첫 시트를 쓰기 위해 모두 반환
  const sheetNames = Object.keys(files)
    .filter((n) => /^xl\/worksheets\/[^/]+\.xml$/.test(n))
    .sort((x, y) => parseInt(x.replace(/\D+/g, ''), 10) - parseInt(y.replace(/\D+/g, ''), 10));
  if (sheetNames.length === 0) throw new Error('워크시트를 찾을 수 없습니다.');
  // 시트는 필요할 때만 파싱(서식만 큰 시트를 통째로 읽지 않도록). 셀 메모는 rows.notes 로 함께 전달
  const names = [...(files['xl/workbook.xml'] ? dec.decode(files['xl/workbook.xml']) : '').matchAll(/<sheet\b[^>]*?\bname="([^"]*)"/g)].map((m) => decodeXml(m[1]));
  return sheetNames.map((n, i) => {
    const load = () => {
      const rows = parseSheet(dec.decode(files[n]), shared);
      rows.notes = parseCellNotes(files, n, dec);
      return rows;
    };
    load.sheetName = names[i] || `시트${i + 1}`;
    return load;
  });
}

/* ---- 셀 메모(메모/스레드 댓글) ---- */
function relTarget(files, sheetPath, typeSuffix) {
  const relPath = sheetPath.replace(/([^/]+)$/, '_rels/$1.rels');
  const xml = files[relPath] ? new TextDecoder().decode(files[relPath]) : '';
  const re = /<Relationship\b([^>]*?)\/?>/g;
  let m;
  while ((m = re.exec(xml))) {
    const type = /\bType="([^"]*)"/.exec(m[1]);
    const target = /\bTarget="([^"]*)"/.exec(m[1]);
    if (!type || !target || !type[1].endsWith(typeSuffix)) continue;
    let t = target[1];
    if (t.startsWith('/')) return t.slice(1);
    const parts = sheetPath.split('/').slice(0, -1);
    for (const seg of t.split('/')) {
      if (seg === '..') parts.pop();
      else if (seg !== '.') parts.push(seg);
    }
    return parts.join('/');
  }
  return null;
}
function cleanNote(s) {
  return decodeXml(s)
    .split(/\r?\n/)
    .map((x) => x.trim())
    .filter(Boolean)
    .join(', ');
}
/* 셀 메모에서 `낱말`(불량·소재짧음·부족·소재많음) 수량 추출. 예) 선삭불량:1개 / 1개밀링불량 / 밀링불량 1EA / 소재불량(짧음)-2개 / 소재짧음-3개 / 소재부족-1개
   - word는 정규식 조각. 숫자 뒤에 개·EA 단위가 붙은 경우만 인정(날짜·LOT 번호 오인 방지). 단위가 없으면 '불량:18'처럼 메모 끝에 있을 때만 인정.
     '경도미달' 등 낱말이 없는 표현은 제외.
   - 낱말 뒤 숫자를 우선하고, 없을 때만 앞쪽 '숫자+개'를 본다(괄호·슬래시·쉼표·숫자·밑줄을 넘지 않는 8자 이내). 같은 낱말은 한 번만 센다. */
function extractQty(note, word) {
  const text = String(note || '');
  if (!new RegExp(word).test(text)) return 0;
  const counted = new Set(); // 이미 수량을 잡은 낱말의 위치
  let total = 0;
  const after = new RegExp(`(${word})(?:\\([^)]*\\))?[\\s:\\-]*(\\d+)(?:\\s*(?:개|EA|ea)|(?=\\s*$|\\s*[,/]\\s))`, 'g');
  for (const m of text.matchAll(after)) {
    counted.add(m.index);
    total += Number(m[2]);
  }
  const before = new RegExp(`(\\d+)\\s*(?:개|EA|ea)[^\\d_/,()]{0,8}?(?:\\([^)]*\\))?(${word})`, 'g');
  for (const m of text.matchAll(before)) {
    const pos = m.index + m[0].length - m[2].length;
    if (counted.has(pos)) continue;
    counted.add(pos);
    total += Number(m[1]);
  }
  return total;
}
/* 불량 수량 = '불량' + '소재짧음'(소재 길이가 짧아 못 쓰게 된 것) */
/* 메모에서 열처리 LOT 코드번호 추출 (예: 미성:26E26-A4-02, 25I9-A4-1:300EA LOT, LOT:23k16P1-04, 22G28P3-01:445개)
   'LOT'·'미성' 같은 단어가 없어도 같은 모양(연도2자리+알파벳+일자 / 알파벳+숫자 / 순번)의 번호면 모두 인식.
   대한 일련번호(HN5ILIG001~058)·타각 코드(D25F1)는 모양이 달라 제외. 여러 개면 ', '로 연결, 중복은 한 번만 */
const LOT_CODE_RE = /(?<![A-Za-z0-9])\d{1,2}\+?[A-Za-z]{1,2}\d{1,2}\s?-?\s?[A-Za-z]\d\s?-?\s?\d{1,2}[A-Za-z]?(?![A-Za-z0-9])/g;
export function extractLot(note) {
  const found = [];
  for (const m of String(note || '').matchAll(LOT_CODE_RE)) {
    const code = m[0].replace(/[+\s]/g, '').toUpperCase();
    if (!found.includes(code)) found.push(code);
  }
  return found.join(', ');
}

export const extractDefect = (note) => extractQty(note, '불량') + extractQty(note, '소재\\s?짧음');
/* 소재- 수량: '소재부족'뿐 아니라 '1개부족'·'부족:2개'·'소재1개부족'처럼 '부족'이 들어간 표기 전부 */
export const extractShortage = (note) => extractQty(note, '부족');
/* 소재많음 수량: '소재많음-2개'·'2개소재많음' 외에 '소재50개많음'·'1개많음'처럼 숫자가 앞에 붙는 표기도 읽는다 */
export const extractSurplus = (note) => {
  const text = String(note || '');
  let total = extractQty(text, '소재\\s?많음');
  for (const m of text.matchAll(/(\d+)\s*(?:개|EA|ea)\s*많음/g)) total += Number(m[1]);
  return total;
};

/* 시트의 셀 메모 → Map("행:열" 0-기준 → 메모 텍스트). 작성자 접두어("대한정밀:")는 제거하고 줄바꿈은 ", "로 연결 */
function parseCellNotes(files, sheetPath, dec) {
  const notes = new Map();
  const put = (ref, text) => {
    const rc = refToRC(ref);
    const t = cleanNote(text);
    if (rc && t) notes.set(`${rc.row}:${rc.col}`, t);
  };
  // 최신 Excel '스레드 댓글': 본문은 threadedComment 파일에 있고, 일반 메모 파일에는 안내 문구만 있음
  const threadedPath = relTarget(files, sheetPath, '/threadedComment');
  const threaded = new Map(); // ref → [본문...]
  if (threadedPath && files[threadedPath]) {
    const xml = dec.decode(files[threadedPath]);
    const re = /<threadedComment\b([^>]*)>([\s\S]*?)<\/threadedComment>/g;
    let m;
    while ((m = re.exec(xml))) {
      const ref = /\bref="([A-Z]+\d+)"/.exec(m[1]);
      const tx = /<text>([\s\S]*?)<\/text>/.exec(m[2]);
      if (!ref || !tx) continue;
      if (!threaded.has(ref[1])) threaded.set(ref[1], []);
      threaded.get(ref[1]).push(tx[1]);
    }
    for (const [ref, list] of threaded) put(ref, list.join('\n'));
  }
  const commentsPath = relTarget(files, sheetPath, '/comments');
  if (commentsPath && files[commentsPath]) {
    const xml = dec.decode(files[commentsPath]);
    const authors = [...xml.matchAll(/<author>([\s\S]*?)<\/author>/g)].map((a) => decodeXml(a[1]));
    const re = /<comment\b([^>]*)>([\s\S]*?)<\/comment>/g;
    let m;
    while ((m = re.exec(xml))) {
      const ref = /\bref="([A-Z]+\d+)"/.exec(m[1]);
      if (!ref || threaded.has(ref[1])) continue;
      const aid = /\bauthorId="(\d+)"/.exec(m[1]);
      const author = aid ? authors[+aid[1]] || '' : '';
      const body = m[2].replace(/<rPh\b[\s\S]*?<\/rPh>/g, '');
      let text = [...body.matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)].map((x) => x[1]).join('');
      text = decodeXml(text);
      if (author && text.startsWith(`${author}:`)) text = text.slice(author.length + 1);
      if (/^\[스레드 댓글\]/.test(text.trim())) continue; // 스레드 댓글의 호환용 안내 문구
      put(ref[1], text);
    }
  }
  return notes;
}

/* ---- 그리드 해석 ---- */
function normLabel(s) {
  return String(s || '').replace(/\s+/g, '');
}
function findHeaderRow(rows) {
  for (let r = 0; r < Math.min(rows.length, 8); r++) {
    const joined = (rows[r] || []).join('|');
    // 모델 + (NUT품번 | 품번 | 품명) 이 있는 행을 헤더로 본다
    if (/모델/.test(joined) && /(품번|품명|NUT)/i.test(joined)) return r;
  }
  return -1;
}
function classifyDateCol(label) {
  const l = normLabel(label);
  if (/동인.*입고|입고/.test(l)) return 'in';
  if (/[납닙][품픔]|출고/.test(l)) return 'out';
  // 현재재고 / 재고확인 / 확인재고: 그 시점의 '실제 잔고'(절대값) 기준점
  if (/현재.*재고|재고확인|확인재고/.test(l)) return 'now';
  if (/대한.*재고|재고/.test(l)) return 'base';
  return null;
}
function parseNum(v) {
  if (v == null || v === '') return null;
  const t = String(v).replace(/[,\s]/g, '');
  // 셀에 '300+390'처럼 합산식이 문자로 적힌 경우 합계로 계산
  if (/^\d+(\.\d+)?(\+\d+(\.\d+)?)+$/.test(t)) return t.split('+').reduce((a, b) => a + Number(b), 0);
  const n = Number(t);
  return isNaN(n) ? null : n;
}
const pad2 = (n) => String(n).padStart(2, '0');
/* 날짜로 볼 수 있는 문자열인지 (엑셀 시리얼 / M/D / YY.MM.DD / YYYY-MM-DD) */
function isDateLike(v) {
  const s = String(v == null ? '' : v).trim();
  if (/^\d+(\.\d+)?$/.test(s)) {
    const n = Number(s);
    return n > 20000 && n < 90000;
  }
  return /^\d{1,2}[/.\-]\d{1,2}$/.test(s) || /^(\d{2}|\d{4})[/.\-]\d{1,2}[/.\-]\d{1,2}$/.test(s);
}
function normalizeDate(v) {
  const s = String(v).trim();
  if (/^\d+(\.\d+)?$/.test(s)) {
    const n = Number(s);
    if (n > 20000 && n < 90000) {
      const d = new Date(Date.UTC(1899, 11, 30) + n * 86400000);
      return d.toISOString().slice(0, 10);
    }
  }
  let m = /^(\d{4})[/.\-](\d{1,2})[/.\-](\d{1,2})$/.exec(s);
  if (m) return `${m[1]}-${pad2(+m[2])}-${pad2(+m[3])}`;
  // 2자리 연도: 17.08.15 → 2017-08-15
  m = /^(\d{2})[/.\-](\d{1,2})[/.\-](\d{1,2})$/.exec(s);
  if (m) return `${2000 + +m[1]}-${pad2(+m[2])}-${pad2(+m[3])}`;
  m = /^(\d{1,2})[/.\-](\d{1,2})$/.exec(s);
  if (m) return `${new Date().getFullYear()}-${pad2(+m[1])}-${pad2(+m[2])}`;
  return s || '';
}
/* 헤더 셀에서 날짜와 라벨 분리.
   "17.08.15\n입고" / "22.08.09납품" / "18 10/08\n  납품" → { date, label }, "동인 입고" → { date:'', label:'동인 입고' } */
const HDR_YMD_RE = /^\s*(\d{2}|\d{4})[\s./-]+(\d{1,2})[\s./-]+(\d{1,2})/;
function splitHeaderCell(raw) {
  const s = String(raw == null ? '' : raw).trim();
  let m = HDR_YMD_RE.exec(s);
  if (m) return { date: `${m[1]}.${m[2]}.${m[3]}`, label: s.slice(m[0].length).trim() };
  m = /^(\d{1,2}[/.\-]\d{1,2})\s+(\D[\s\S]*)$/.exec(s);
  if (m) return { date: m[1], label: m[2].trim() };
  return { date: '', label: s };
}
/* 연도 오타 보정: 직전 열 날짜보다 90일 넘게 과거인데 +1년이면 자연스러운 위치면 +1년 (예: 20.12.31 다음 열 '20.01.08' → 2021-01-08) */
function fixYearTypo(d, prev) {
  if (!prev || !/^\d{4}-\d{2}-\d{2}$/.test(d)) return d;
  const day = (x) => new Date(x + 'T00:00:00Z').getTime() / 86400000;
  if (day(prev) - day(d) > 90) {
    const cand = `${+d.slice(0, 4) + 1}${d.slice(4)}`;
    if (Math.abs(day(cand) - day(prev)) <= 120) return cand;
  }
  return d;
}
/* 모델 셀 정리: 줄바꿈으로 여러 모델이 적힌 경우 " / "로 연결 */
function cleanModel(v) {
  const parts = String(v || '')
    .split(/\s*[\r\n]+\s*/)
    .map((x) => x.trim().replace(/^\/\s*/, '').replace(/\s*\/$/, ''))
    .filter(Boolean);
  return parts.join(' / ');
}

function interpretGrid(rows) {
  const noteAt = (r, c) => (rows.notes && rows.notes.get(`${r}:${c}`)) || ''; // 해당 셀의 메모(없으면 '')
  const hdrRow = findHeaderRow(rows);
  if (hdrRow < 0) {
    const err = new Error('헤더(모델/NUT품번)를 찾지 못했습니다.');
    err.noHeader = true;
    throw err;
  }

  const header = rows[hdrRow].map(normLabel);
  const col = {};
  header.forEach((h, idx) => {
    if (/모델/.test(h) && col.model == null) col.model = idx;
    else if (/(NUT)?품번/i.test(h) && col.code == null) col.code = idx;
    else if (/품명/.test(h) && col.name == null) col.name = idx;
    else if (/(소재)?규격/.test(h) && col.spec == null) col.spec = idx;
    else if (/분류/.test(h) && col.category == null) col.category = idx;
    else if (/강종/.test(h) && col.steel == null) col.steel = idx;
    else if (/순번|번호|no/i.test(h) && col.seq == null) col.seq = idx;
  });
  // NUT품번 열이 없는 양식은 품명을 품번 대신 사용
  if (col.code == null && col.name != null) col.code = col.name;
  if (col.model == null) col.model = 1;
  if (col.code == null) col.code = 2;

  const labelRow = rows[hdrRow];
  const dateHeader = rows[hdrRow - 1] || [];
  const firstDataCol = Math.max(
    (col.category != null ? col.category : Math.max(col.model, col.code, col.spec || 0)) + 1,
    (col.spec != null ? col.spec : 0) + 1
  );

  // 이벤트 열: 날짜는 헤더 셀 안("17.08.15\n입고") 또는 윗줄에서 읽는다.
  // 날짜가 없는 열은 직전 날짜를 이어받고, 맨 앞의 날짜 없는 열은 첫 날짜로 채운다.
  const eventCols = [];
  let lastDate = '';
  for (let c = firstDataCol; c < labelRow.length; c++) {
    const { date: inDate, label } = splitHeaderCell(labelRow[c]);
    const kind = classifyDateCol(label);
    const above = dateHeader[c];
    if (inDate) lastDate = fixYearTypo(normalizeDate(inDate), lastDate);
    else if (above != null && isDateLike(above)) lastDate = normalizeDate(above);
    if (kind) eventCols.push({ idx: c, kind, date: lastDate, label: normLabel(label) });
  }
  // 지원하지 않는 양식 차단: '소재재고/완제품재고' 2행 구조(재고현황 열)이거나,
  // 날짜 열 대부분이 입고/납품/재고로 분류되지 않는 경우(업체명이 라벨인 양식 등)
  const headerCellCount = labelRow.slice(firstDataCol).filter((v) => String(v || '').trim() !== '').length;
  const unknownCount = headerCellCount - eventCols.length;
  if (/재고현황/.test(header.join('')) || (unknownCount >= 5 && unknownCount / headerCellCount > 0.3)) {
    throw new Error(
      "지원하지 않는 양식입니다. '소재재고/완제품재고' 구조이거나 날짜 열의 라벨이 입고/납품/재고가 아닌 파일은 " +
        '입출고 내역으로 정확히 변환할 수 없어 업로드하지 않습니다.'
    );
  }

  const firstDated = eventCols.find((e) => e.date);
  if (firstDated) for (const e of eventCols) if (!e.date) e.date = firstDated.date;

  const baseCategory = (() => {
    if (col.category == null) return '';
    for (let r = hdrRow + 1; r < rows.length; r++) {
      const v = String((rows[r] || [])[col.category] || '').trim();
      if (v) return v;
    }
    return '';
  })();

  const partsMap = new Map();
  const txns = [];
  const snaps = []; // '현재 재고' 열 값: { key, row, col, date, val }
  let pendingPart = null;
  let curModel = '';

  for (let r = hdrRow + 1; r < rows.length; r++) {
    const row = rows[r] || [];
    const hasAny = row.some((v) => String(v || '').trim() !== '');
    if (!hasAny) continue;

    const rawModel = cleanModel(row[col.model]);
    const code = String(row[col.code] || '').replace(/\s+/g, ' ').trim();
    // 규격 셀에 줄바꿈으로 여러 규격이 적힌 경우 ' / '로 연결
    const spec = col.spec != null ? String(row[col.spec] || '').split(/\s*[\r\n]+\s*/).map((x) => x.trim()).filter(Boolean).join(' / ') : '';
    const category = col.category != null ? String(row[col.category] || '').trim() : '';

    // 새 부품 시작 판정
    //  - 분류(대한/업체) 열이 있고 값이 있으면: 첫 분류(대한) 행이 시작, 업체 행은 그 부품의 계속 행
    //  - 분류가 비었거나 열이 없으면: 모델/품번이 있는 행이 시작
    let isStart;
    if (!pendingPart) isStart = true;
    else if (category && baseCategory) isStart = category === baseCategory;
    // 분류 열이 없고 강종 열이 있는 양식(D&A): 부품은 [모델·품명·강종…] 행 + 수량 행의 2행.
    // 모델과 강종이 모두 빈 행은 위 부품의 수량 행(품명·규격 칸에 참고용 글자가 있어도)으로 본다.
    else if (col.steel != null) isStart = !!(rawModel || (code && String(row[col.steel] || '').trim()));
    else isStart = !!(rawModel || code);

    let key;
    if (isStart) {
      if (rawModel) curModel = rawModel;
      const model = rawModel || curModel; // 모델이 빈 하위 품목(너트/와셔 등)은 위 모델을 이어받음
      if (!model && !code) continue;
      key = `${model}|${code}|${spec}`;
      if (!partsMap.has(key)) {
        partsMap.set(key, { model, code, spec, key });
      }
      pendingPart = partsMap.get(key);
    } else {
      key = pendingPart.key;
    }

    for (const ev of eventCols) {
      const num = parseNum(row[ev.idx]);
      if (num == null) continue;
      if (ev.kind === 'now') {
        // '현재 재고'(0 포함)는 그 행(대한/업체)의 해당 시점 실제 잔고
        snaps.push({ key, row: r, col: ev.idx, date: ev.date, val: num });
        continue;
      }
      if (num === 0) continue;
      if (ev.kind === 'in') {
        const note = noteAt(r, ev.idx);
        txns.push({ key, type: 'in', qty: num, defect: extractDefect(note), shortage: extractShortage(note), surplus: extractSurplus(note), lot: extractLot(note), date: ev.date, note, col: ev.idx, row: r });
      } else if (ev.kind === 'out') {
        const note = noteAt(r, ev.idx);
        txns.push({ key, type: 'out', qty: num, defect: extractDefect(note), shortage: extractShortage(note), surplus: extractSurplus(note), lot: extractLot(note), date: ev.date, note, col: ev.idx, row: r });
      } else if (ev.kind === 'base') {
        // 재고 열의 값은 각각 해당 시점에 잡힌 시작 재고(대한/업체 행 합산)
        if (num > 0) txns.push({ key, type: 'in', qty: num, date: ev.date, note: noteAt(r, ev.idx), lot: extractLot(noteAt(r, ev.idx)), init: true, col: ev.idx, row: r });
      }
    }
  }

  // 시작 재고가 맨 앞에 오도록 정렬(나머지는 입력 순서 유지)
  const isInit = (t) => t.init;
  const ordered = [...txns.filter(isInit), ...txns.filter((t) => !isInit(t))];

  // 보정: 엑셀의 '현재 재고' 셀은 사람이 만든 수식이라 입출고 기록 합계와 다를 수 있다.
  // 각 행(대한/업체)의 원장을 열 순서대로 따라가며 '현재 재고' 값과 계산 잔고가 다르면
  //  1) 직전 기록 하나의 입고/납품을 뒤집으면 정확히 맞는 경우(헤더 오기 추정) → 그 기록의 구분을 뒤집고,
  //  2) 그 외에는 차이만큼 '재고 보정' 내역을 추가해
  // 앱의 재고가 엑셀의 현재 재고와 일치하도록 한다. (기록 합계와 일치하는 파일은 아무 것도 바뀌지 않음)
  const ADJ_NOTE = '재고 보정 (엑셀 현재재고 기준)';
  const FLIP_NOTE = ' [구분 보정]';
  const adjusted = new Map(); // key → { adj, flip, net }
  const bump = (key, field, net = 0) => {
    const a = adjusted.get(key) || { adj: 0, flip: 0, net: 0 };
    a[field] += 1;
    a.net += net;
    adjusted.set(key, a);
  };
  const ledgers = new Map(); // `${key}\u0001${row}` → 이벤트(입출고 객체 + 스냅샷) 목록
  const ledgerOf = (key, row) => {
    const id = `${key}\u0001${row}`;
    if (!ledgers.has(id)) ledgers.set(id, []);
    return ledgers.get(id);
  };
  for (const t of ordered) ledgerOf(t.key, t.row).push(t);
  for (const sn of snaps) ledgerOf(sn.key, sn.row).push(sn);
  const adjTxns = [];
  for (const events of ledgers.values()) {
    events.sort((x, y) => x.col - y.col);
    let running = 0;
    let since = []; // 직전 '현재 재고' 이후의 입출고 기록
    for (const e of events) {
      if (!('val' in e)) {
        running += (e.type === 'in' ? e.qty : -e.qty) - (e.defect || 0) - (e.shortage || 0) + (e.surplus || 0); // 불량·소재부족은 차감, 소재많음은 가산
        since.push(e);
        continue;
      }
      if (e.val !== running) {
        const delta = e.val - running;
        const flippable = since.filter((t) => (t.type === 'out' && delta === 2 * t.qty) || (t.type === 'in' && delta === -2 * t.qty));
        if (flippable.length === 1) {
          const t = flippable[0];
          t.type = t.type === 'in' ? 'out' : 'in';
          t.note = (t.note + FLIP_NOTE).trim();
          t.adj = 'flip';
          bump(e.key, 'flip');
        } else {
          adjTxns.push({ key: e.key, type: delta > 0 ? 'in' : 'out', qty: Math.abs(delta), date: e.date, note: ADJ_NOTE, adj: 'adjust' });
          bump(e.key, 'adj', delta);
        }
        running = e.val;
      }
      since = [];
    }
    // 마지막 '현재 재고'(없으면 처음부터) 이후에 적힌 메모 속 불량·소재-·소재+ 수량은 엑셀 재고에 반영돼 있지 않으므로,
    // 그만큼을 되돌리는 보정 내역을 추가해 앱 재고가 엑셀의 마지막 현재 재고(+이후 입출고)와 같아지게 한다.
    if (since.length > 0) {
      const side = since.reduce((a, t) => a - (t.defect || 0) - (t.shortage || 0) + (t.surplus || 0), 0);
      if (side !== 0) {
        const last = since[since.length - 1];
        adjTxns.push({ key: last.key, type: side < 0 ? 'in' : 'out', qty: Math.abs(side), date: last.date, note: ADJ_NOTE, adj: 'adjust' });
        bump(last.key, 'adj', -side);
      }
    }
  }
  const finalTxns = [...ordered, ...adjTxns];
  const adjustments = [...adjusted].map(([key, a]) => {
    const p = partsMap.get(key);
    return { model: p.model, code: p.code, spec: p.spec, adj: a.adj, flip: a.flip, net: a.net };
  });

  const parts = [...partsMap.values()].map((p) => ({ model: p.model, code: p.code, spec: p.spec }));
  const outTxns = finalTxns.map(({ col, row, ...t }) => { void col; void row; return t; });
  return { parts, txns: outTxns, adjustments };
}

/* ---- 공개 API ---- */
export async function parseExcelFile(file) {
  const sheets = await readXlsx(file);
  // 해석 가능한 첫 시트를 사용. 지원하지 않는 양식의 시트(예: 동양물산 소재/완제품 2행)는 건너뛰고
  // 건너뛴 시트 이름을 skippedSheets 로 알린다. 해석 가능한 시트가 하나도 없으면 첫 오류를 그대로 표시.
  let result = null;
  let firstErr = null;
  let headerErr = null; // 헤더는 있는데 해석할 수 없었던 첫 오류
  const skippedSheets = [];
  for (const loadRows of sheets) {
    try {
      result = interpretGrid(loadRows());
      break;
    } catch (e) {
      if (!firstErr) firstErr = e;
      if (e.noHeader) continue; // 헤더가 없는 시트(빈 시트·서식만 큰 시트)는 조용히 건너뜀
      if (!headerErr) headerErr = e;
      skippedSheets.push(loadRows.sheetName);
    }
  }
  if (!result) throw headerErr || firstErr;
  // 동양물산 파일: Sheet1(소재/완제품 2행 양식)을 해석할 수 없는데, 같은 파일 안의 오래된 D&A 시트만 반영되면
  // 오해하기 쉬우므로 지원 전까지 업로드를 막는다. (D&A 파일과 Sheet1이 동일해 시트 구조로는 구분 불가 → 파일명으로 판단)
  const fileName = String((file && file.name) || '').normalize('NFC');
  if (skippedSheets.length > 0 && fileName.includes('동양물산')) throw headerErr;
  if (result.parts.length === 0) throw new Error('불러올 부품을 찾지 못했습니다. 엑셀 형식을 확인하세요.');
  return { ...result, skippedSheets };
}

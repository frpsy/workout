// 하루 루틴: 평일·토요일·일요일 시간표, 지금 할 일과 다음 할 일, 그날 체크한 항목.
// 시간표는 설정(config.routine)에, 그날 체크는 하루 기록(day.routine: 항목 id 목록)에 둡니다. 설정이 없으면 기본 루틴을 씁니다.

import { addDays, isDateStr, parse } from './dates.js';

export const ROUTINE_SETS = [
  { id: 'weekday', label: '평일' },
  { id: 'sat', label: '토요일' },
  { id: 'sun', label: '일요일' },
];

/** 항목 종류: 목록 점과 지금 카드의 색을 고름 */
export const ROUTINE_KINDS = {
  mind: '마음',
  light: '햇빛',
  food: '식사',
  focus: '집중',
  move: '운동',
  rest: '쉼',
};

export const ROUTINE_MAX = 30; // 한 시간표의 항목 수 상한
export const ROUTINE_TITLE_MAX = 20;
export const ROUTINE_NOTE_MAX = 60;
export const ROUTINE_EXTRA_MAX = 30; // 습관 쌓기 신호·함께 할 즐거움·2분 버전 글자 수 상한

/** 아토믹 해빗 네 가지 법칙 중 항목마다 적어 두는 세 칸(모두 선택). 분명하게 = 신호, 매력적으로 = 함께, 쉽게 = 2분 버전 */
export const ROUTINE_EXTRAS = [
  { f: 'cue', label: '신호', hint: '신호: ~한 뒤 바로(선택)' },
  { f: 'pair', label: '함께', hint: '함께 하면 즐거운 것(선택)' },
  { f: 'mini', label: '2분', hint: '바쁜 날 2분 버전(선택)' },
];

const ID_RE = /^[A-Za-z0-9_-]{1,40}$/;
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

const item = (id, t, kind, title, note = '', extra = {}) => {
  const out = { id, t, kind, title, ...(note ? { note } : {}) };
  for (const { f } of ROUTINE_EXTRAS) if (extra[f]) out[f] = extra[f];
  return out;
};

const DAY_START = [item('wake', '06:20', 'mind', '기상·명상', '물 한 컵, 휴대폰 보기 전 명상 10분', { cue: '물 한 컵 마신 뒤 바로', mini: '눈 감고 호흡 2분' })];
const MEALS_AND_NIGHT = [
  item('lunch', '12:00', 'food', '점심', '먹고 10분 걷기'),
  item('dinner', '18:00', 'food', '저녁', '두부로 단백질 넉넉히, 19시에 식사 끝'),
  item('bodyweight', '20:30', 'move', '맨몸운동', '10분, 푸시업·스쿼트·플랭크', { mini: '스쿼트 2분' }),
  item('dim', '21:00', 'rest', '조명 낮추기', '어둡고 따뜻하게'),
  item('screen', '21:50', 'rest', '화면 끄기', '종이책·스트레칭'),
  item('sleep', '22:50', 'rest', '취침', '주말에도 같은 시각'),
];

/**
 * 기본 루틴(2026-12-14 상열님과 정한 하루): 휴버먼 시간표 + 리치 롤의 아침 명상·저녁 마무리 + 브라이언 존슨의 일정한 취침.
 * 아토믹 해빗 법칙(같은 날 덧붙임): 기상·햇빛에 습관 쌓기 신호, 운동에 팟캐스트 짝짓기, 명상·운동에 2분 버전
 * 같은 날 운동 항목 세 곳(평일·토·일)에 철봉 매달리기(데드 행) 1분을 덧붙임
 * 같은 날 세 시간표 모두에 밤 8시 30분 맨몸운동 10분을 덧붙임(ROUTINE_ADDED)
 */
export const DEFAULT_ROUTINE = {
  weekday: [
    ...DAY_START,
    item('daylight', '07:30', 'light', '출근길 햇빛', '바깥 햇빛 10분 이상, 흐린 날은 더 길게', { cue: '현관문을 나서면 바로' }),
    item('coffee', '08:00', 'focus', '첫 커피', '기상 90분 뒤'),
    item('breakfast', '09:00', 'food', '아침', '바나나·두유·견과류'),
    item('deep', '09:00', 'focus', '집중 업무', '11시까지 90분 한 덩어리'),
    item('workout', '11:30', 'move', '운동', 'Zone 2 30분 + 맨몸운동 + 매달리기 1분', { pair: '좋아하는 팟캐스트는 달릴 때만', mini: '푸시업 2분' }),
    ...MEALS_AND_NIGHT,
  ],
  sat: [
    ...DAY_START,
    item('workout', '08:00', 'move', '달리기', '30분, 나가는 길에 햇빛 + 매달리기 1분', { pair: '좋아하는 팟캐스트는 달릴 때만', mini: '운동화 신고 2분 걷기' }),
    item('breakfast', '09:00', 'food', '아침', '바나나·두유·견과류'),
    ...MEALS_AND_NIGHT,
  ],
  sun: [
    ...DAY_START,
    item('workout', '08:00', 'move', '회복', '경사 걷기·스트레칭·매달리기 1분', { mini: '스트레칭 2분' }),
    item('breakfast', '09:00', 'food', '아침', '바나나·두유·견과류'),
    ...MEALS_AND_NIGHT,
  ],
};

/**
 * 기본 루틴의 예전 메모: 저장해 둔 시간표에 이 메모가 글자 그대로 남아 있으면(손대지 않은 항목) 지금 기본 메모로 바꿔 보여 줍니다.
 * 사용자가 고친 메모는 그대로 둡니다
 */
const LEGACY_NOTES = {
  weekday: { workout: ['Zone 2 달리기 30분 + 푸시업·풀업·스쿼트', 'Zone 2 달리기 30분 + 푸시업·풀업·스쿼트 + 매달리기 1분'] },
  sat: { workout: ['30분, 나가는 길에 햇빛'] },
  sun: { workout: ['경사 걷기·스트레칭'] },
};

/**
 * 기본 루틴에 나중에 더한 항목 id. 시간표를 저장해 둔 사용자에게도 한 번 넣어 보여 줍니다.
 * 넣은 뒤에는 시간표의 added 목록에 id를 남겨, 사용자가 지운 항목을 다시 살리지 않습니다
 */
export const ROUTINE_ADDED = ['bodyweight'];

function addNewDefaults(set, list, added) {
  const out = [...list];
  for (const id of ROUTINE_ADDED) {
    if (added.has(id) || out.length >= ROUTINE_MAX || out.some((v) => v.id === id)) continue;
    const d = DEFAULT_ROUTINE[set].find((v) => v.id === id);
    if (d) out.push({ ...d });
  }
  return out.map((v, i) => [v, i]).sort((a, b) => toMin(a[0].t) - toMin(b[0].t) || a[1] - b[1]).map(([v]) => v);
}

function upgradeNote(set, v) {
  if (!LEGACY_NOTES[set]?.[v.id]?.includes(v.note)) return v;
  const note = DEFAULT_ROUTINE[set].find((d) => d.id === v.id)?.note;
  return note ? { ...v, note } : v;
}

/** 그날 쓰는 시간표 이름(평일·토·일) */
export function setFor(date) {
  const d = parse(date).getDay();
  return d === 6 ? 'sat' : d === 0 ? 'sun' : 'weekday';
}

export const toMin = (t) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));

const text = (v, max) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '');

/** 항목 하나: 잘못된 값이면 null */
export function normalizeRoutineItem(raw) {
  if (!isObj(raw) || typeof raw.id !== 'string' || !ID_RE.test(raw.id) || typeof raw.t !== 'string' || !TIME_RE.test(raw.t)) return null;
  const title = text(raw.title, ROUTINE_TITLE_MAX);
  if (!title) return null;
  const note = text(raw.note, ROUTINE_NOTE_MAX);
  const kind = Object.prototype.hasOwnProperty.call(ROUTINE_KINDS, raw.kind) ? raw.kind : 'focus';
  const extra = Object.fromEntries(ROUTINE_EXTRAS.map(({ f }) => [f, text(raw[f], ROUTINE_EXTRA_MAX)]));
  const out = item(raw.id, raw.t, kind, title, note, extra);
  // 편집에서 더한 날. 그 전 날짜의 시간표에는 넣지 않아 지난 기록의 비율이 그대로임(운동 종목의 since와 같은 방식)
  return isDateStr(raw.since) ? { ...out, since: raw.since } : out;
}

/** 시간 순으로(같은 시각이면 넣은 순서 그대로), 같은 id는 처음 것만 */
function normalizeList(raw) {
  if (!Array.isArray(raw)) return null;
  const seen = new Set();
  return raw
    .map(normalizeRoutineItem)
    .filter((v) => v && !seen.has(v.id) && seen.add(v.id))
    .slice(0, ROUTINE_MAX)
    .map((v, i) => [v, i])
    .sort((a, b) => toMin(a[0].t) - toMin(b[0].t) || a[1] - b[1])
    .map(([v]) => v);
}

/**
 * 설정의 루틴: 세 시간표 중 하나라도 있으면 객체, 아니면 null(기본 루틴을 씀). 빠진 시간표는 기본값으로 채움.
 * added: 나중에 더한 기본 항목(ROUTINE_ADDED) 중 이미 반영한 id. 반영 안 한 항목은 넣고, 결과에는 모두 반영함으로 적음
 */
export function normalizeRoutine(raw) {
  if (!isObj(raw)) return null;
  const added = new Set(Array.isArray(raw.added) ? raw.added.filter((v) => typeof v === 'string') : []);
  const out = {};
  let any = false;
  for (const { id } of ROUTINE_SETS) {
    const list = normalizeList(raw[id])?.map((v) => upgradeNote(id, v));
    if (list) any = true;
    out[id] = list ? addNewDefaults(id, list, added) : DEFAULT_ROUTINE[id].map((v) => ({ ...v }));
  }
  return any ? { ...out, added: [...ROUTINE_ADDED] } : null;
}

/** 그날만 따로 고른 시간표(공휴일·휴가): 시간표 이름만, 아니면 null */
export const normalizeRoutineSet = (v) => (ROUTINE_SETS.some((s) => s.id === v) ? v : null);

/** 그날 실제로 쓰는 시간표 이름: 그날만 고른 것(day.routineSet)이 있으면 그것, 없으면 요일대로 */
export const setOn = (date, day) => normalizeRoutineSet(day?.routineSet) || setFor(date);

/** 그날 시간표. day(그날 기록)를 주면 그날만 고른 시간표를 따르고, 나중에 더한 항목은 더한 날부터 넣음 */
export function routineFor(config, date, day) {
  const set = setOn(date, day);
  const list = config?.routine?.[set] || DEFAULT_ROUTINE[set];
  return list.some((v) => v.since > date) ? list.filter((v) => !(v.since > date)) : list;
}

/** 그날 시간표의 운동 시각('HH:MM'): 기본 ‘운동’ 항목이 먼저, 지웠으면 그날 첫 운동 종류 항목. 없으면 '' */
export function workoutTime(config, date, day) {
  const moves = routineFor(config, date, day).filter((v) => v.kind === 'move');
  return (moves.find((v) => v.id === 'workout') || moves[0])?.t || '';
}

/** 그날 체크한 항목 id 목록(중복·잘못된 값 제거). 없으면 빈 배열 */
export function normalizeRoutineChecks(raw) {
  if (!Array.isArray(raw)) return [];
  return [...new Set(raw.filter((v) => typeof v === 'string' && ID_RE.test(v)))].slice(0, ROUTINE_MAX * 3);
}

/** 그날 2분 버전으로 한 항목 id 목록: 체크한 항목 안에서만 */
export function normalizeRoutineMini(raw, checks) {
  const done = new Set(normalizeRoutineChecks(checks));
  return normalizeRoutineChecks(raw).filter((v) => done.has(v));
}

/**
 * 한 항목을 며칠 이어서 했는지. 오늘 아직 안 했으면 어제부터 셉니다(오늘이 끝나기 전에는 끊긴 게 아님).
 * 그 항목이 없는 요일(예: 평일에만 있는 햇빛)은 건너뛰고, 있는데 안 한 날에서 멈춥니다.
 */
export function routineStreak(config, days, id, today, max = 400) {
  const has = (date) => normalizeRoutineChecks(days?.[date]?.routine).includes(id);
  let d = has(today) ? today : addDays(today, -1);
  let n = 0;
  for (let i = 0; i < max; i++, d = addDays(d, -1)) {
    if (!routineFor(config, d, days?.[d]).some((v) => v.id === id)) continue;
    if (!has(d)) break;
    n++;
  }
  return n;
}

/** 어제 루틴을 쓴 날(체크가 하나라도 있음)인데 이 항목만 걸렀는지: ‘두 번 연속 거르지 않기’ 안내에 씀 */
export function missedYesterday(config, days, id, today) {
  const y = addDays(today, -1);
  const checks = normalizeRoutineChecks(days?.[y]?.routine);
  return checks.length > 0 && !checks.includes(id) && routineFor(config, y, days?.[y]).some((v) => v.id === id);
}

const LATE_FROM = '18:00';
const LATE_UNTIL = 12 * 60;

/** 어제 저녁에 체크하지 않은 일. 잠든 뒤에는 누를 수 없는 화면 끄기·취침을 오전에 적게 함. 어제 루틴을 쓴 날에만 */
export function lateItems(config, days, today, minutes) {
  const y = addDays(today, -1);
  const checks = normalizeRoutineChecks(days?.[y]?.routine);
  if (minutes >= LATE_UNTIL || !checks.length) return [];
  return routineFor(config, y, days[y]).filter((v) => toMin(v.t) >= toMin(LATE_FROM) && !checks.includes(v.id));
}

/**
 * 루틴 꾸준함: 최근 span일 동안 항목마다 해야 했던 날(due)과 한 날(done), 낮은 순.
 * 루틴을 처음 체크한 날부터 세고, 아직 끝나지 않은 오늘은 한 일만 셉니다. recent·before는 최근 7일과 그 전 7일의 완료율(%)
 */
export function routineSteady(config, days, today, span = 28) {
  const first = Object.keys(days || {}).filter((d) => d <= today && normalizeRoutineChecks(days[d]?.routine).length).sort()[0];
  const items = new Map();
  const weeks = [[0, 0], [0, 0]];
  for (let i = 0; first && i < span; i++) {
    const date = addDays(today, -i);
    if (date < first) break;
    const checks = new Set(normalizeRoutineChecks(days[date]?.routine));
    for (const v of routineFor(config, date, days[date])) {
      const done = checks.has(v.id);
      if (!i && !done) continue;
      const row = items.get(v.id) || { id: v.id, t: v.t, title: v.title, done: 0, due: 0 };
      row.due++;
      row.done += done;
      items.set(v.id, row);
      const week = weeks[Math.floor(i / 7)];
      if (week) (week[1]++, (week[0] += done));
    }
  }
  const pct = (done, due) => (due ? Math.round((done / due) * 100) : null);
  return {
    items: [...items.values()].map((v) => ({ ...v, pct: pct(v.done, v.due) })).sort((a, b) => a.pct - b.pct || toMin(a.t) - toMin(b.t)),
    recent: pct(...weeks[0]),
    before: pct(...weeks[1]),
  };
}

/**
 * 지금 시각(분, 0~1439)에 맞는 항목: now는 시작한 마지막 항목, next는 아직 시작 전인 첫 항목, nextIn은 남은 분.
 * 첫 항목 전이면 now는 null, 마지막 항목 뒤면 next는 null
 */
export function nowNext(items, minutes) {
  let now = null;
  let next = null;
  for (const v of items) {
    if (toMin(v.t) <= minutes) now = v;
    else if (!next) next = v;
  }
  return { now, next, nextIn: next ? toMin(next.t) - minutes : null };
}

/** '35분 뒤' · '1시간 5분 뒤' */
export function inLabel(min) {
  if (min < 60) return `${min}분 뒤`;
  const h = Math.floor(min / 60);
  const m = min % 60;
  return m ? `${h}시간 ${m}분 뒤` : `${h}시간 뒤`;
}

/** 새 항목 id */
export function newRoutineId(existing) {
  let id;
  do id = 'r' + Math.random().toString(36).slice(2, 8);
  while (existing.has(id));
  return id;
}

/**
 * 하루 마무리(밤 카드): 밤에 오늘을 한 번 눌러 돌아봄. 그날 기록 day.wrap에 고른 id 하나만 남깁니다.
 * 루틴 체크(day.routine)와는 따로라, 골라도 항목을 저절로 체크하지 않습니다
 */
export const WRAP_CHOICES = [
  { id: 'both', label: '운동하고 명상도 했어요' },
  { id: 'move', label: '운동만 했어요' },
  { id: 'rest', label: '오늘은 쉬었어요' },
];
export const WRAP_FROM = '20:30'; // 이 시각부터 자정 전까지 하루 탭에 보임(밤 맨몸운동 시각)

/** 하루 마무리 값: 고를 수 있는 id만, 아니면 null */
export const normalizeWrap = (v) => (WRAP_CHOICES.some((c) => c.id === v) ? v : null);

/** 지금 시각(분)이 밤 카드를 보일 때인지 */
export const isWrapTime = (minutes) => minutes >= toMin(WRAP_FROM) && minutes < 24 * 60;

// 저장 형식 정규화와 이전 버전(v1) 데이터 변환.
// 저장소에서 읽은 값은 모두 여기를 거쳐 앱 상태가 됩니다.

import { DEFAULT_EXERCISES, DEFAULT_PLAN, DEFAULT_SETS, LEVELS, LIMITS, SCHEMA_VERSION, UNITS } from './config.js';
import { isDateStr } from './dates.js';
import { MAX_LOG } from './setlog.js';
import { normalizeRecover, programById } from './program.js';
import { libById, normalizeEquipment } from './library.js';
import { normalizeBodyKg } from './body.js';
import { normalizeRoutine, normalizeRoutineChecks, normalizeRoutineMini, normalizeRoutineSet, normalizeWrap } from './routine.js';

const ID_RE = /^[A-Za-z0-9_-]{1,40}$/;
const RESERVED = new Set(['date', 'v', 'entries', 'pm', 'workSec', 'sessions', 'level', 'note', 'stretch', 'rounds', 'activeEntries', 'sessionClosed', 'log', 'run', 'mini', 'full', 'recover', 'bodyKg', 'routine', 'routineMini', 'wrap']);
const MAX_WORK_SEC = 86400; // 하루 총 운동시간 상한(24시간)
export const NOTE_MAX = 200; // 운동 소감·감사한 일 글자 수 상한
export const MAX_SESSIONS = 20; // 하루에 남기는 운동 구간(시작·종료) 수 상한

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const inRange = (v, [lo, hi]) => typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi;
const clone = (v) => JSON.parse(JSON.stringify(v));
export const roundKg = (v) => Math.round(v * 2) / 2;

export function defaultConfig(startDate) {
  return { v: SCHEMA_VERSION, startDate, exercises: clone(DEFAULT_EXERCISES), plan: { ...DEFAULT_PLAN }, restDays: [] };
}

export function normalizeExercise(raw) {
  if (!isObj(raw) || typeof raw.id !== 'string' || !ID_RE.test(raw.id) || RESERVED.has(raw.id)) return null;
  const name = typeof raw.name === 'string' ? raw.name.trim().slice(0, LIMITS.nameLength) : '';
  // 예전 기본 이름의 맞춤법을 바로잡음(외래어 표기법: push-up → 푸시업). 저장돼 있던 설정도 열 때 새 이름으로 보임
  const fixed = name === '푸쉬업' ? '푸시업' : name;
  const dflt = DEFAULT_EXERCISES.find((d) => d.id === raw.id);
  const max = inRange(raw.max, LIMITS.max) ? Math.round(raw.max) : (dflt?.max ?? 0);
  return {
    id: raw.id,
    name: fixed || '운동',
    unit: Object.prototype.hasOwnProperty.call(UNITS, raw.unit) ? raw.unit : 'reps',
    base: inRange(raw.base, LIMITS.base) ? Math.round(raw.base) : 10,
    step: inRange(raw.step, LIMITS.step) ? raw.step : 1,
    // 세트당 목표 상한. 저장된 값이 없으면 기본 운동(푸시업·풀업·스쿼트)은 기본 상한을 따름, 0이면 상한 없음
    ...(max > 0 ? { max } : {}),
    // 이전 설정에는 세트가 없어 기본 세트로 읽습니다. 이미 완료한 날은 기록에 남은 sets(없으면 1)를 씁니다.
    sets: inRange(raw.sets, LIMITS.sets) ? Math.round(raw.sets) : DEFAULT_SETS,
    active: raw.active !== false,
    // 추가한 날. 이전 날짜의 연속 기록 계산에서 이 운동을 빼기 위한 값 (없으면 처음부터 있던 운동)
    ...(isDateStr(raw.since) ? { since: raw.since } : {}),
    // 운동 도감의 동작 id(자세 요령·쉬운/어려운 동작 안내용). 직접 만든 운동은 없음
    ...(typeof raw.lib === 'string' && libById(raw.lib) ? { lib: raw.lib } : {}),
    // 아령 무게(kg). 없으면 맨몸 운동
    ...(inRange(raw.kg, LIMITS.kg) ? { kg: roundKg(raw.kg) } : {}),
    // 무게를 올린 날: 이 날이 든 주부터 목표 개수를 다시 시작 개수부터 늘림(이중 점진)
    ...(isDateStr(raw.from) ? { from: raw.from } : {}),
  };
}

function normalizePlan(p) {
  p = isObj(p) ? p : {};
  return {
    mode: p.mode === 'adaptive' ? 'adaptive' : 'linear',
    recoveryEvery: inRange(p.recoveryEvery, LIMITS.recoveryEvery) ? Math.round(p.recoveryEvery) : DEFAULT_PLAN.recoveryEvery,
    recoveryRatio: inRange(p.recoveryRatio, LIMITS.recoveryRatio) ? p.recoveryRatio : DEFAULT_PLAN.recoveryRatio,
    passDays: inRange(p.passDays, LIMITS.passDays) ? Math.round(p.passDays) : DEFAULT_PLAN.passDays,
  };
}

/** 쉬는 요일(0=일 … 6=토). 모든 요일을 쉬는 값은 받지 않습니다. */
export function normalizeRestDays(v) {
  if (!Array.isArray(v)) return [];
  const days = [...new Set(v.filter((n) => Number.isInteger(n) && n >= 0 && n <= 6))].sort((a, b) => a - b);
  return days.length >= 7 ? [] : days;
}

/** v1({push:{base,step},...}) 과 v2({exercises:[...]}) 모두 받습니다. */
export function normalizeConfig(raw, fallbackStart) {
  if (!isObj(raw)) return defaultConfig(fallbackStart);
  let exercises;
  if (Array.isArray(raw.exercises)) {
    const seen = new Set();
    exercises = raw.exercises
      .map(normalizeExercise)
      .filter((e) => e && !seen.has(e.id) && seen.add(e.id))
      .slice(0, LIMITS.maxExercises);
  } else {
    exercises = DEFAULT_EXERCISES.map((d) => {
      const c = raw[d.id];
      return isObj(c) && inRange(c.base, LIMITS.base) && inRange(c.step, LIMITS.step)
        ? { ...d, base: Math.round(c.base), step: c.step }
        : { ...d };
    });
  }
  if (!exercises.length) exercises = clone(DEFAULT_EXERCISES);
  // 하루 세 종목까지: 사용 중인 종목이 넘치면 앞에서부터 세 개만 남기고 나머지는 ‘사용 안 함’(지우지 않음)
  let on = 0;
  exercises = exercises.map((e) => (e.active && ++on > LIMITS.maxActive ? { ...e, active: false } : e));
  return {
    v: SCHEMA_VERSION,
    startDate: isDateStr(raw.startDate) ? raw.startDate : fallbackStart,
    exercises,
    plan: normalizePlan(raw.plan),
    restDays: normalizeRestDays(raw.restDays),
    ...programFields(raw),
  };
}

/** 운동 프로그램 id, 내 기구. 없으면 필드도 두지 않음. 예전 달리기 계획(runPlan)·나이(age)는 읽지 않아 다음 저장 때 지워짐 */
function programFields(raw) {
  const equipment = normalizeEquipment(raw.equipment);
  return {
    ...(programById(raw.program) ? { program: raw.program } : {}),
    ...(equipment ? { equipment } : {}),
    // 몸무게 목표(kg, 0.1 단위·선택)
    ...(normalizeBodyKg(raw.bodyGoal) !== null ? { bodyGoal: normalizeBodyKg(raw.bodyGoal) } : {}),
    // 하루 루틴 시간표(평일·토·일). 없으면 기본 루틴(js/routine.js)
    ...(normalizeRoutine(raw.routine) ? { routine: normalizeRoutine(raw.routine) } : {}),
  };
}

/** 운동 소감(feel)·감사한 일(thanks). 둘 다 비면 null */
export function normalizeNote(raw) {
  if (!isObj(raw)) return null;
  const pick = (v) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, NOTE_MAX) : ''); // 한 줄로
  const note = {};
  const feel = pick(raw.feel);
  const thanks = pick(raw.thanks);
  if (feel) note.feel = feel;
  if (thanks) note.thanks = thanks;
  return feel || thanks ? note : null;
}

/** 스트레칭을 했는지: { pre: 운동 전, post: 운동 후 } (한 것만 true로 둠). 둘 다 안 했으면 null */
export function normalizeStretch(raw) {
  if (!isObj(raw)) return null;
  const s = {};
  if (raw.pre === true) s.pre = true;
  if (raw.post === true) s.post = true;
  return s.pre || s.post ? s : null;
}

/** 운동 구간 [{ s: 시작 시각(ms), e: 종료 시각(ms), sec: 중지한 시간을 뺀 운동 초 }] (하루에 여러 번 가능) — 잘못된 값은 버리고 시작 순으로 */
export function normalizeSessions(raw) {
  if (!Array.isArray(raw)) return [];
  const out = [];
  for (const v of raw) {
    if (!isObj(v) || !inRange(v.s, [1, 4e12]) || !inRange(v.e, [1, 4e12]) || v.e < v.s || !inRange(v.sec, [1, MAX_WORK_SEC])) continue;
    out.push({ s: Math.round(v.s), e: Math.round(v.e), sec: Math.round(v.sec) });
  }
  return out.sort((a, b) => a.s - b.s).slice(-MAX_SESSIONS);
}

/** 세트 기록 [{ ex, n, t, r }] — 잘못된 줄은 버리고 순서는 그대로(마친 순서) */
export function normalizeLog(raw) {
  if (!Array.isArray(raw)) return [];
  const out = [];
  for (const v of raw) {
    if (!isObj(v) || typeof v.ex !== 'string' || !ID_RE.test(v.ex) || RESERVED.has(v.ex)) continue;
    if (!inRange(v.n, LIMITS.count) || !inRange(v.t, [1, 4e12])) continue;
    const r = inRange(v.r, [0, MAX_SESSIONS]) ? Math.round(v.r) : 0;
    out.push({ ex: v.ex, n: Math.round(v.n), t: Math.round(v.t), r, ...(inRange(v.kg, LIMITS.kg) ? { kg: roundKg(v.kg) } : {}) });
  }
  return out.slice(-MAX_LOG);
}

function normalizeEntries(src) {
  const entries = {};
  for (const [id, v] of Object.entries(src)) {
    if (RESERVED.has(id) || !ID_RE.test(id) || !isObj(v)) continue;
    const e = { done: !!v.done };
    if (inRange(v.count, LIMITS.count)) e.count = Math.round(v.count);
    if (inRange(v.target, LIMITS.count)) e.target = Math.round(v.target);
    if (inRange(v.sets, LIMITS.sets)) e.sets = Math.round(v.sets);
    if (!e.done && inRange(v.setsDone, LIMITS.sets)) e.setsDone = Math.round(v.setsDone); // 세트별로 체크한 개수(아직 다 안 마친 날)
    entries[id] = e;
  }
  return entries;
}

/** 예전 저녁 기록(pm)을 하루 기록(entries)에 합침: 종목마다 마친 쪽, 둘 다 아니면 세트를 더 많이 체크한 쪽을 남깁니다 */
function mergePm(entries, pm) {
  for (const [id, p] of Object.entries(pm)) {
    const e = entries[id];
    if (!e || (!e.done && (p.done || (p.setsDone || 0) > (e.setsDone || 0)))) entries[id] = p;
  }
  return entries;
}

/** 하루 기록: v1은 운동 기록이 문서 최상위에 있습니다. 예전에 따로 저장하던 저녁 기록(pm)은 읽을 때 entries에 합칩니다. */
export function normalizeDay(raw) {
  if (!isObj(raw)) return { entries: {} };
  const workSec = inRange(raw.workSec, [1, MAX_WORK_SEC]) ? Math.round(raw.workSec) : 0;
  // 보통은 기본값이라 저장하지 않음
  const level = raw.level === 'easy' || raw.level === 'hard' ? raw.level : undefined;
  const src = isObj(raw.entries) ? raw.entries : raw;
  const entries = normalizeEntries(src);
  if (isObj(raw.pm)) mergePm(entries, normalizeEntries(raw.pm));
  const note = normalizeNote(raw.note);
  const stretch = normalizeStretch(raw.stretch);
  const recover = normalizeRecover(raw.recover);
  const sessions = normalizeSessions(raw.sessions);
  // 완료한 각 운동 회차의 체크 기록. 기존 day.entries는 하루 통계용 누적 기록으로 유지합니다.
  const rounds = Array.isArray(raw.rounds) ? raw.rounds.slice(0, MAX_SESSIONS).filter(isObj).map((v) => ({
    entries: normalizeEntries(isObj(v.entries) ? v.entries : {}),
  })) : [];
  const activeEntries = isObj(raw.activeEntries) && rounds.length ? normalizeEntries(raw.activeEntries) : null;
  const log = normalizeLog(raw.log);
  return { entries, ...(log.length ? { log } : {}), ...(rounds.length ? { rounds, activeEntries: activeEntries || {} } : {}), ...(raw.sessionClosed === true ? { sessionClosed: true } : {}), ...(workSec ? { workSec } : {}), ...(sessions.length ? { sessions } : {}), ...(level ? { level } : {}), ...(note ? { note } : {}), ...(stretch ? { stretch } : {}), ...(recover ? { recover } : {}), ...(normalizeBodyKg(raw.bodyKg) !== null ? { bodyKg: normalizeBodyKg(raw.bodyKg) } : {}), ...(normalizeRoutineChecks(raw.routine).length ? { routine: normalizeRoutineChecks(raw.routine) } : {}), ...(normalizeRoutineMini(raw.routineMini, raw.routine).length ? { routineMini: normalizeRoutineMini(raw.routineMini, raw.routine) } : {}), ...(normalizeWrap(raw.wrap) ? { wrap: raw.wrap } : {}), ...(normalizeRoutineSet(raw.routineSet) ? { routineSet: raw.routineSet } : {}), ...(raw.mini === true ? { mini: true } : {}), ...(typeof raw.full === 'boolean' ? { full: raw.full } : {}) };
}

export function serializeDay(date, day) {
  // workSec: 그날 총 운동시간(초), sessions: 운동 구간(시작·종료 시각), note: 운동 소감·감사한 일. 없으면 필드도 두지 않음
  const note = normalizeNote(day.note);
  const stretch = normalizeStretch(day.stretch);
  const recover = normalizeRecover(day.recover);
  const sessions = normalizeSessions(day.sessions);
  const rounds = Array.isArray(day.rounds) ? day.rounds.slice(0, MAX_SESSIONS).map((v) => ({ entries: normalizeEntries(v.entries || {}) })) : [];
  const log = normalizeLog(day.log);
  return { v: SCHEMA_VERSION, date, entries: clone(day.entries || {}), ...(log.length ? { log } : {}), ...(rounds.length ? { rounds, activeEntries: normalizeEntries(day.activeEntries || {}) } : {}), ...(day.sessionClosed === true ? { sessionClosed: true } : {}), ...(day.workSec ? { workSec: day.workSec } : {}), ...(sessions.length ? { sessions } : {}), ...(day.level && day.level !== 'normal' && LEVELS[day.level] ? { level: day.level } : {}), ...(note ? { note } : {}), ...(stretch ? { stretch } : {}), ...(recover ? { recover } : {}), ...(normalizeBodyKg(day.bodyKg) !== null ? { bodyKg: normalizeBodyKg(day.bodyKg) } : {}), ...(normalizeRoutineChecks(day.routine).length ? { routine: normalizeRoutineChecks(day.routine) } : {}), ...(normalizeRoutineMini(day.routineMini, day.routine).length ? { routineMini: normalizeRoutineMini(day.routineMini, day.routine) } : {}), ...(normalizeWrap(day.wrap) ? { wrap: day.wrap } : {}), ...(normalizeRoutineSet(day.routineSet) ? { routineSet: day.routineSet } : {}), ...(day.mini === true ? { mini: true } : {}), ...(typeof day.full === 'boolean' ? { full: day.full } : {}) };
}

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

/** 칸마다: 초안에서 고쳤으면(원본과 다르면) 초안 값, 아니면 최신 값. 지운 칸도 고친 것으로 봄 */
function mergeFields(base, mine, latest) {
  const out = {};
  for (const key of new Set([...Object.keys(latest), ...Object.keys(mine)])) {
    const from = same(mine[key], base[key]) ? latest : mine;
    if (from[key] !== undefined) out[key] = from[key];
  }
  return out;
}

/**
 * 설정 초안 저장: 초안을 연 뒤(base) 다른 탭에서 바뀐 최신 설정(latest)에 내가 고친 것(mine)만 얹음.
 * 종목은 하나씩 합치고, 순서를 바꾸거나 더하고 뺀 것도 고친 쪽을 따름
 */
export function mergeConfig(base, mine, latest) {
  const out = mergeFields(base, mine, latest);
  if (same(mine.exercises, base.exercises) || same(latest.exercises, base.exercises)) return out;
  const find = (config, id) => config.exercises.find((e) => e.id === id);
  const kept = mine.exercises
    .filter((e) => find(latest, e.id) || !find(base, e.id) || !same(e, find(base, e.id)))
    .map((e) => (find(base, e.id) && find(latest, e.id) ? mergeFields(find(base, e.id), e, find(latest, e.id)) : e));
  return { ...out, exercises: [...kept, ...latest.exercises.filter((e) => !find(base, e.id) && !find(mine, e.id))] };
}

export function serializeConfig(config) {
  return clone({ v: SCHEMA_VERSION, startDate: config.startDate, exercises: config.exercises, plan: config.plan, restDays: config.restDays || [], ...programFields(config) });
}

export function newExerciseId(existingIds) {
  let id;
  do id = 'ex' + Math.random().toString(36).slice(2, 8);
  while (existingIds.has(id));
  return id;
}

/** 저장 전 설정 검증. 문제가 있으면 한국어 메시지 배열 */
export function validateConfig(cfg) {
  const errors = [];
  if (!isDateStr(cfg.startDate)) errors.push('시작일을 입력해 주세요.');
  if (!cfg.exercises.length) errors.push('운동을 하나 이상 추가해 주세요.');
  if (Array.isArray(cfg.restDays) && new Set(cfg.restDays).size >= 7) errors.push('쉬는 요일은 6일까지만 고를 수 있어요.');
  if (!cfg.exercises.some((e) => e.active)) errors.push('사용하는 운동을 하나 이상 남겨 주세요.');
  if (cfg.exercises.filter((e) => e.active).length > LIMITS.maxActive) errors.push(`하루에 ${LIMITS.maxActive}종목까지 쓸 수 있어요. 다른 운동의 사용을 꺼 주세요.`);
  if (cfg.exercises.length > LIMITS.maxExercises) errors.push(`운동은 ${LIMITS.maxExercises}개까지 추가할 수 있어요.`);
  cfg.exercises.forEach((e, i) => {
    const label = e.name || `${i + 1}번째 운동`;
    if (!e.name.trim()) errors.push(`${i + 1}번째 운동 이름을 입력해 주세요.`);
    if (!inRange(e.base, LIMITS.base)) errors.push(`${label}: 시작 목표는 1 이상으로 입력해 주세요.`);
    if (e.kg !== undefined && !inRange(e.kg, LIMITS.kg)) errors.push(`${label}: 무게는 ${LIMITS.kg[0]}~${LIMITS.kg[1]}kg 사이로 입력해 주세요(비우면 맨몸).`);
    if (!inRange(e.sets, LIMITS.sets)) errors.push(`${label}: 세트는 ${LIMITS.sets[0]}~${LIMITS.sets[1]} 사이로 입력해 주세요.`);
    if (!inRange(e.step, LIMITS.step)) errors.push(`${label}: 주당 증가는 0 이상으로 입력해 주세요.`);
    if (e.max !== undefined && (!inRange(e.max, LIMITS.max) || (e.max > 0 && e.max < e.base))) errors.push(`${label}: 최대는 시작 목표 이상으로 입력해 주세요(비우면 제한 없음).`);
  });
  return errors;
}

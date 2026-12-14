// 운동 프로그램(한 주 근력 배치)과 이번 주 습관 계산 (순수 함수)
//
// 원칙: 기본 프로그램은 근력 주 2~3회로 같은 날을 이틀 연속 세게 하지 않고, 한 주에 하루 이상은 온전히 쉽니다.
// 내 루틴은 월~토 맨몸 근력(푸시업·풀업·스쿼트)을 하고 일요일은 회복(걷기·스트레칭)으로 둡니다.
// 달리기는 애플워치로 기록하므로 이 앱에서는 따로 계획하거나 기록하지 않습니다(하루 루틴의 운동 항목에서 손으로 체크).

import { addDays, diffDays, mondayOf, parse } from './dates.js';
import { isComplete } from './stats.js';

/** 요일 번호: 0 일 · 1 월 … 6 토 */
export const PROGRAMS = [
  {
    // 내 루틴: 평일 점심, 토요일 아침에 근력. 일요일은 회복(경사 걷기·스트레칭)
    id: 'mine',
    name: '내 루틴',
    desc: '월~토 근력, 일요일은 회복',
    strength: [1, 2, 3, 4, 5, 6],
    recover: [0],
    time: { 1: '11:30', 2: '11:30', 3: '11:30', 4: '11:30', 5: '11:30', 6: '08:00', 0: '08:00' },
  },
  {
    id: 'starter',
    name: '입문',
    desc: '처음 시작하거나 다시 시작할 때',
    strength: [1, 5],
  },
  {
    id: 'balance',
    name: '균형',
    desc: '하루씩 걸러 꾸준히',
    strength: [1, 3, 5],
  },
];

export const programById = (id) => PROGRAMS.find((p) => p.id === id) || null;

/** 프로그램을 설정에 적용: 근력하지 않는 요일은 쉬는 요일(연속이 끊기지 않음) */
export function applyProgram(config, id) {
  const p = programById(id);
  const rest = { ...config };
  delete rest.runPlan; // 예전 달리기 계획은 남기지 않음
  if (!p) {
    delete rest.program;
    return rest;
  }
  const restDays = [0, 1, 2, 3, 4, 5, 6].filter((d) => !p.strength.includes(d));
  return { ...rest, program: p.id, restDays };
}

/** 회복 날: 경사 걷기와 스트레칭 (분) */
export const RECOVER_WALK_MIN = 30;
export const RECOVER_STRETCH_MIN = 10;

/** 회복 날 기록 { walk, stretch } (한 것만 true). 하나도 안 했으면 null */
export function normalizeRecover(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const r = {};
  if (raw.walk === true) r.walk = true;
  if (raw.stretch === true) r.stretch = true;
  return r.walk || r.stretch ? r : null;
}

/** 회복을 다 했는지: 걷기와 스트레칭 둘 다 */
export const recoveredOn = (day) => !!(day?.recover?.walk && day.recover.stretch);

/** 그날 계획: { strength, recover, time }. time은 그 프로그램이 정해 둔 요일만 */
export function planOn(config, date) {
  const dow = parse(date).getDay();
  const started = date >= config.startDate; // 시작일 전에는 계획이 없음(지난 주를 놓친 것으로 세지 않게)
  const plan = { strength: started && !(config.restDays || []).includes(dow) };
  const p = programById(config.program);
  if (!p) return plan;
  // 회복 날은 그날 근력 계획이 없을 때만(요일을 직접 고친 경우 근력이 먼저)
  if (p.recover?.includes(dow) && !plan.strength && started) plan.recover = true;
  if (p.time?.[dow]) plan.time = p.time[dow];
  return plan;
}

/**
 * 이번 주(월~일) 습관: 날마다 계획과 한 것, 오늘까지의 계획 달성률
 * exs: 사용 중인 운동 목록. wholeWeek면 today(일요일)까지 모두 지난날로 셈(지난주 평가용)
 */
export function weekHabit(days, today, config, exs, { wholeWeek = false } = {}) {
  const mon = mondayOf(today);
  const list = [];
  let planned = 0;
  let done = 0;
  let strengthSoFar = 0; // 오늘까지(지난주 같은 때와 견주기용)
  let strengthDone = 0;
  let strengthPlanned = 0;
  for (let i = 0; i < 7; i++) {
    const date = addDays(mon, i);
    const plan = planOn(config, date);
    const s = isComplete(days[date], exs, date);
    const rec = recoveredOn(days[date]);
    if (s && date <= today) strengthSoFar++;
    if (plan.strength) strengthPlanned++;
    if (s && plan.strength) strengthDone++;
    if (date <= today) {
      // 오늘은 이미 한 것만 셈(아직 남은 하루라서)
      const countToday = date < today || wholeWeek;
      if (plan.strength && (countToday || s)) { planned++; if (s) done++; }
      if (plan.recover && (countToday || rec)) { planned++; if (rec) done++; }
    }
    list.push({ date, plan, strength: s, recover: rec, future: date > today });
  }
  return {
    days: list,
    planned,
    done,
    rate: planned ? Math.round((done / planned) * 100) : null,
    strengthDone,
    strengthPlanned,
    strengthSoFar,
  };
}

/**
 * 월~수요일 홈 맨 위 ‘지난주 돌아보기’에 쓸 지난주 일요일. 없으면 null.
 * 지난주가 통째로 시작일 이후일 때만 돌아봄: 시작일이 지난주 중간이면 계획이 며칠뿐이라
 * ‘근력 0/0회 · 계획의 100% 잘 지켰어요’처럼 앞뒤가 안 맞는 줄이 나옴
 */
export function reviewWeekOf(config, today) {
  if (!config.program) return null;
  const mon = mondayOf(today);
  if (diffDays(today, mon) > 2) return null;
  return addDays(mon, -7) >= config.startDate ? addDays(mon, -1) : null;
}

/** 계획을 80% 이상 지킨 주가 이어진 수(지난주부터 거슬러). 이번 주가 이미 80%를 넘었으면 포함 */
export function habitWeekStreak(days, today, config, exs) {
  const ok = (h) => h.planned > 0 && h.done / h.planned >= 0.8;
  let n = ok(weekHabit(days, today, config, exs)) ? 1 : 0;
  for (let w = addDays(mondayOf(today), -1); w >= config.startDate; w = addDays(w, -7)) {
    if (!ok(weekHabit(days, w, config, exs, { wholeWeek: true }))) break;
    n++;
  }
  return n;
}

/** 지난주 같은 요일까지와 견준 근력 횟수 차이: { strength, beforeStrength } */
export function vsLastWeek(days, today, config, exs) {
  const now = weekHabit(days, today, config, exs);
  const before = weekHabit(days, addDays(today, -7), config, exs);
  return { strength: now.strengthSoFar - before.strengthSoFar, beforeStrength: before.strengthSoFar };
}

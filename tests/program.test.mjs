import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applyProgram, habitWeekStreak, reviewWeekOf, vsLastWeek, normalizeRecover, normalizeRunPlan, planOn, PROGRAMS, recoveredOn, weekHabit, weeklyRunMin } from '../js/program.js';
import { normalizeConfig, serializeConfig } from '../js/model.js';

const exs = [{ id: 'push' }];
const done = (run) => ({ entries: { push: { done: true } }, ...(run ? { run: { done: true, sec: run * 60 } } : {}) });

test('기본 프로그램 세 개는 근력 주 2~3회, 달리기 주 3~4회, 하루 이상 쉬고 같은 날 근력·달리기가 겹치지 않음', () => {
  assert.equal(PROGRAMS.length, 4);
  assert.equal(PROGRAMS[0].id, 'mine', '내 루틴이 맨 앞');
  for (const p of PROGRAMS.slice(1)) {
    const runDays = Object.keys(p.run).map(Number);
    assert.ok(p.strength.length >= 2 && p.strength.length <= 3, p.id);
    assert.ok(runDays.length >= 3 && runDays.length <= 4, p.id);
    assert.ok(runDays.every((d) => !p.strength.includes(d)), `${p.id}: 같은 날 겹치지 않음`);
    assert.ok(p.strength.length + runDays.length <= 6, `${p.id}: 하루 이상 쉼`);
    // 근력은 이틀 연속 하지 않음(근육 회복)
    assert.ok(p.strength.every((d) => !p.strength.includes((d + 1) % 7)), `${p.id}: 근력 연속 없음`);
  }
  assert.deepEqual(PROGRAMS.map((p) => weeklyRunMin(p.run)), [180, 90, 90, 120]);
});

test('프로그램 적용: 근력하지 않는 요일은 쉬는 요일, 달리기 계획 저장, 해제하면 둘 다 없앰', () => {
  const base = { startDate: '2026-11-01', restDays: [0], exercises: [], plan: {} };
  const c = applyProgram(base, 'balance');
  assert.equal(c.program, 'balance');
  assert.deepEqual(c.restDays, [0, 2, 4, 6]);
  assert.deepEqual(c.runPlan, { 2: 30, 4: 30, 6: 30 });
  const back = applyProgram(c, null);
  assert.equal('program' in back, false);
  assert.equal('runPlan' in back, false);
  const saved = normalizeConfig(serializeConfig(normalizeConfig(c, '2026-11-01')), '2026-11-01');
  assert.equal(saved.program, 'balance');
  assert.deepEqual(saved.runPlan, { 2: 30, 4: 30, 6: 30 });
  assert.equal('program' in normalizeConfig({ program: 'nope' }, '2026-11-01'), false);
  assert.deepEqual(normalizeRunPlan({ 2: 45, 9: 30, 3: -1, x: 5 }), { 2: 30 });
});

test('그날 계획과 이번 주 습관: 오늘은 한 것만 세고, 지난날은 계획대로 셈', () => {
  const config = { startDate: '2026-11-01', restDays: [0, 2, 4, 6], runPlan: { 2: 45, 4: 45, 6: 60 } };
  assert.deepEqual(planOn(config, '2026-11-23'), { strength: true, runMin: 0 }); // 월
  assert.deepEqual(planOn(config, '2026-11-24'), { strength: false, runMin: 30 }); // 화
  const days = { '2026-11-23': done(), '2026-11-24': { entries: {}, run: { done: true, sec: 2700 } } };
  // 오늘 = 11/25(수): 월 근력 함, 화 달리기 함, 수 근력(아직 안 해서 세지 않음)
  const h = weekHabit(days, '2026-11-25', config, exs);
  assert.equal(h.planned, 2);
  assert.equal(h.done, 2);
  assert.equal(h.rate, 100);
  assert.equal(h.runMin, 45);
  assert.equal(h.runPlanMin, 90);
  assert.equal(h.strengthPlanned, 3);
  assert.equal(h.strengthDone, 1);
});

test('습관 연속: 계획을 80% 이상 지킨 주가 이어진 수', () => {
  const config = { startDate: '2026-11-02', restDays: [0, 2, 3, 4, 5, 6], runPlan: {} }; // 월요일만 근력
  const days = { '2026-11-09': done(), '2026-11-16': done(), '2026-11-23': done() };
  assert.equal(habitWeekStreak(days, '2026-11-26', config, exs), 3);
  assert.equal(habitWeekStreak({ '2026-11-16': done() }, '2026-11-26', config, exs), 1, '이번 주를 아직 못 지켰으면 지난주부터 셈');
  assert.equal(habitWeekStreak({ '2026-11-09': done() }, '2026-11-26', config, exs), 0, '지난주를 놓치면 끊김');
});

test('지난주 같은 요일까지와 비교: 달리기 분과 근력 횟수 차이', () => {
  const config = { startDate: '2026-11-01', restDays: [], runPlan: {} };
  const days = {
    '2026-11-16': { entries: {}, run: { done: true, sec: 1800 } }, // 지난주 월 30분
    '2026-11-21': { entries: {}, run: { done: true, sec: 3600 } }, // 지난주 토(목요일 이후라 세지 않음)
    '2026-11-23': { entries: { push: { done: true } }, run: { done: true, sec: 2700 } }, // 이번 주 월 45분 + 근력
  };
  const vs = vsLastWeek(days, '2026-11-26', config, exs);
  assert.equal(vs.runMin, 15);
  assert.equal(vs.strength, 1);
  assert.equal(vs.beforeRunMin, 30);
});

test('기존 달리기 계획은 요일 유지, 시간 30분 고정; 실제 기록은 변경하지 않음', () => {
  const cfg = normalizeConfig({ startDate: '2026-11-01', program: 'endurance', runPlan: { 1: 20, 3: 45, 5: 60, 0: 75 } }, '2026-11-01');
  assert.deepEqual(cfg.runPlan, { 0: 30, 1: 30, 3: 30, 5: 30 });
  assert.equal(weeklyRunMin(cfg.runPlan), 120);
  assert.equal(planOn(cfg, '2026-11-29').runMin, 30);
  assert.equal(planOn(cfg, '2026-12-06').runMin, 30);
  const days = { '2026-11-29': { entries: {}, run: { done: true, sec: 4500 } } };
  assert.equal(weekHabit(days, '2026-11-29', cfg, exs).runMin, 75);
});

test('내 루틴: 월~토 근력·Zone 2 30분, 일요일 회복. 평일 11:30 회사, 토요일 08:00 아파트 짐', () => {
  const c = applyProgram({ startDate: '2026-11-01', restDays: [0], exercises: [], plan: {} }, 'mine');
  assert.deepEqual(c.restDays, [0]);
  assert.equal(weeklyRunMin(c.runPlan), 180);
  assert.deepEqual(planOn(c, '2026-12-14'), { strength: true, runMin: 30, place: 'work', time: '11:30' }); // 월
  assert.deepEqual(planOn(c, '2026-12-19'), { strength: true, runMin: 30, place: 'gym', time: '08:00' }); // 토
  const sun = planOn(c, '2026-12-13');
  assert.equal(sun.recover, true);
  assert.equal(sun.strength, false);
  assert.equal(sun.runMin, 0);
  assert.equal(planOn(c, '2026-10-25').recover, undefined, '시작일 전에는 회복 계획도 없음');
  assert.equal(planOn(c, '2026-10-26').runMin, 0, '시작일 전에는 달리기 계획도 없음');
  // 일요일에 근력 요일을 직접 켜면 회복보다 근력이 먼저
  assert.equal(planOn({ ...c, restDays: [] }, '2026-12-13').recover, undefined);
});

test('회복 기록: 걷기·스트레칭 둘 다 해야 회복 완료, 이번 주 습관에 하나로 셈', () => {
  assert.equal(normalizeRecover({ walk: true, stretch: 'x', other: 1 }).walk, true);
  assert.deepEqual(normalizeRecover({ walk: true, stretch: 'x' }), { walk: true });
  assert.equal(normalizeRecover({}), null);
  assert.equal(normalizeRecover([true]), null);
  assert.equal(recoveredOn({ recover: { walk: true } }), false);
  assert.equal(recoveredOn({ recover: { walk: true, stretch: true } }), true);
  const c = applyProgram({ startDate: '2026-11-01', restDays: [0], exercises: [], plan: {} }, 'mine');
  // 12/14(월)~12/20(일) 주, 일요일에 평가(wholeWeek)
  const days = { '2026-12-20': { entries: {}, recover: { walk: true, stretch: true } } };
  const h = weekHabit(days, '2026-12-20', c, exs, { wholeWeek: true });
  assert.equal(h.planned, 13); // 근력 6 + 달리기 6 + 회복 1
  assert.equal(h.done, 1);
  assert.equal(h.days[6].recover, true);
  // 일요일 당일엔 한 것만 셈: 아직 안 했으면 회복은 계획에 넣지 않음
  const today = weekHabit({}, '2026-12-20', c, exs);
  assert.equal(today.planned, 12);
});

test('지난주 돌아보기: 지난주가 통째로 시작일 뒤일 때 월~수요일에만', () => {
  const c = (startDate, program = 'mine') => ({ startDate, program });
  assert.equal(reviewWeekOf(c('2026-12-13'), '2026-12-14'), null, '일요일에 시작했으면 지난주는 하루뿐이라 돌아보지 않음');
  assert.equal(reviewWeekOf(c('2026-12-07'), '2026-12-14'), '2026-12-13', '지난주 월요일부터 했으면 돌아봄');
  assert.equal(reviewWeekOf(c('2026-12-01'), '2026-12-16'), '2026-12-13', '수요일까지');
  assert.equal(reviewWeekOf(c('2026-12-01'), '2026-12-17'), null, '목요일부터는 숨김');
  assert.equal(reviewWeekOf(c('2026-12-01', null), '2026-12-14'), null, '프로그램을 안 쓰면 없음');
});

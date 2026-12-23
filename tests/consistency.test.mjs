// 꾸준함 장치: 바쁜 날 계획, 이정표, 캘린더 일정
import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeConfig, normalizeDay, serializeDay } from '../js/model.js';
import { applyProgram, planOn } from '../js/program.js';
import { milestones } from '../js/milestones.js';
import { buildIcs, slotLabel, weekSlots } from '../js/ics.js';
import { DEFAULT_ROUTINE, normalizeRoutine, workoutTime } from '../js/routine.js';

const cfg = normalizeConfig({ startDate: '2026-11-02', program: 'balance', restDays: [0, 2, 4, 6], runPlan: { 2: 45 } }, '2026-11-02');

test('바쁜 날: 근력 하는 날 그대로, 저장 형식에 남음', () => {
  assert.equal(planOn(cfg, '2026-11-25').strength, true, '수요일 근력');
  assert.equal(planOn(cfg, '2026-11-26').strength, false, '목요일은 쉼');
  assert.equal('runMin' in planOn(cfg, '2026-11-26'), false, '달리기 계획은 없음');
  assert.equal(normalizeDay({ entries: {}, mini: true }).mini, true);
  assert.equal(serializeDay('2026-11-26', { entries: {}, mini: true }).mini, true);
  assert.equal('mini' in normalizeDay({ entries: {}, mini: 'yes' }), false);
});

test('이정표: 운동한 날 수로 이룬 것과 다음 하나, 예전 달리기 기록은 세지 않음', () => {
  const exs = cfg.exercises.filter((e) => e.active);
  const done = Object.fromEntries(exs.map((e) => [e.id, { done: true, count: 10, sets: 3 }]));
  const days = {};
  for (let i = 1; i <= 9; i++) days[`2026-11-${String(i).padStart(2, '0')}`] = { entries: done };
  days['2026-11-10'] = { entries: {}, run: { done: true, sec: 3000 } };
  const ms = milestones(days, exs, '2026-11-26');
  assert.equal(ms.nDays, 9);
  assert.deepEqual(ms.earned.map((m) => m.label), ['첫 운동']);
  assert.deepEqual([ms.next.label, ms.next.left], ['운동 10일', '1일']);
  assert.equal(milestones({}, exs, '2026-11-26').next.label, '첫 운동');
});

test('캘린더 일정: 요일마다 매주 반복, 오늘 이후 첫 그 요일에 시작, 10분 전 알림', () => {
  assert.deepEqual(weekSlots(cfg, '2026-11-26').map((s) => s.dow), [1, 3, 5]);
  const ics = buildIcs(cfg, { time: '06:30', today: '2026-11-26' });
  assert.match(ics, /^BEGIN:VCALENDAR\r\n/);
  assert.equal((ics.match(/BEGIN:VEVENT/g) || []).length, 3);
  assert.doesNotMatch(ics, /달리기/);
  assert.match(ics, /DTSTART:20261130T113000\r\nDURATION:PT30M\r\nRRULE:FREQ=WEEKLY;BYDAY=MO\r\nSUMMARY:근력 운동/);
  assert.match(ics, /TRIGGER:-PT10M/);
  assert.match(ics, /UID:repday-mo@frpsy\.github\.io/, '앱 이름이 바뀌어도 UID는 그대로(바꾸면 캘린더에 일정이 겹침)');
  assert.match(ics, /PRODID:-\/\/dayflow\//);
  assert.equal(buildIcs(normalizeConfig({ startDate: '2026-11-02' }, '2026-11-02'), { today: '2026-11-26' }), '', '프로그램이 없으면 빈 값');
});

test('캘린더 파일: 내 루틴은 요일마다 정한 시각으로, 일요일은 회복 일정', () => {
  const mine = normalizeConfig(applyProgram({ startDate: '2026-11-02', restDays: [0] }, 'mine'), '2026-11-02');
  const ics = buildIcs(mine, { time: '07:00', today: '2026-12-13' });
  assert.match(ics, /DTSTART:20261214T113000\r\nDURATION:PT\d+M\r\nRRULE:FREQ=WEEKLY;BYDAY=MO/);
  assert.match(ics, /DTSTART:20261219T080000\r\n[^]*?BYDAY=SA/);
  assert.match(ics, /DTSTART:20261213T080000\r\nDURATION:PT40M\r\nRRULE:FREQ=WEEKLY;BYDAY=SU\r\nSUMMARY:회복/);
  assert.doesNotMatch(ics, /T070000/, '정해 둔 시각이 있으면 입력 시각을 쓰지 않음');
});

/** 기본 시간표에서 운동 시각만 바꾼 시간표. 값이 null이면 그 시간표의 운동 종류 항목을 모두 뺌 */
const movedRoutine = (times) => normalizeRoutine({
  ...Object.fromEntries(Object.entries(DEFAULT_ROUTINE).map(([set, list]) => [set, times[set] === null
    ? list.filter((v) => v.kind !== 'move')
    : list.map((v) => (v.id === 'workout' && times[set] ? { ...v, t: times[set] } : v))])),
  added: ['bodyweight'],
});

test('운동 시각: 시간표의 ‘운동’ 항목이 먼저, 지웠으면 그날 첫 운동, 운동이 없으면 빈 값', () => {
  const routine = movedRoutine({ weekday: '18:40', sat: '07:10', sun: null });
  assert.equal(workoutTime({ routine }, '2026-12-14'), '18:40');
  assert.equal(workoutTime({ routine }, '2026-12-19'), '07:10');
  assert.equal(workoutTime({ routine }, '2026-12-20'), '');
  assert.equal(workoutTime({ routine }, '2026-12-14', { routineSet: 'sat' }), '07:10', '그날만 고른 시간표를 따름');
  assert.equal(workoutTime({}, '2026-12-14'), '11:30', '시간표를 고친 적이 없으면 기본 루틴');
  const own = normalizeRoutine({ weekday: [{ id: 'swim', t: '06:40', kind: 'move', title: '수영' }, { id: 'gym', t: '19:00', kind: 'move', title: '헬스' }], added: ['bodyweight'] });
  assert.equal(workoutTime({ routine: own }, '2026-12-14'), '06:40');
});

test('캘린더 파일: 하루 시간표에서 운동 시각을 바꾸면 그 시각을 따름', () => {
  const base = applyProgram({ startDate: '2026-11-02', restDays: [0] }, 'mine');
  const moved = normalizeConfig({ ...base, routine: movedRoutine({ weekday: '18:40', sat: '07:10', sun: '09:20' }) }, '2026-11-02');
  const ics = buildIcs(moved, { today: '2026-12-13' });
  assert.match(ics, /DTSTART:20261214T184000\r\n[^]*?BYDAY=MO/);
  assert.match(ics, /DTSTART:20261219T071000\r\n[^]*?BYDAY=SA/);
  assert.match(ics, /DTSTART:20261213T092000\r\n[^]*?BYDAY=SU/);
  assert.doesNotMatch(ics, /T113000|T080000/, '프로그램에 박아 둔 예전 시각은 쓰지 않음');
  assert.equal(slotLabel(weekSlots(moved, '2026-12-13')), '평일\u00a018:40 · 토\u00a007:10 · 일\u00a009:20');
  const other = normalizeConfig({ ...applyProgram({ startDate: '2026-11-02' }, 'balance'), routine: moved.routine }, '2026-11-02');
  assert.equal(slotLabel(weekSlots(other, '2026-12-13')), '평일\u00a018:40', '다른 프로그램도 시간표를 따르고 운동하는 요일만 보임');
});

test('캘린더 파일: 시간표에 운동이 없는 요일만 입력한 시각으로', () => {
  const base = applyProgram({ startDate: '2026-11-02', restDays: [0] }, 'mine');
  const c = normalizeConfig({ ...base, routine: movedRoutine({ sat: null }) }, '2026-11-02');
  const ics = buildIcs(c, { time: '06:15', today: '2026-12-13' });
  assert.match(ics, /DTSTART:20261219T061500\r\n[^]*?BYDAY=SA/);
  assert.equal((ics.match(/T061500/g) || []).length, 1);
  assert.equal(slotLabel(weekSlots(c, '2026-12-13')), '평일\u00a011:30 · 일\u00a008:00');
});

test('캘린더 파일: 다시 받은 파일이 앞서 받은 것보다 새 판임을 알림(SEQUENCE)', () => {
  assert.match(buildIcs(cfg, { today: '2026-11-26', seq: 29863000 }), /UID:repday-mo@frpsy\.github\.io\r\nSEQUENCE:29863000\r\n/);
});

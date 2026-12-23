// 하루 탭 흐름: 잇달아 체크하기, 날 바뀜, 같은 시각의 일, 어제 저녁 적기, 그날만 다른 시간표, 새 항목 시작일
import test from 'node:test';
import assert from 'node:assert/strict';
import { addDays, parse, todayStr } from '../js/dates.js';
import { normalizeDay, serializeDay } from '../js/model.js';
import {
  DEFAULT_ROUTINE, lateItems, missedYesterday, normalizeRoutine, ROUTINE_SETS, routineFor, routineSteady, routineStreak, setFor, WRAP_CHOICES,
} from '../js/routine.js';
import { adapter, createStore, setup, tick, today } from './helpers/ui-env.mjs';
import { mountHistory } from '../js/ui/history.js';
import { mountRoutine } from '../js/ui/routine.js';
import { EV } from '../js/events.js';
import { workoutOn } from '../js/stats.js';

const T = todayStr();
const Y = addDays(T, -1);
const ids = (date, config = {}) => routineFor(config, date).map((v) => v.id);

function mount(opts = {}, hm = '11:40', extra = {}) {
  document.body.innerHTML = '<div id="routine"></div>';
  const store = createStore(adapter(opts));
  const root = document.getElementById('routine');
  const [h, m] = hm.split(':').map(Number);
  const now = () => { const d = new Date(); d.setHours(h, m, 0, 0); return d; };
  const render = mountRoutine(root, store, { now, ...extra });
  store.subscribe(render);
  return { store, root };
}
/** 오늘이 무슨 요일이든 같은 시각에 두 일이 있는 시간표 */
const twin = normalizeRoutine(Object.fromEntries([...ROUTINE_SETS.map(({ id }) => [id, [
  { id: 'eat', t: '09:00', kind: 'food', title: '아침' },
  { id: 'deep', t: '09:00', kind: 'focus', title: '집중 업무' },
  { id: 'gym', t: '11:30', kind: 'move', title: '운동' },
]]), ['added', ['bodyweight']]]));

test('같은 시각의 두 일은 카드에 앞의 것부터 차례로 나온다', async () => {
  const { root } = mount({ config: { routine: twin } }, '09:10');
  await tick();
  assert.equal(root.querySelector('.rt-summary .rt-title').textContent, '아침');
  assert.match(root.querySelector('.rt-after').textContent, /이어서 집중 업무/);
  root.querySelector('.rt-summary [data-check]').click();
  await tick();
  assert.equal(root.querySelector('.rt-summary .rt-title').textContent, '집중 업무');
  assert.match(root.querySelector('.rt-after').textContent, /다음 11:30 운동/);
});

test('카드의 완료를 두 번 눌러도 같은 자리에 나타난 되돌리기가 눌리지 않는다', async () => {
  const { root, store } = mount({ config: { routine: twin } }, '09:10', { undoGuard: 400 });
  await tick();
  root.querySelector('.rt-summary [data-check="eat"]').click();
  root.querySelector('.rt-undo').click();
  assert.deepEqual(store.state.days[T].routine, ['eat']);
  await new Promise((r) => setTimeout(r, 420));
  root.querySelector('.rt-undo').click();
  assert.equal(store.state.days[T].routine, undefined);
});

test('지난날을 보던 채 날이 바뀌면 새 오늘로 돌아와 체크가 지난날에 섞이지 않는다', async () => {
  const { root, store } = mount({ days: { [Y]: { routine: ['wake'] } } });
  root.querySelector('[data-week="-1"]').click();
  store.state.today = addDays(T, 1);
  store.state.daysRev++;
  store.actions.goToday();
  assert.equal(root.querySelector('#rtWeek [aria-pressed="true"]').dataset.rtDate, addDays(T, 1));
  assert.equal(root.querySelector('#rtToday').hidden, true);
});

test('방금 체크한 줄은 바로 접지 않고, 날짜를 옮기면 접는다', async () => {
  const { root } = mount({ days: { [T]: { routine: ['wake'] } } });
  await tick();
  const li = (id) => root.querySelector(`.rt-row[data-check="${id}"]`).closest('li');
  assert.ok(!li('wake').classList.contains('fresh'));
  root.querySelector('.rt-row[data-check="lunch"]').click();
  assert.ok(li('lunch').classList.contains('fresh'));
  root.querySelector('#rtWeek [data-rt-date]').click();
  root.querySelector('#rtToday').click();
  assert.ok(!li('lunch').classList.contains('fresh'));
});

test('오늘 종목을 모두 마쳤으면 저녁 맨몸운동 카드는 완료를 앞세운다', async () => {
  const done = { push: { done: true }, pull: { done: true }, squat: { done: true } };
  const { root } = mount({ days: { [T]: { entries: done, routine: ids(T).filter((v) => v !== 'bodyweight') } } }, '20:40');
  await tick();
  assert.equal(root.querySelector('.rt-summary .rt-title').textContent, '맨몸운동');
  assert.equal(root.querySelector('#rtNow [data-goto]'), null);
  assert.equal(root.querySelector('.rt-move'), null);
  assert.equal(root.querySelector('#rtNow [data-mini]').textContent, '2분으로 완료');
});

test('어제 기록 없음은 그 일의 30분 전부터만 보인다', async () => {
  const days = { [Y]: { routine: ['lunch'] } };
  const { root } = mount({ days }, '06:25');
  await tick();
  assert.ok(root.querySelector('.rt-row[data-check="wake"] .miss'));
  assert.equal(root.querySelector('.rt-row[data-check="sleep"] .miss'), null);
});

test('어제 저녁에 남은 일: 오전에만, 어제 루틴을 쓴 날에만', () => {
  const all = ids(Y);
  const days = (routine) => ({ [Y]: { routine } });
  const left = lateItems({}, days(all.filter((v) => v !== 'screen' && v !== 'sleep')), T, 6 * 60);
  assert.deepEqual(left.map((v) => v.id), ['screen', 'sleep']);
  assert.deepEqual(lateItems({}, days(all.filter((v) => v !== 'sleep')), T, 12 * 60), [], '정오부터는 묻지 않음');
  assert.deepEqual(lateItems({}, days([]), T, 6 * 60), [], '어제 체크가 없으면 묻지 않음');
  assert.deepEqual(lateItems({}, days(all), T, 6 * 60), []);
});

test('어제 저녁 줄: 두 개까지는 했어요로 한 번에, 고르기는 어제로 옮긴다', async () => {
  const routine = ids(Y).filter((v) => v !== 'screen' && v !== 'sleep');
  const first = mount({ days: { [Y]: { routine } } }, '06:25');
  const { store } = first;
  let { root } = first;
  await tick();
  const line = root.querySelector('#rtLate');
  assert.equal(line.hidden, false);
  assert.match(line.textContent, /어제 화면 끄기 · 취침/);
  line.querySelector('[data-late="done"]').click();
  await tick();
  assert.deepEqual([...store.state.days[Y].routine].sort(), [...ids(Y)].sort());
  assert.equal(store.state.days[T]?.routine, undefined, '오늘 기록은 그대로');
  assert.equal(line.hidden, true);
  ({ root } = mount({ days: { [Y]: { routine: ['wake'] } } }, '06:25'));
  await tick();
  assert.match(root.querySelector('#rtLate').textContent, /어제 저녁 \d개/);
  assert.equal(root.querySelector('[data-late="done"]'), null, '세 개부터는 하나씩 고름');
  root.querySelector('[data-late="open"]').click();
  assert.equal(root.querySelector('#rtWeek [aria-pressed="true"]')?.dataset.rtDate, Y);
});

test('새로 더한 항목은 더한 날부터 세고 지난날 완료 비율을 깎지 않는다', () => {
  const { root, store } = mount({ days: { [Y]: { routine: ids(Y) } } });
  root.querySelector('#rtEdit').click();
  root.querySelector('#rtAdd').click();
  const input = root.querySelector('.rt-ed details[open] [data-f="title"]');
  input.value = '독서';
  input.dispatchEvent(new Event('input', { bubbles: true }));
  const every = root.querySelector('.rt-ed details[open] [data-every]');
  every.checked = true;
  every.dispatchEvent(new Event('change', { bubbles: true }));
  root.querySelector('#rtSave').click();
  const { config, days } = store.state;
  const added = ROUTINE_SETS.map(({ id }) => config.routine[id].find((v) => v.title === '독서'));
  assert.ok(added.every((v) => v && v.id === added[0].id && v.since === T), '세 시간표에 같은 id');
  assert.ok(!('every' in added[0]));
  assert.ok(ids(T, config).includes(added[0].id));
  assert.ok(!ids(Y, config).includes(added[0].id));
  assert.equal(missedYesterday(config, days, added[0].id, T), false);
  assert.equal(root.querySelector(`[data-rt-date="${Y}"]`)?.closest('li').classList.contains('full') ?? true, true);
});

test('모두에 넣을 때 가득 찬 시간표가 있으면 저장하지 않고 알려 준다', () => {
  const cur = setFor(T);
  const other = ROUTINE_SETS.find((s) => s.id !== cur);
  const full = Array.from({ length: 30 }, (_, i) => ({ id: `f${i}`, t: '10:00', kind: 'mind', title: `일 ${i}` }));
  const { root, store } = mount({ config: { routine: { ...DEFAULT_ROUTINE, [other.id]: full, added: ['bodyweight'] } } });
  root.querySelector('#rtEdit').click();
  root.querySelector('#rtAdd').click();
  const input = root.querySelector('.rt-ed details[open] [data-f="title"]');
  input.value = '독서';
  input.dispatchEvent(new Event('input', { bubbles: true }));
  const every = root.querySelector('[data-every]');
  every.checked = true;
  every.dispatchEvent(new Event('change', { bubbles: true }));
  root.querySelector('#rtSave').click();
  assert.equal(root.querySelector('#rtEditor').hidden, false);
  assert.match(root.querySelector('#rtErr').textContent, new RegExp(`${other.label} 시간표가 가득`));
  assert.ok(!store.state.config.routine[cur].some((v) => v.title === '독서'));
});

test('편집한 내용이 있으면 취소는 한 번 더 확인하고, 없으면 바로 닫는다', () => {
  const { root } = mount();
  const cancel = root.querySelector('#rtCancel');
  root.querySelector('#rtEdit').click();
  cancel.click();
  assert.equal(root.querySelector('#rtEditor').hidden, true);
  root.querySelector('#rtEdit').click();
  root.querySelector('[data-del="0"]').click();
  cancel.click();
  assert.equal(root.querySelector('#rtEditor').hidden, false);
  assert.equal(cancel.textContent, '변경 버리기');
  cancel.click();
  assert.equal(root.querySelector('#rtEditor').hidden, true);
  root.querySelector('#rtEdit').click();
  assert.equal(cancel.textContent, '취소');
});

test('그날만 다른 시간표: 그날 기록에만 남고 비율·연속도 그 시간표로 센다', async () => {
  const base = setFor(T);
  const other = base === 'sun' ? 'sat' : 'sun';
  const { root, store } = mount();
  await tick();
  const pick = root.querySelector('#rtSet');
  assert.equal(pick.value, base);
  pick.value = other;
  pick.dispatchEvent(new Event('change', { bubbles: true }));
  await tick();
  assert.equal(store.state.days[T].routineSet, other);
  assert.equal(root.querySelectorAll('.rt-item').length, DEFAULT_ROUTINE[other].length);
  assert.equal(store.state.config.routine, undefined, '반복 시간표는 그대로');
  assert.deepEqual(serializeDay(T, store.state.days[T]).routineSet, other);
  pick.value = base;
  pick.dispatchEvent(new Event('change', { bubbles: true }));
  assert.equal(store.state.days[T].routineSet, undefined, '원래 시간표로 돌리면 남기지 않음');
  assert.equal(normalizeDay({ routineSet: 'holiday' }).routineSet, undefined);
});

test('쉬는 평일을 일요일 시간표로 바꾸면 그날 없는 일의 연속이 끊기지 않는다', () => {
  // 2026-12-24(목)·25(금)·28(월): 평일에만 있는 출근길 햇빛
  const days = { '2026-12-24': { routine: ['daylight'] }, '2026-12-25': { routine: ['wake'] }, '2026-12-28': { routine: ['daylight'] } };
  assert.equal(routineStreak({}, days, 'daylight', '2026-12-28'), 1);
  days['2026-12-25'].routineSet = 'sun';
  assert.equal(routineStreak({}, days, 'daylight', '2026-12-28'), 2);
});

test('그날만 쓴 시간표의 운동도 기록 탭 운동일로 센다', () => {
  const walk = [{ id: 'walk', t: '10:00', kind: 'move', title: '산책' }];
  const config = { routine: { ...DEFAULT_ROUTINE, sun: walk } };
  const day = { routine: ['walk'] };
  assert.equal(workoutOn({ config, days: { '2026-12-25': day } }, '2026-12-25'), false);
  assert.equal(workoutOn({ config, days: { '2026-12-25': { ...day, routineSet: 'sun' } } }, '2026-12-25'), true);
});

test('기록 탭: 체크한 항목이 시간표에서 모두 빠졌으면 0/12 대신 개수를 적는다', () => {
  const { root } = setup({ id: 'history', fn: (r, s) => mountHistory(r, s) }, { days: { [T]: { routine: ['gone1', 'gone2'] } } });
  assert.match(root.querySelector('#dayStatus').textContent, /루틴 2개/);
});

test('루틴 꾸준함: 최근 28일 가운데 해야 했던 날과 한 날, 낮은 순', () => {
  const days = {};
  for (let i = 1; i <= 10; i++) days[addDays(T, -i)] = { routine: i % 2 ? ['wake', 'sleep'] : ['wake'] };
  const { items, recent, before } = routineSteady({}, days, T);
  const of = (id) => items.find((v) => v.id === id);
  assert.deepEqual([of('wake').done, of('wake').due], [10, 10], '첫 기록 전 날과 아직 안 끝난 오늘은 세지 않음');
  assert.deepEqual([of('sleep').done, of('sleep').due], [5, 10]);
  const pct = items.map((v) => v.pct);
  assert.deepEqual(pct, [...pct].sort((a, b) => a - b));
  assert.equal(typeof recent, 'number');
  assert.equal(typeof before, 'number');
  assert.deepEqual(routineSteady({}, {}, T).items, []);
});

test('기록 탭: 루틴만 쓴 사람에게도 기록과 꾸준함이 보이고, 루틴 고치기는 그날 하루 탭으로 보낸다', () => {
  const days = Object.fromEntries([1, 2, 3].map((i) => [addDays(T, -i), { routine: ids(addDays(T, -i)).slice(0, 8) }]));
  const { root } = setup({ id: 'history', fn: (r, s) => mountHistory(r, s) }, { days });
  assert.equal(root.querySelector('#emptyHistory').hidden, true);
  assert.equal(root.querySelector('#routineSteady').hidden, false);
  assert.ok(root.querySelectorAll('#rtSteady li').length > 5);
  const cell = root.querySelector(`#cal [data-date="${Y}"]`);
  if (!cell) root.querySelector('#calToggle').click();
  (cell || root.querySelector(`#cal [data-date="${Y}"]`))?.click();
  if (!root.querySelector(`#dayCard [data-routine-day="${Y}"]`)) return; // 달이 바뀐 첫날에는 어제가 다른 달
  assert.match(root.querySelector('#dayStatus').textContent, new RegExp(`루틴 8/${ids(Y).length}`));
  const got = [];
  const onDay = (ev) => got.push(ev.detail);
  document.addEventListener(EV.routineDay, onDay);
  root.querySelector('[data-routine-day]').click();
  document.removeEventListener(EV.routineDay, onDay);
  assert.deepEqual(got, [Y]);
});

test('하루 탭은 기록 탭에서 고른 날을 연다', () => {
  const { root } = mount({ days: { [Y]: { routine: ['wake'] } } });
  document.dispatchEvent(new window.CustomEvent(EV.routineDay, { detail: Y }));
  assert.match(root.querySelector('#rtDate').textContent, new RegExp(`${parse(Y).getDate()}일`));
  assert.equal(root.querySelector('#rtToday').hidden, false);
});

test('운동 탭: 오늘 종목을 모두 마치면 하루 탭 운동도 한 번에 완료한다', () => {
  const done = { push: { done: true }, pull: { done: true }, squat: { done: true } };
  const { root, store } = setup(today, { days: { [T]: { entries: done } } });
  const b = root.querySelector('#wRoutine');
  assert.equal(b.hidden, false);
  b.click();
  const checked = store.state.days[T].routine;
  assert.equal(checked.length, 1);
  assert.equal(routineFor(store.state.config, T).find((v) => v.id === checked[0]).kind, 'move');
  assert.equal(b.hidden, true, '한 번 체크하면 저녁 운동까지 권하지 않음');
});

test('하루 마무리에서 고른 쉬었어요는 지난 일로 남는다', () => {
  assert.equal(WRAP_CHOICES.find((c) => c.id === 'rest').label, '오늘은 쉬었어요');
});

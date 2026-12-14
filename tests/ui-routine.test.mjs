// 하루 루틴: 시간표 정규화, 지금·다음 할 일, 그날 체크 저장, 하루 탭 화면
import test from 'node:test';
import assert from 'node:assert/strict';
import { mondayOf, todayStr } from '../js/dates.js';
import { normalizeConfig, normalizeDay, serializeConfig, serializeDay } from '../js/model.js';
import { DEFAULT_ROUTINE, inLabel, normalizeRoutine, normalizeRoutineChecks, nowNext, routineFor, setFor, toMin } from '../js/routine.js';
import { adapter, createStore, tick } from './helpers/ui-env.mjs';
import { mountRoutine } from '../js/ui/routine.js';

test('기본 루틴: 평일·토·일 세 시간표, 시간 순, 기상 06:20·취침 22:50', () => {
  for (const id of ['weekday', 'sat', 'sun']) {
    const list = DEFAULT_ROUTINE[id];
    assert.equal(list[0].t, '06:20');
    assert.equal(list.at(-1).t, '22:50');
    const mins = list.map((v) => toMin(v.t));
    assert.deepEqual(mins, [...mins].sort((a, b) => a - b), `${id}: 시간 순`);
    assert.equal(new Set(list.map((v) => v.id)).size, list.length, `${id}: id가 겹치지 않음`);
    assert.equal(normalizeRoutine({ [id]: list })[id].length, list.length, `${id}: 정규화해도 그대로`);
  }
  assert.equal(setFor('2026-12-14'), 'weekday');
  assert.equal(setFor('2026-12-19'), 'sat');
  assert.equal(setFor('2026-12-20'), 'sun');
});

test('시간표 정규화: 잘못된 시각·빈 이름·겹친 id는 버리고 시간 순으로, 빠진 시간표는 기본값', () => {
  const r = normalizeRoutine({ weekday: [
    { id: 'b', t: '09:00', kind: 'food', title: ' 아침 ' },
    { id: 'a', t: '06:00', kind: '없는종류', title: '기상', note: '물' },
    { id: 'c', t: '25:00', title: '잘못' },
    { id: 'd', t: '10:00', title: '   ' },
    { id: 'b', t: '11:00', title: '겹침' },
  ] });
  assert.deepEqual(r.weekday.map((v) => v.id), ['a', 'b']);
  assert.equal(r.weekday[0].kind, 'focus', '모르는 종류는 집중으로');
  assert.equal(r.weekday[1].title, '아침');
  assert.deepEqual(r.sat, DEFAULT_ROUTINE.sat);
  assert.equal(normalizeRoutine(null), null);
  assert.equal(normalizeRoutine({}), null, '시간표가 하나도 없으면 기본 루틴');
});

test('설정 저장: 루틴은 바꾼 경우에만 남고, 그날 체크는 하루 기록에', () => {
  const t = '2026-12-14';
  assert.equal('routine' in normalizeConfig({ startDate: t }, t), false);
  const routine = { ...DEFAULT_ROUTINE, weekday: [{ id: 'x', t: '07:00', kind: 'mind', title: '명상' }] };
  const c = normalizeConfig({ startDate: t, routine }, t);
  assert.equal(routineFor(c, t)[0].title, '명상');
  assert.equal(serializeConfig(c).routine.weekday[0].id, 'x');
  assert.deepEqual(normalizeDay({ entries: {}, routine: ['wake', 'wake', 3, 'bad id!'] }).routine, ['wake']);
  assert.equal('routine' in normalizeDay({ entries: {}, routine: [] }), false);
  assert.deepEqual(serializeDay(t, { entries: {}, routine: ['wake'] }).routine, ['wake']);
  assert.deepEqual(normalizeRoutineChecks('x'), []);
});

test('지금·다음 할 일: 시작한 마지막 항목과 아직 시작 전인 첫 항목', () => {
  const items = DEFAULT_ROUTINE.weekday;
  const at = (hm) => nowNext(items, toMin(hm));
  assert.equal(at('05:00').now, null);
  assert.equal(at('05:00').next.id, 'wake');
  assert.equal(at('11:40').now.id, 'workout');
  assert.equal(at('11:40').next.id, 'lunch');
  assert.equal(at('11:40').nextIn, 20);
  assert.equal(at('23:30').now.id, 'sleep');
  assert.equal(at('23:30').next, null);
  assert.equal(inLabel(35), '35분 뒤');
  assert.equal(inLabel(65), '1시간 5분 뒤');
  assert.equal(inLabel(120), '2시간 뒤');
});

function mount(opts = {}, hm = '11:40') {
  document.body.innerHTML = '<div id="routine"></div>';
  const store = createStore(adapter(opts));
  const root = document.getElementById('routine');
  const [h, m] = hm.split(':').map(Number);
  const now = () => { const d = new Date(); d.setHours(h, m, 0, 0); return d; };
  const render = mountRoutine(root, store, { now });
  store.subscribe(render);
  return { store, root };
}

test('하루 탭: 지금 할 일 카드와 오늘 시간표, 누르면 체크하고 하루 기록에 저장', async () => {
  const { store, root } = mount();
  await tick();
  const items = routineFor(store.state.config, todayStr());
  assert.equal(root.querySelectorAll('.rt-item').length, items.length);
  const { now: cur } = nowNext(items, toMin('11:40'));
  assert.equal(root.querySelector('.rt-now .rt-title').textContent, cur.title);
  assert.equal(root.querySelector('.rt-now .rt-acts .btn').textContent, '완료', '카드 버튼 이름은 완료');
  assert.ok(root.querySelector(`.rt-item.now [data-check="${cur.id}"]`), '지금 항목을 목록에서도 표시');
  root.querySelector(`.rt-row[data-check="${items[0].id}"]`).click();
  assert.deepEqual(store.state.days[todayStr()].routine, [items[0].id]);
  await new Promise((r) => setTimeout(r, 10));
  assert.equal(root.querySelector(`.rt-row[data-check="${items[0].id}"]`).getAttribute('aria-pressed'), 'true');
  assert.match(root.querySelector('.rt-count').textContent, new RegExp(`1 / ${items.length}`));
  root.querySelector(`.rt-row[data-check="${items[0].id}"]`).click();
  assert.equal('routine' in store.state.days[todayStr()], false, '다시 누르면 풀림');
});

test('하루 탭: 지금 항목을 했으면 카드는 다음 할 일, 모두 했으면 축하 띠', async () => {
  const t = todayStr();
  const items = routineFor(normalizeConfig(null, t), t);
  const { now: cur, next } = nowNext(items, toMin('11:40'));
  const { root } = mount({ days: { [t]: { entries: {}, routine: [cur.id] } } });
  await tick();
  if (next) assert.equal(root.querySelector('.rt-now .rt-title').textContent, next.title);
  // 다음 할 일도 이미 했으면 건너뛰고 그다음 안 한 일을 보여 줌
  const later = items.filter((v) => toMin(v.t) > toMin('11:40'));
  if (later.length >= 2) {
    const skip = mount({ days: { [t]: { entries: {}, routine: [cur.id, later[0].id] } } });
    await tick();
    assert.equal(skip.root.querySelector('.rt-now .rt-title').textContent, later[1].title);
    assert.match(skip.root.querySelector('.rt-now .rt-label').textContent, /^다음/);
  }
  const all = mount({ days: { [t]: { entries: {}, routine: items.map((v) => v.id) } } });
  await tick();
  assert.match(all.root.querySelector('.rt-now').textContent, /모두 마쳤어요/);
});

test('하루 탭: 루틴 편집 → 항목을 바꿔 저장하면 설정에 남고, 기본 루틴으로 되돌리기는 한 번 더 눌러야 실행', async () => {
  const { store, root } = mount();
  await tick();
  root.querySelector('#rtEdit').click();
  assert.equal(root.querySelector('#rtEditor').hidden, false);
  const title = root.querySelector('.rt-ed input[data-f="title"]');
  title.value = '일어나기';
  title.dispatchEvent(new Event('input', { bubbles: true }));
  root.querySelector('#rtSave').click();
  await tick();
  assert.equal(root.querySelector('#rtEditor').hidden, true);
  const set = setFor(todayStr());
  assert.equal(store.state.config.routine[set][0].title, '일어나기');
  // 빈 이름은 저장하지 않고 알림
  root.querySelector('#rtEdit').click();
  root.querySelector('#rtAdd').click();
  root.querySelector('#rtSave').click();
  assert.equal(root.querySelector('#rtErr').hidden, false);
  assert.match(root.querySelector('#rtErr').textContent, /번째 항목에 시간과 할 일을 입력해 주세요/);
  root.querySelector('#rtReset').click();
  await tick();
  assert.equal(root.querySelector('#rtEditor').hidden, false, '한 번 눌러서는 되돌리지 않음');
  assert.ok('routine' in store.state.config);
  assert.match(root.querySelector('#rtReset').textContent, /한 번 더/);
  root.querySelector('#rtReset').click();
  await tick();
  assert.equal('routine' in store.state.config, false);
});

test('하루 탭: 운동·달리기 항목은 시간표에 남고, 예전 달리기·근력 기록이 있어도 저절로 체크하지 않고 손으로 체크', async () => {
  const t = todayStr();
  const full = { push: { done: true }, pull: { done: true }, squat: { done: true } };
  const { store, root } = mount({ days: { [t]: { entries: full, run: { done: true, sec: 1800 } } } });
  await tick();
  const move = root.querySelector('.rt-item.k-move .rt-row');
  assert.ok(move, '운동 항목은 시간표에 남음');
  assert.equal(move.getAttribute('aria-pressed'), 'false');
  move.click();
  assert.deepEqual(store.state.days[t].routine, ['workout']);
  assert.equal('run' in store.state.days[t], false, '달리기 기록은 읽지 않음');
});

test('하루 탭: 맨 위에 앱 이름, 아래에 이번 주 날마다 루틴을 얼마나 했는지 고리', async () => {
  const t = todayStr();
  const mon = mondayOf(t);
  const days = mon < t ? { [mon]: { entries: {}, routine: ['wake', 'lunch'] } } : {};
  const { root } = mount({ days });
  await tick();
  assert.ok(root.querySelector('.rt-head .brand-symbol'), '첫 화면에도 앱 아이콘과 이름');
  const cells = [...root.querySelectorAll('#rtWeek .rt-day')];
  assert.equal(cells.length, 7);
  assert.equal(cells.filter((c) => c.classList.contains('today')).length, 1);
  const ti = cells.findIndex((c) => c.classList.contains('today'));
  assert.ok(cells.slice(ti + 1).every((c) => c.classList.contains('future')), '앞날은 흐리게');
  if (mon < t) assert.match(cells[0].getAttribute('aria-label'), /^월요일 2\/\d+ 완료$/, '지난날 체크 수');
  root.querySelector('.rt-row').click();
  await new Promise((r) => setTimeout(r, 10));
  assert.match(root.querySelectorAll('#rtWeek .rt-day')[ti].getAttribute('aria-label'), /1\/\d+ 완료$/, '오늘 체크가 바로 고리에');
});

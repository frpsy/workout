// 루틴 시간 팝업: 시작 시각에만, 하루에 한 번만
import test from 'node:test';
import assert from 'node:assert/strict';
import { alertKey, dueAlerts, normalizeShown } from '../js/routine-alert.js';
import { adapter, createStore } from './helpers/ui-env.mjs';
import { mountRoutineAlert } from '../js/ui/routine-alert.js';

const items = [
  { id: 'a', t: '09:00', title: '아침' },
  { id: 'b', t: '09:00', title: '집중 업무' },
  { id: 'c', t: '12:00', title: '점심' },
];

test('시작 시각과 같은 분에만, 같은 시각 항목은 함께', () => {
  assert.deepEqual(dueAlerts(items, '2026-12-17', 9 * 60, []).map((v) => v.id), ['a', 'b']);
  assert.deepEqual(dueAlerts(items, '2026-12-17', 9 * 60 + 1, []), [], '지난 항목은 늦게 열어도 알리지 않음');
  assert.deepEqual(dueAlerts(items, '2026-12-17', 8 * 60 + 59, []), []);
});

test('이미 알린 항목은 다시 뜨지 않음', () => {
  const shown = [alertKey('2026-12-17', items[0])];
  assert.deepEqual(dueAlerts(items, '2026-12-17', 9 * 60, shown).map((v) => v.id), ['b']);
  assert.deepEqual(normalizeShown({ date: '2026-12-16', keys: shown }, '2026-12-17'), [], '날짜가 바뀌면 비움');
  assert.deepEqual(normalizeShown(null, '2026-12-17'), []);
});

test('팝업: 시작 시각에 뜨고, 닫은 뒤 같은 분에 다시 확인해도 뜨지 않음', async () => {
  const config = { routine: { weekday: items.map((v) => ({ ...v, kind: 'focus' })), sat: [], sun: [], added: [] } };
  const store = createStore(adapter({ config }));
  await new Promise((r) => setImmediate(r));
  store.state.ready = true;
  const at = new Date(2026, 11, 17, 9, 0, 30); // 2026-12-17 목요일 09:00
  const alert = mountRoutineAlert(store, { now: () => at, notify: undefined });
  const back = document.querySelector('.rt-alert-back');
  assert.ok(back, '팝업이 뜸');
  assert.match(back.textContent, /지금은 아침 시간이에요/);
  assert.match(back.textContent, /지금은 집중 업무 시간이에요/);
  back.querySelector('[data-rt-alert-close]').click();
  assert.equal(document.querySelector('.rt-alert-back'), null, '확인 버튼으로 닫힘');
  alert.check();
  assert.equal(document.querySelector('.rt-alert-back'), null, '하루에 한 번만');
  alert.stop();
});

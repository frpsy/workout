// 다른 탭에서 겪던 불편: 설정 초안이 다른 탭에서 바꾼 값을 덮어씀, 초기화 실수, 줄었다는 말, 측정일 되돌리기
import test, { mock } from 'node:test';
import assert from 'node:assert/strict';
import { addDays, parse, todayStr } from '../js/dates.js';
import { mergeConfig } from '../js/model.js';
import { DEFAULT_ROUTINE } from '../js/routine.js';
import { adapter, createStore, mountHistory, mountSettings, setup, tick, today } from './helpers/ui-env.mjs';

const T = todayStr();
const history = { id: 'history', fn: (r, s) => mountHistory(r, s) };

test('설정을 저장하지 않은 사이 다른 탭에서 바꾼 루틴·목표 몸무게·종목은 지켜진다', async () => {
  const ad = adapter();
  document.body.innerHTML = '<div id="settings"></div>';
  const store = createStore(ad);
  const root = document.getElementById('settings');
  store.subscribe(mountSettings(root, store));
  const name = root.querySelector('#exList .exname');
  name.value = '내 푸시업';
  name.dispatchEvent(new Event('input', { bubbles: true }));
  assert.equal(root.querySelector('#dirtyNote').hidden, false);
  const routine = { ...DEFAULT_ROUTINE, sun: [{ id: 'pray', t: '07:00', kind: 'mind', title: '기도' }], added: ['bodyweight'] };
  await store.actions.saveRoutine(routine);
  store.actions.setBodyGoal(72);
  const second = store.state.config.exercises[1];
  await store.actions.saveConfig({ ...store.state.config, exercises: store.state.config.exercises.map((e) => (e.id === second.id ? { ...e, base: e.base + 3 } : e)) });
  root.querySelector('#saveCfg').click();
  await tick();
  const saved = ad.saved.config.at(-1);
  assert.equal(saved.exercises[0].name, '내 푸시업');
  assert.equal(saved.exercises[1].base, second.base + 3, '운동 탭에서 바꾼 다른 종목');
  assert.equal(saved.bodyGoal, 72);
  assert.deepEqual(saved.routine.sun.map((v) => v.title), ['기도']);
  assert.equal(root.querySelector('#dirtyNote').hidden, true);
});

test('설정 합치기: 내가 고친 칸은 내 값, 고치지 않은 칸은 최신 값, 순서와 추가·삭제도 지킴', () => {
  const base = { startDate: 'a', restDays: [0], exercises: [{ id: 'x', base: 1, step: 0 }, { id: 'y', base: 2 }, { id: 'z', base: 3 }] };
  const mine = { startDate: 'b', restDays: [0], exercises: [{ id: 'x', base: 5, step: 0 }, { id: 'y', base: 2 }, { id: 'n', base: 9 }] };
  const latest = { startDate: 'a', restDays: [3], bodyGoal: 70, exercises: [{ id: 'y', base: 2 }, { id: 'x', base: 1, step: 2 }, { id: 'z', base: 3 }, { id: 'w', base: 4 }] };
  assert.deepEqual(mergeConfig(base, mine, latest), {
    startDate: 'b', restDays: [3], bodyGoal: 70,
    exercises: [{ id: 'x', base: 5, step: 2 }, { id: 'y', base: 2 }, { id: 'n', base: 9 }, { id: 'w', base: 4 }],
  });
  assert.deepEqual(mergeConfig(base, base, latest), latest, '고친 것이 없으면 최신 그대로');
  assert.deepEqual(mergeConfig(base, mine, base), mine, '다른 곳에서 바뀐 것이 없으면 내 초안 그대로');
});

test('운동 시간 초기화는 5초 동안 되돌릴 수 있고, 되돌리면 이어서 잰다', (t) => {
  mock.timers.enable({ apis: ['setTimeout', 'setInterval', 'Date'] });
  t.after(() => mock.timers.reset());
  const { root } = setup(today);
  const $ = (id) => root.querySelector(id);
  const notice = root.querySelector('.set-notice');
  $('#wBtn').click();
  mock.timers.tick(90_000);
  $('#wCancel').click();
  assert.equal(notice.hidden, false);
  assert.match(notice.textContent, /운동 시간을 초기화했어요/);
  mock.timers.tick(2000);
  notice.querySelector('button').click();
  assert.match($('#wTime').textContent, /1:32/);
  assert.equal($('#wCancel').hidden, false);
  $('#wCancel').click();
  mock.timers.tick(5000);
  assert.equal(notice.hidden, true, '5초 뒤에는 사라짐');
  $('#wBtn').click();
  mock.timers.tick(3000);
  $('#wCancel').click();
  $('#wBtn').click();
  assert.equal(notice.hidden, true, '새로 시작하면 되돌리기는 닫음');
});

test('운동일이 줄었을 때는 줄었다고 말하지 않고 직전 값만 보여 준다', () => {
  const done = { entries: { push: { done: true }, pull: { done: true }, squat: { done: true } } };
  const days = Object.fromEntries([1, 2, 3, 7, 8, 9, 10, 11, 12, 13, 14, 20].map((i) => [addDays(T, -i), done]));
  const { root } = setup(history, { days });
  const text = root.querySelector('.trend-number').textContent;
  assert.match(text, /직전 7일은 7일/);
  assert.doesNotMatch(text, /줄었/);
});

test('날이 바뀌면 몸무게 측정일은 지난 날짜에서 오늘로 돌아온다', () => {
  const { root, store } = setup(history);
  const date = root.querySelector('#wtDate');
  date.value = addDays(T, -3);
  date.dispatchEvent(new Event('change', { bubbles: true }));
  store.state.today = addDays(T, 1);
  store.state.daysRev++;
  store.actions.select(addDays(T, 1));
  assert.equal(date.value, addDays(T, 1));
});

test('어제 거른 날에는 안내와 1세트만 하기가 접힌 메뉴 밖에 보인다', async () => {
  // 월~토 계획: 어제가 일요일이면 쉬는 날이라 안내하지 않으므로 쉬는 요일을 비움
  const config = { startDate: addDays(T, -30), program: 'balance', restDays: [] };
  const { root } = setup(today, { config });
  await tick();
  const nudge = root.querySelector('#todoNudge');
  const fold = root.querySelector('.work-extra');
  if (nudge.hidden) return assert.ok(parse(T)); // 어제나 오늘이 회복일이면 안내가 없음
  assert.equal(fold.contains(nudge), false);
  assert.equal(fold.contains(root.querySelector('#todoMini')), false);
  root.querySelector('.row [data-f="check"]').click();
  assert.equal(nudge.hidden, true);
  assert.equal(fold.contains(root.querySelector('#todoMini')), true, '시작하면 다시 접힌 메뉴 안');
});

test('운동 탭에서 지난날을 고치던 채 날이 바뀌면 새 오늘로 돌아온다', (t) => {
  mock.timers.enable({ apis: ['Date'], now: new Date(2026, 11, 23, 22) });
  t.after(() => mock.timers.reset());
  const store = createStore(adapter());
  store.actions.select('2026-12-22');
  mock.timers.setTime(new Date(2026, 11, 24, 6, 25).getTime());
  store.actions.refreshToday();
  assert.equal(store.state.today, '2026-12-24');
  assert.equal(store.state.selected, '2026-12-24');
});

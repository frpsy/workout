// 몸무게: 저장 형식(그날 기록의 bodyKg, 설정의 bodyGoal), 요약 계산, 기록 탭의 입력·그래프
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addDays, todayStr } from '../js/dates.js';
import { bodySeries, bodySpark, bodySummary, fmtDelta, normalizeBodyKg } from '../js/body.js';
import { normalizeConfig, normalizeDay, serializeConfig, serializeDay } from '../js/model.js';
import { adapter, createStore, history, setup, tick } from './helpers/ui-env.mjs';

const T = '2026-12-13';

test('몸무게 값: 0.1kg 단위, 쉼표 소수점 허용, 범위 밖·숫자 아님은 null', () => {
  assert.equal(normalizeBodyKg(63.44), 63.4);
  assert.equal(normalizeBodyKg('63,45'), 63.5);
  assert.equal(normalizeBodyKg(' 64 '), 64);
  for (const v of [19.9, 300.1, NaN, '', 'abc', null, undefined, {}]) assert.equal(normalizeBodyKg(v), null, String(v));
});

test('저장 형식: 그날 기록의 bodyKg와 설정의 bodyGoal이 오가며 보존되고, 이상한 값은 버림', () => {
  const day = normalizeDay({ entries: {}, bodyKg: 63.27 });
  assert.equal(day.bodyKg, 63.3);
  assert.equal(serializeDay(T, day).bodyKg, 63.3);
  assert.equal('bodyKg' in normalizeDay({ entries: {}, bodyKg: 5 }), false);
  assert.equal('bodyKg' in serializeDay(T, { entries: {} }), false);
  const c = normalizeConfig({ startDate: T, bodyGoal: 68.04 }, T);
  assert.equal(c.bodyGoal, 68);
  assert.equal(serializeConfig(c).bodyGoal, 68);
  assert.equal('bodyGoal' in normalizeConfig({ startDate: T, bodyGoal: 'x' }, T), false);
});

test('요약: 처음 대비 변화, 목표까지 남은 양과 진행률, 최근 4주 주당 변화', () => {
  const days = {
    [addDays(T, -60)]: { entries: {}, bodyKg: 63 },
    [addDays(T, -21)]: { entries: {}, bodyKg: 64 },
    [addDays(T, -7)]: { entries: {} },
    [T]: { entries: {}, bodyKg: 65.5 },
    [addDays(T, 1)]: { entries: {}, bodyKg: 99 }, // 내일 값은 세지 않음
  };
  assert.deepEqual(bodySeries(days, T).map((x) => x.kg), [63, 64, 65.5]);
  const s = bodySummary(days, T, 68);
  assert.equal(s.change, 2.5);
  assert.equal(s.left, 2.5);
  assert.equal(s.pct, 50);
  assert.equal(s.perWeek, 0.5);
  assert.equal(bodySummary({}, T), null);
  assert.equal(bodySummary({ [T]: { bodyKg: 63 } }, T).perWeek, undefined, '기록 하나로는 주당 변화를 셈하지 않음');
  assert.equal(fmtDelta(0.5), '+0.5kg');
  assert.equal(fmtDelta(-0.3), '−0.3kg');
  assert.equal(fmtDelta(0), '0kg');
});

test('그래프: 점이 둘 이상일 때만 그리고, 목표는 점선', () => {
  assert.equal(bodySpark([{ date: T, kg: 63 }]), '');
  const svg = bodySpark([{ date: addDays(T, -1), kg: 63 }, { date: T, kg: 63.4 }], 68);
  assert.match(svg, /<polyline class="wt-line"/);
  assert.match(svg, /<line class="wt-goal"/);
  assert.doesNotMatch(bodySpark([{ date: addDays(T, -1), kg: 63 }, { date: T, kg: 63.4 }]), /wt-goal/);
});

test('저장소: 오늘 몸무게를 넣고 고치고 지우며, 내일 날짜나 범위 밖 값은 거절', async () => {
  const a = adapter();
  const store = createStore(a);
  const today = todayStr();
  assert.equal(store.actions.setBodyKg(today, 63.4), true);
  assert.equal(store.state.days[today].bodyKg, 63.4);
  assert.equal(store.actions.setBodyKg(today, 500), false);
  assert.equal(store.state.days[today].bodyKg, 63.4, '잘못된 값은 기존 값을 지우지 않음');
  assert.equal(store.actions.setBodyKg(addDays(today, 1), 63), false);
  store.actions.flushAll();
  await tick();
  assert.equal(a.saved.days.at(-1)[1].bodyKg, 63.4);
  store.actions.setBodyKg(today, null);
  assert.equal('bodyKg' in store.state.days[today], false);
  assert.equal(store.actions.setBodyGoal('68'), true);
  assert.equal(store.state.config.bodyGoal, 68);
  store.actions.setBodyGoal(null);
  assert.equal('bodyGoal' in store.state.config, false);
  store.actions.flushAll();
});

test('기록 탭: 운동 기록이 없어도 몸무게 칸이 보이고, 넣으면 지금 값·변화·목표까지 남은 양을 보여 줌', () => {
  const today = todayStr();
  const { root, store } = setup(history, { days: { [addDays(today, -14)]: { v: 2, entries: {}, bodyKg: 63 } }, config: { startDate: addDays(today, -30), bodyGoal: 68 } });
  assert.equal(root.querySelector('#historyWeight').hidden, false);
  assert.match(root.querySelector('#wtNow').textContent, /63\.0kg/);
  const input = root.querySelector('#wtIn');
  assert.equal(input.value, '', '오늘 값은 비어 있고');
  assert.equal(input.placeholder, '63.0', '지난 값을 흐리게 보여 줌');
  input.value = '64.2';
  root.querySelector('#wtForm').dispatchEvent(new globalThis.window.Event('submit', { cancelable: true }));
  assert.equal(store.state.days[today].bodyKg, 64.2);
  assert.match(root.querySelector('#wtNow').textContent, /64\.2kg/);
  const text = root.querySelector('#wtText').textContent;
  assert.match(text, /처음보다 \+1\.2kg/);
  assert.match(text, /목표 68\.0kg까지 3\.8kg/);
  assert.ok(root.querySelector('#wtChart svg'), '두 번째 기록부터 그래프');
  assert.equal(root.querySelector('#wtBar').hidden, false);
  assert.equal(root.querySelector('#wtForm button').textContent, '수정');
  input.value = '7';
  root.querySelector('#wtForm').dispatchEvent(new globalThis.window.Event('submit', { cancelable: true }));
  assert.equal(store.state.days[today].bodyKg, 64.2, '잘못된 값은 저장하지 않음');
  assert.match(root.querySelector('#wtText').textContent, /20–300kg/);
  store.actions.flushAll();
});

test('기록 탭: 목표 몸무게를 정하고 지울 수 있음', () => {
  const { root, store } = setup(history);
  root.querySelector('#wtGoal').value = '68';
  root.querySelector('#wtGoalForm').dispatchEvent(new globalThis.window.Event('submit', { cancelable: true }));
  assert.equal(store.state.config.bodyGoal, 68);
  root.querySelector('#wtGoal').value = '';
  root.querySelector('#wtGoalForm').dispatchEvent(new globalThis.window.Event('submit', { cancelable: true }));
  assert.equal('bodyGoal' in store.state.config, false);
  store.actions.flushAll();
});

test('측정일을 골라 이전 몸무게를 수정하고 미래 입력은 거부', () => {
  const today = todayStr();
  const yesterday = addDays(today, -1);
  const { root, store } = setup(history, { days: { [yesterday]: { entries: {}, bodyKg: 60 } } });
  const date = root.querySelector('#wtDate');
  const input = root.querySelector('#wtIn');
  date.value = yesterday;
  date.dispatchEvent(new globalThis.window.Event('change'));
  assert.equal(input.value, '60.0');
  input.value = '61.2';
  root.querySelector('#wtForm').requestSubmit();
  assert.equal(store.state.days[yesterday].bodyKg, 61.2);
  assert.equal(store.state.days[today]?.bodyKg, undefined);
  date.value = addDays(today, 1);
  root.querySelector('#wtForm').requestSubmit();
  assert.equal(store.state.days[date.value], undefined);
  assert.match(root.querySelector('#wtStatus').textContent, /오늘까지/);
  store.actions.flushAll();
});

test('목표 범위 오류는 기존 목표를 보존하고 입력칸에 알림', () => {
  const { root, store } = setup(history, { config: { bodyGoal: 65 } });
  root.querySelector('#wtGoal').value = '400';
  root.querySelector('#wtGoalForm').requestSubmit();
  assert.equal(store.state.config.bodyGoal, 65);
  assert.match(root.querySelector('#wtGoalError').textContent, /20–300kg/);
});

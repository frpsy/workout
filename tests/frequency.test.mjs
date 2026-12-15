import { test } from 'node:test';
import assert from 'node:assert/strict';
import { workoutOn, workoutTrend } from '../js/stats.js';
import { addDays } from '../js/dates.js';

const today = '2026-01-02';
const state = (age = 42) => ({ today, config: { startDate: addDays(today, 1 - age) }, days: {} });

test('운동일은 세트·시간·체크·회복·마무리가 겹쳐도 하루 한 번', () => {
  const s = state();
  for (const day of [{ entries: { push: { setsDone: 1 } } }, { log: [{ n: 10 }] }, { workSec: 12 },
    { routine: ['workout'] }, { wrap: 'both' }, { recover: { walk: true, stretch: true } },
    { rounds: [{ entries: { push: { done: true } } }] }]) {
    s.days[today] = day;
    assert.equal(workoutOn(s, today), true);
    Object.assign(day, { workSec: 100, wrap: 'move' });
    assert.equal(workoutTrend(s).current, 1);
  }
  s.days[today] = { routine: ['sleep'], bodyKg: 60, note: { feel: 'ok' }, wrap: 'rest', entries: { push: { count: 10 } } };
  assert.equal(workoutOn(s, today), false);
});

test('연도를 넘어도 오늘 포함 7일씩 비교하며 미래·42일 전은 제외', () => {
  const s = state();
  for (const i of [-1, 0, 6, 7, 13, 14, 41, 42]) s.days[addDays(today, -i)] = { workSec: 60 };
  assert.deepEqual(workoutTrend(s).weeks.map((w) => w.count), [1, 0, 0, 1, 2, 2]);
  assert.equal(workoutTrend(s).delta, 0);
  delete s.days[today];
  assert.equal(workoutTrend(s).delta, -1);
  s.days[today] = s.days[addDays(today, -1)] = { wrap: 'move' };
  assert.equal(workoutTrend(s).delta, 1);
  assert.equal(workoutTrend(state(13)).delta, null);
  assert.equal(workoutTrend(state(14)).delta, 0);
});

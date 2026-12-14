// 이정표: 운동한 날 수가 기준을 넘을 때마다 하나씩 (순수 함수)
// 연속이 끊겨도 사라지지 않는 기록이라, 한 번 쉬었다고 처음부터 다시 시작하는 느낌을 덜어 줍니다.

import { isComplete } from './stats.js';

export const DAY_MARKS = [1, 10, 30, 50, 100, 200, 365];

/** 운동한 날: 근력을 모두 마친 날 */
export function activeDays(days, exs, today) {
  return Object.keys(days).filter((d) => d <= today && isComplete(days[d], exs, d)).length;
}

const dayLabel = (n) => (n === 1 ? '첫 운동' : `운동 ${n}일`);

/** { earned: [{ kind, n, label }], next: { kind, n, label, left, pct } | null } */
export function milestones(days, exs, today) {
  const nDays = activeDays(days, exs, today);
  const earned = DAY_MARKS.filter((m) => nDays >= m).map((n) => ({ kind: 'day', n, label: dayLabel(n) }));
  const nd = DAY_MARKS.find((m) => nDays < m);
  const next = nd ? { kind: 'day', n: nd, label: dayLabel(nd), left: `${nd - nDays}일`, pct: nDays / nd } : null;
  return { earned, next, nDays };
}

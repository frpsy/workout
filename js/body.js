// 몸무게: 하루 한 값(kg, 0.1 단위)을 그날 기록(day.bodyKg)에 남기고, 목표(config.bodyGoal)까지의 흐름을 간단히 보여 줍니다.

import { diffDays } from './dates.js';

export const BODY_MIN = 20;
export const BODY_MAX = 300;

/** 숫자(또는 "63,4" 같은 글자)를 0.1kg 단위로 맞춤. 범위 밖이거나 숫자가 아니면 null */
export function normalizeBodyKg(raw) {
  const v = typeof raw === 'string' ? Number(raw.trim().replace(',', '.')) : raw;
  if (typeof v !== 'number' || !Number.isFinite(v) || v < BODY_MIN || v > BODY_MAX) return null;
  return Math.round(v * 10) / 10;
}

/** 기록한 날짜 순서대로 [{ date, kg }] (오늘까지만) */
export function bodySeries(days, today) {
  return Object.keys(days || {})
    .filter((d) => d <= today && normalizeBodyKg(days[d]?.bodyKg) !== null)
    .sort()
    .map((date) => ({ date, kg: normalizeBodyKg(days[date].bodyKg) }));
}

const r1 = (v) => Math.round(v * 10) / 10;

/**
 * 처음 값·지금 값·변화, 목표까지 남은 양과 진행률(처음→목표), 최근 4주 주당 변화.
 * 기록이 없으면 null
 */
export function bodySummary(days, today, goal = null) {
  const s = bodySeries(days, today);
  if (!s.length) return null;
  const first = s[0];
  const last = s[s.length - 1];
  const out = { count: s.length, first, last, change: r1(last.kg - first.kg) };
  const g = normalizeBodyKg(goal);
  if (g !== null) {
    out.goal = g;
    out.left = r1(g - last.kg);
    const span = g - first.kg;
    out.pct = span === 0 ? 100 : Math.max(0, Math.min(100, Math.round(((last.kg - first.kg) / span) * 100)));
  }
  // 최근 4주 안의 첫 기록과 마지막 기록이 1주 이상 떨어져 있을 때만 주당 변화를 셈
  const recent = s.filter((x) => diffDays(today, x.date) <= 28);
  if (recent.length >= 2) {
    const days7 = diffDays(last.date, recent[0].date) / 7;
    if (days7 >= 1) out.perWeek = r1((last.kg - recent[0].kg) / days7);
  }
  return out;
}

/** 부호를 붙인 kg 글자(+0.4kg, −0.3kg, 0kg) */
export function fmtDelta(v) {
  if (!v) return '0kg';
  return `${v > 0 ? '+' : '−'}${Math.abs(v).toFixed(1)}kg`;
}

/**
 * 최근 기록(최대 n개)을 잇는 작은 선 그래프 SVG. 목표가 있으면 점선으로 함께 그림.
 * 점이 2개 미만이면 빈 글자
 */
export function bodySpark(series, goal = null, { n = 30, w = 300, h = 64, pad = 6 } = {}) {
  const pts = series.slice(-n);
  if (pts.length < 2) return '';
  const g = normalizeBodyKg(goal);
  const ys = pts.map((p) => p.kg).concat(g !== null ? [g] : []);
  let lo = Math.min(...ys);
  let hi = Math.max(...ys);
  if (hi - lo < 1) {
    const mid = (hi + lo) / 2;
    lo = mid - 0.5;
    hi = mid + 0.5;
  }
  const x = (i) => r1(pad + (i * (w - pad * 2)) / (pts.length - 1));
  const y = (kg) => r1(pad + ((hi - kg) * (h - pad * 2)) / (hi - lo));
  const line = pts.map((p, i) => `${x(i)},${y(p.kg)}`).join(' ');
  const end = pts[pts.length - 1];
  return (
    `<svg class="wt-spark" viewBox="0 0 ${w} ${h}" aria-hidden="true">` +
    (g !== null ? `<line class="wt-goal" x1="0" x2="${w}" y1="${y(g)}" y2="${y(g)}"/>` : '') +
    `<polyline class="wt-line" points="${line}"/>` +
    `<circle class="wt-dot" cx="${x(pts.length - 1)}" cy="${y(end.kg)}" r="3.5"/>` +
    `</svg>`
  );
}

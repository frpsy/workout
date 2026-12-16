// 루틴 시간 알림 판정: 앱이 열려 있는 동안, 항목 시작 시각이 된 순간에만 알립니다.
// 지난 항목을 앱을 열 때 몰아서 알리지 않고, 같은 항목은 하루에 한 번만 알립니다.

import { toMin } from './routine.js';

/** 하루에 한 번만 알리기 위한 열쇠: 날짜와 항목 id, 시작 시각(시각을 고치면 새 알림) */
export const alertKey = (date, item) => `${date}|${item.id}|${item.t}`;

/**
 * 지금(minutes, 0~1439) 시작하는 항목 중 아직 알리지 않은 것.
 * 시작 시각과 같은 분에만 골라, 앱을 늦게 열어도 지난 항목은 알리지 않습니다.
 */
export function dueAlerts(items, date, minutes, shown) {
  const seen = new Set(shown || []);
  return (items || []).filter((v) => toMin(v.t) === minutes && !seen.has(alertKey(date, v)));
}

/** 저장해 둔 '오늘 알린 항목' 정규화: 날짜가 다르면 비웁니다 */
export function normalizeShown(raw, date) {
  if (!raw || typeof raw !== 'object' || raw.date !== date || !Array.isArray(raw.keys)) return [];
  return [...new Set(raw.keys.filter((v) => typeof v === 'string'))].slice(0, 60);
}

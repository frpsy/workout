// 캘린더 일정(.ics): 프로그램 요일마다 매주 반복하는 운동 일정과 10분 전 알림 (순수 함수)
// 서버 없는 웹앱이라 푸시 알림 대신, 휴대폰 캘린더가 알려 주게 합니다.

import { addDays, parse } from './dates.js';
import { workoutTime } from './routine.js';
import { programById, RECOVER_STRETCH_MIN, RECOVER_WALK_MIN } from './program.js';

const BYDAY = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];
const stamp = (date, time) => `${date.replace(/-/g, '')}T${time.replace(':', '')}00`;
const esc = (s) => s.replace(/[\\,;]/g, (c) => `\\${c}`);

/** 요일마다 할 일: [{ dow, date, strength, recover, time }] (월요일부터). date는 today 이후 첫 그 요일, time은 하루 시간표의 운동 시각(없으면 '') */
export function weekSlots(config, today) {
  const out = [];
  const p = programById(config.program);
  for (const dow of [1, 2, 3, 4, 5, 6, 0]) {
    const strength = !(config.restDays || []).includes(dow);
    const recover = !strength && !!p?.recover?.includes(dow);
    if (!strength && !recover) continue;
    let date = today;
    while (parse(date).getDay() !== dow) date = addDays(date, 1);
    out.push({ dow, date, strength, recover, time: workoutTime(config, date) });
  }
  return out;
}

/** 시간표에서 가져온 시각 한 줄: '평일 11:30 · 주말 08:00'. 토·일이 다르면 나눠 적고, 운동하지 않거나 시각이 없는 요일은 뺌. 요일과 시각은 줄이 갈라지지 않게 붙임 */
export function slotLabel(slots) {
  const at = (...dows) => slots.find((s) => dows.includes(s.dow))?.time;
  const [week, sat, sun] = [at(1, 2, 3, 4, 5), at(6), at(0)];
  const weekend = sat && sat === sun ? [['주말', sat]] : [['토', sat], ['일', sun]];
  return [['평일', week], ...weekend].filter(([, t]) => t).map((v) => v.join('\u00a0')).join(' · ');
}

/**
 * today 이후 첫 그 요일부터 매주 반복. 시각은 하루 시간표를 따르고, 시간표에 운동이 없는 요일만 time('HH:MM')을 씀. 프로그램이 없으면 ''
 * seq: 받을 때마다 커지는 수. 같은 UID라도 새 판임을 캘린더에 알려, 바뀐 시각이 옛 일정을 대신하게 함
 */
export function buildIcs(config, { time = '07:00', today, seq = 0 }) {
  if (!programById(config.program)) return '';
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//dayflow//workout//KO', 'CALSCALE:GREGORIAN'];
  for (const s of weekSlots(config, today)) {
    const what = s.recover
      ? `회복: 경사 걷기 ${RECOVER_WALK_MIN}분 · 스트레칭 ${RECOVER_STRETCH_MIN}분`
      : '근력 운동';
    const min = s.recover ? RECOVER_WALK_MIN + RECOVER_STRETCH_MIN : 30;
    // UID는 예전 앱 이름(repday) 그대로 둠: 바꾸면 이미 가져온 캘린더에 같은 일정이 겹쳐 생김
    lines.push(
      'BEGIN:VEVENT',
      `UID:repday-${BYDAY[s.dow].toLowerCase()}@frpsy.github.io`,
      `SEQUENCE:${seq}`,
      `DTSTAMP:${stamp(today, '00:00')}Z`,
      `DTSTART:${stamp(s.date, s.time || time)}`,
      `DURATION:PT${min}M`,
      `RRULE:FREQ=WEEKLY;BYDAY=${BYDAY[s.dow]}`,
      `SUMMARY:${esc(what)}`,
      `DESCRIPTION:${esc(s.recover ? '대화할 수 있는 속도로 걷고, 천천히 숨 쉬며 풀어 줘요.' : '바쁜 날엔 1세트만 해도 괜찮아요.')}`,
      'BEGIN:VALARM', 'TRIGGER:-PT10M', 'ACTION:DISPLAY', `DESCRIPTION:${esc(what)}`, 'END:VALARM',
      'END:VEVENT',
    );
  }
  lines.push('END:VCALENDAR');
  return lines.join('\r\n') + '\r\n';
}

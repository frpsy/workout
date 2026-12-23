// 기록 탭 테스트 (가짜 DOM 환경은 helpers/ui-env.mjs)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addDays, todayStr } from '../js/dates.js';
import { fullDays, pickDate, setup, history } from './helpers/ui-env.mjs';

const at = (date, h, m) => new Date(`${date}T${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:00`).getTime();

test('첫 기록 전에는 시작 안내를 보여 주고, 첫 세트 이후 통계가 나타나며 되돌리면 다시 안내', () => {
  const { root, store } = setup(history);
  assert.equal(root.querySelector('#emptyHistory').hidden, false);
  assert.equal(root.querySelector('#dayCard').hidden, true);
  assert.equal(root.querySelector('#historySummary').hidden, true);
  assert.equal(root.querySelector('#historyPerExercise').hidden, true);
  let tab;
  document.addEventListener('workout:goto-tab', (ev) => { tab = ev.detail; }, { once: true });
  root.querySelector('#firstRecord').click();
  assert.equal(tab, 'today');
  store.actions.setLevel('easy');
  assert.equal(root.querySelector('#emptyHistory').hidden, false, '난이도만 고른 것은 운동 기록으로 세지 않음');
  store.actions.setProgress('push', 1);
  assert.equal(root.querySelector('#emptyHistory').hidden, true);
  assert.equal(root.querySelector('#historySummary').hidden, false);
  assert.equal(root.querySelector('#historyPerExercise').hidden, false);
  assert.equal(root.querySelector('#dayCard').hidden, false);
  store.actions.setProgress('push', 0);
  assert.equal(root.querySelector('#emptyHistory').hidden, false);
  store.actions.flushAll();
});

test('체크 없이 운동시간이나 마무리만 남긴 기록도 통계를 보여 줌', () => {
  for (const day of [{entries:{},workSec:30}, {entries:{},note:{feel:'가벼웠어요'}}]) {
    const { root } = setup(history, {days:{[todayStr()]:day}});
    assert.equal(root.querySelector('#emptyHistory').hidden, true);
    assert.equal(root.querySelector('#historySummary').hidden, false);
  }
});

test('기록: 기본은 이번 주 한 줄만 보이고, 달성·연속·종목별 꾸준함이 한 화면에 보임', () => {
  const rest = [0, 6];
  const { root, render, store } = setup(history, { days: fullDays(5), config: { startDate: addDays(todayStr(), -40), restDays: rest } });
  assert.equal(root.querySelectorAll('#cal .cal-row').length, 1, '이번 주 한 줄');
  assert.equal(root.querySelectorAll('#cal button.cell').length, 7);
  assert.equal(root.querySelector('#calTitle').textContent, '이번 주');
  assert.equal(root.querySelector('#calPrev').hidden, true, '달 이동 버튼은 펼쳤을 때만');
  const sub = root.querySelector('#calSub');
  assert.equal(sub.hidden, true, '안내 문구는 i 버튼을 누를 때만 보임');
  root.querySelector('#calInfo').click();
  assert.equal(sub.hidden, false);
  assert.equal(root.querySelector('#calInfo').getAttribute('aria-expanded'), 'true');
  assert.match(sub.textContent, /날짜를 누르면 그날 기록이 아래에 보여요/);
  root.querySelector('#calInfo').click();
  assert.equal(sub.hidden, true);
  assert.equal(root.querySelector('#tallyText'), null, '모두 마친 날 수는 연속·달성률과 겹쳐 없앰');
  assert.match(root.querySelector('#periodText').textContent, /^이번 주 \d+\/\d+일 모두 마침|^이번 주 해야 했던 날 없음/);
  assert.deepEqual([...root.querySelectorAll('#summary dt')].map((e) => e.textContent), ['현재 연속', '최고 연속', '30일 달성률']);
  assert.match(root.querySelector('#summary').textContent, /현재 연속5일/);
  const per = root.querySelectorAll('#perEx li');
  assert.equal(per.length, 3, '종목마다 한 줄');
  assert.match(per[0].textContent, /푸시업.*연속 5일 · 최고 5일/);

  // 저장 문구처럼 기록·설정과 무관한 변화에는 달력을 다시 그리지 않음
  const before = root.querySelector('#cal button.cell');
  store.state.rev++;
  render(store.state);
  assert.equal(root.querySelector('#cal button.cell'), before, '같은 요소 유지');
  store.state.daysRev++;
  render(store.state);
  assert.notEqual(root.querySelector('#cal button.cell'), before, '기록이 바뀌면 다시 그림');
});

test('기록: 한 달 보기를 누르면 달 단위 달력(그 달 밖은 빈 칸), ‹ › 로 달을 옮기고 이번 달을 넘어 갈 수 없음', () => {
  const t0 = todayStr();
  const start = addDays(t0, -70); // 두세 달 전부터 기록
  const { root } = setup(history, { days: fullDays(5), config: { startDate: start, restDays: [0] } });
  const toggle = root.querySelector('#calToggle');
  toggle.click();
  assert.equal(toggle.getAttribute('aria-expanded'), 'true');
  assert.equal(toggle.textContent, '이번 주만');
  const m = Number(t0.slice(5, 7));
  assert.equal(root.querySelector('#calTitle').textContent, `${m}월`, '올해는 월만');
  const dates = [...root.querySelectorAll('#cal button.cell')].map((b) => b.dataset.date);
  assert.ok(dates.length >= 28 && dates.length <= 31, `그 달 날짜 칸 ${dates.length}`);
  assert.ok(dates.every((d) => d.slice(0, 7) === t0.slice(0, 7)), '다른 달 날짜는 칸이 비어 있음');
  assert.ok(root.querySelectorAll('#cal .cell.blank').length > 0 || dates.length === 28);
  assert.equal(root.querySelector('#calNext').disabled, true, '이번 달 다음은 없음');
  assert.equal(root.querySelector('#calPrev').hidden, false);
  root.querySelector('#calPrev').click();
  const prev = new Date(Number(t0.slice(0, 4)), m - 2, 1);
  assert.equal(root.querySelector('#calTitle').textContent, `${prev.getFullYear() === Number(t0.slice(0, 4)) ? '' : `${prev.getFullYear()}년 `}${prev.getMonth() + 1}월`);
  assert.equal(root.querySelector('#calNext').disabled, false);
  root.querySelector('#calNext').click();
  assert.equal(root.querySelector('#calNext').disabled, true);
  for (let i = 0; i < 6; i++) if (!root.querySelector('#calPrev').disabled) root.querySelector('#calPrev').click();
  assert.equal(root.querySelector('#calPrev').disabled, true, '기록이 시작된 달까지만 거슬러 감');
  toggle.click();
  assert.equal(root.querySelector('#calTitle').textContent, '이번 주', '접으면 다시 이번 주');
  assert.equal(root.querySelectorAll('#cal .cal-row').length, 1);
});

test('기록: 처음엔 오늘 카드, 날짜를 누르면 그 자리에서 그날 총 시간·시각·종목별 기록·소감이 보임(오늘 탭의 고르는 날은 그대로)', () => {
  const t0 = todayStr();
  const d = addDays(t0, -2);
  const days = fullDays(5);
  days[d] = {
    v: 2,
    entries: { push: { done: true, count: 23, target: 23, sets: 3 }, pull: { done: false, setsDone: 2 }, squat: { done: true, count: 50, target: 50, sets: 3 } },
    workSec: 42 * 60,
    sessions: [{ s: at(d, 18, 2), e: at(d, 18, 44), sec: 42 * 60 }, { s: at(d, 21, 0), e: at(d, 21, 5), sec: 300 }],
    note: { feel: '가뿐함', thanks: '물 한 잔' },
  };
  const { root, store } = setup(history, { days });
  assert.match(root.querySelector('#dayCard .sec').textContent, /오늘/, '처음엔 오늘');
  pickDate(root, d);
  const card = root.querySelector('#dayCard');
  assert.match(card.querySelector('.sec').textContent, new RegExp(`${Number(d.slice(5, 7))}월 ${Number(d.slice(8))}일`));
  assert.match(card.querySelector('.log-total').textContent, /총 42분/);
  assert.equal(card.querySelector('.log-time').textContent, '18:02 – 18:44, 21:00 – 21:05');
  assert.deepEqual([...card.querySelectorAll('.dayex li')].map((li) => li.textContent), ['푸시업23×3', '풀업3×2/3', '스쿼트50×3']);
  assert.deepEqual([...card.querySelectorAll('.note-line b')].map((b) => b.textContent), ['소감', '감사']);
  assert.equal(root.querySelector(`#cal button.cell[data-date="${d}"]`).getAttribute('aria-current'), 'date', '고른 칸 표시');
  assert.equal(store.state.selected, t0, '달력을 눌러도 오늘 탭에서 고치는 날은 바뀌지 않음');
});

test('기록: 기록이 없는 날은 안내, 시각이 없는 예전 날은 시간 기록 없음으로 보임, 소감은 글자 그대로 보임', () => {
  const t0 = todayStr();
  const empty = addDays(t0, -3);
  // 달력의 탐색 가능 범위 안에 빈 날을 둡니다. 가장 오래된 기록보다 앞선 날짜는 선택할 수 없습니다.
  const days = fullDays(5);
  delete days[empty];
  days[t0] = { ...days[t0], note: { feel: '<b>굵게</b>', thanks: '' } };
  const { root } = setup(history, { days });
  pickDate(root, empty);
  assert.match(root.querySelector('#dayCard .sub').textContent, /기록이 없어요/);
  pickDate(root, addDays(t0, -1));
  assert.equal(root.querySelector('#dayCard .log-total').textContent, '시간 기록 없음');
  assert.equal(root.querySelector('#dayCard .log-time'), null);
  pickDate(root, t0);
  assert.match(root.querySelector('#dayCard .note-line').textContent, /<b>굵게<\/b>/, '태그를 글자로 보여 줌');
  assert.equal(root.querySelector('#dayCard .note-line b.note-x'), null);
});

test('기록: 카드의 고치기 버튼은 그날을 고르고 오늘 탭으로 보냄', () => {
  const t0 = todayStr();
  const d = addDays(t0, -1);
  const { root, store } = setup(history, { days: fullDays(3) });
  let to = null;
  document.addEventListener('workout:goto-tab', (ev) => { to = ev.detail; }, { once: true });
  pickDate(root, d);
  root.querySelector('#dayCard [data-edit]').click();
  assert.equal(store.state.selected, d);
  assert.equal(to, 'today');
});

test('기록: 오늘·최근 7일 운동시간과 하루 평균을 보여 줌', () => {
  const days = {
    [todayStr()]: { entries: { push: { done: true } }, workSec: 3900 },
    [addDays(todayStr(), -2)]: { entries: {}, workSec: 1800 },
    [addDays(todayStr(), -10)]: { entries: {}, workSec: 9999 },
  };
  const { root } = setup(history, { days });
  const text = root.querySelector('#workText').textContent;
  assert.match(text, /오늘 1시간 5분/);
  assert.match(text, /최근 7일 1시간 35분/, '7일 밖(10일 전)은 빠짐');
  assert.match(text, /하루 평균 47분/);
  const none = setup(history, { days: fullDays(2) });
  assert.match(none.root.querySelector('#workText').textContent, /‘운동 시작’을 누르면/, '기록이 없으면 사용법 안내');
});

test('기록: 하루에 여러 번 운동한 날은 시작–종료 구간이 모두 보임', () => {
  const t0 = todayStr();
  const days = fullDays(2);
  days[t0] = {
    v: 2,
    entries: { push: { done: true, count: 23, target: 23, sets: 3 }, pull: { done: true, count: 5, target: 5, sets: 3 }, squat: { done: false, setsDone: 1 } },
    workSec: 3000,
    sessions: [{ s: at(t0, 7, 10), e: at(t0, 7, 40), sec: 1800 }, { s: at(t0, 21, 0), e: at(t0, 21, 20), sec: 1200 }],
  };
  const { root } = setup(history, { days });
  const card = root.querySelector('#dayCard');
  assert.equal(card.querySelector('.log-time').textContent, '07:10 – 07:40, 21:00 – 21:20');
  assert.equal(card.querySelectorAll('.dayex').length, 1, '종목 목록은 하루에 하나');
  assert.match(card.querySelector('.dayex').textContent, /푸시업23×3/);
  assert.match(card.querySelector('.dayex').textContent, /풀업5×3/);
  assert.match(card.querySelector('.dayex').textContent, /스쿼트.*×1\/3/);
  assert.equal(root.querySelectorAll('#dayCard .day-cycle').length, 0);
});

test('기록: 한 달 보기로 펼치면 기간 요약이 그 달 기준으로 바뀜', () => {
  const { root } = setup(history, { days: fullDays(5), config: { startDate: addDays(todayStr(), -70) } });
  root.querySelector('#calToggle').click();
  assert.match(root.querySelector('#periodText').textContent, new RegExp(`^${Number(todayStr().slice(5, 7))}월 \\d+/\\d+일 모두 마침`));
});

test('기록: 이번 주에 아직 셀 날이 없으면(첫날·오늘 아직 안 함) 기간 요약 줄을 숨김', () => {
  const { root } = setup(history, { days: {}, config: { startDate: todayStr() } });
  assert.equal(root.querySelector('#periodText').hidden, true);
});

test('기록: 오늘 운동을 재는 중이면 ‘시간 기록 없음’ 대신 ‘운동 중’, 종료·취소하면 바로 다시 그림', async () => {
  const { createSession } = await import('../js/session.js');
  const t0 = todayStr();
  const { root } = setup(history, { days: { [t0]: { entries: { push: { done: true } } } } });
  const label = () => root.querySelector('#dayCard .log-total');
  assert.equal(label().textContent, '시간 기록 없음');
  const s = createSession();
  s.start(t0);
  assert.equal(label().textContent, '운동 중');
  assert.equal(label().classList.contains('none'), false);
  s.cancel();
  assert.equal(label().textContent, '시간 기록 없음');
});

test('기록: 스트레칭을 한 날은 그날 카드에 운동 전·후로 보임', () => {
  const { root, store } = setup(history, { days: fullDays(1) });
  const day = () => root.querySelector('#dayCard').textContent;
  assert.doesNotMatch(day(), /스트레칭/);
  store.actions.setStretch(todayStr(), 'post', true);
  assert.match(day(), /스트레칭 운동 후/);
  store.actions.setStretch(todayStr(), 'pre', true);
  assert.match(day(), /스트레칭 운동 전 · 후/);
  store.actions.flushAll();
});

test('기록: 달리기 묶음·달력 점은 없고, 예전 달리기 기록만 있는 날은 기록으로 세지 않음', () => {
  const t = todayStr();
  const days = { [addDays(t, -1)]: { v: 2, entries: {}, run: { done: true, sec: 1200, km: 3 } } };
  const { root, store } = setup(history, { days });
  assert.equal(root.querySelector('#historyRun'), null);
  assert.equal(root.querySelector('#emptyHistory').hidden, false, '달리기만 있던 날은 빈 기록');
  assert.equal(root.querySelector('#cal .ran'), null);
  assert.doesNotMatch(root.textContent, /(?<!매)달리기|Zone 2/);
  store.actions.flushAll();
});

test('기록: 이번 주 습관은 요일마다 근력 계획과 한 것, 근력 고리 하나와 운동한 날, 요일을 누르면 그날 카드', () => {
  const t = todayStr();
  const mon = addDays(t, -((new Date(`${t}T12:00:00`).getDay() + 6) % 7));
  const full = { push: { done: true }, pull: { done: true }, squat: { done: true } };
  const days = { [mon]: { v: 2, entries: full, run: { done: true, sec: 1800 } } };
  const config = { startDate: addDays(t, -30), restDays: [], program: 'balance' };
  const { root, store } = setup(history, { days, config });
  assert.equal(root.querySelector('#habitBox').hidden, false);
  const items = root.querySelectorAll('#habitWeek li');
  assert.equal(items.length, 7);
  assert.equal(items[0].querySelectorAll('.hm.on').length, 1, '월요일: 근력 함(달리기 표시 없음)');
  assert.equal(root.querySelectorAll('#habitBento .rg').length, 1, '고리는 근력 하나');
  assert.match(root.querySelector('#habitBento').textContent, /운동한 날1일/);
  if (t === mon) assert.match(root.querySelector('#habitRate').textContent, /계획 1\/1 · 100%/);
  root.querySelector(`#habitWeek [data-pick="${mon}"]`).click();
  assert.equal(root.querySelector('#habitWeek li.sel [data-pick]').dataset.pick, mon);
  store.actions.flushAll();
});

test('하루 마무리: 밤 카드에서 고른 말이 그날 기록 카드에 한 줄로 보임', () => {
  const { root } = setup(history, { days: { [todayStr()]: { entries: { push: { done: true } }, wrap: 'both' } } });
  const line = [...root.querySelectorAll('#dayCard .note-line')].find((p) => p.querySelector('b')?.textContent === '마무리');
  assert.ok(line);
  assert.match(line.textContent, /운동하고 명상도 했어요/);
});

test('월 이동과 오늘 복귀가 날짜 칸과 그날 기록을 함께 바꿈', () => {
  const today = todayStr();
  const previous = addDays(today.slice(0, 8) + '01', -1);
  const { root } = setup(history, { days: { [previous]: { entries: {}, workSec: 90 } } });
  root.querySelector('#calToggle').click();
  root.querySelector('#calPrev').click();
  assert.equal(root.querySelector('.cell.sel').dataset.date, previous);
  assert.equal(root.querySelector('#dayCard [data-edit]').dataset.edit, previous);
  root.querySelector('#calToday').click();
  assert.equal(root.querySelector('.cell.sel').dataset.date, today);
  assert.equal(root.querySelector('#calToday').hidden, false, '한 달 보기에서는 자리를 비우지 않음');
  assert.equal(root.querySelector('#calToday').disabled, true);
});

test('운동하지 않은 날에도 루틴과 몸무게를 그날 카드에 표시', () => {
  const { root } = setup(history, { days: { [todayStr()]: { entries: {}, routine: ['wake'], routineMini: ['wake'], bodyKg: 64 } } });
  assert.equal(root.querySelector('#dayCard').hidden, false);
  assert.equal(root.querySelector('#emptyHistory').hidden, true, '루틴 기록이 있는 날은 빈 기록 안내를 숨김');
  assert.match(root.querySelector('.day-facts').textContent, /루틴 1\/\d+ 완료.*2분 버전 1개.*64.0kg/);
  assert.equal(root.querySelector('#historySummary').hidden, true);
});

test('기록 첫 화면은 운동일과 추세만 표시하고 날짜 선택 시 그날 상세를 펼침', () => {
  const today = todayStr();
  const { root } = setup(history, { days: { [today]: { workSec: 90 } } });
  assert.equal(root.querySelectorAll('.trend-bars i').length, 6);
  assert.equal(root.querySelector('.trend-number strong').textContent, '1일');
  assert.equal(root.querySelectorAll('.record-fold[open]').length, 0);
  assert.equal(root.querySelectorAll('.cell.trained').length, 1);
  root.querySelector('.cell.today').click();
  assert.ok(root.querySelector('#dayDetails').open);
  assert.equal(root.querySelector('#historyMore').open, false);
});

test('달력에 루틴과 운동을 구별하고 그날 완료한 항목과 2분 버전, 사라진 항목 수를 표시', () => {
  const t = todayStr();
  const { root, store } = setup(history, { days: { [t]: { routine: ['lunch', 'wake', 'deleted'], routineMini: ['wake'] } } });
  const cell = root.querySelector('.cell.today.logged-routine');
  assert.match(cell.getAttribute('aria-label'), /루틴 3개 완료/);
  assert.equal(cell.classList.contains('trained'), false);
  cell.click();
  const details = root.querySelector('.day-routines');
  details.open = true;
  assert.deepEqual([...details.querySelectorAll('li')].map((li) => li.textContent), ['기상·명상2분 버전', '점심', '현재 시간표에 없는 항목 1개']);
  store.actions.toggleRoutine('workout');
  assert.ok(root.querySelector('.day-routines').open);
  assert.ok(root.querySelector('.cell.today.logged-routine.trained'));
});

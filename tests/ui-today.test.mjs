// 오늘 화면(종목 줄·난이도·보기·로그인 안내) 테스트 (가짜 DOM 환경은 helpers/ui-env.mjs)
import { mock, test } from 'node:test';
import assert from 'node:assert/strict';
import { addDays, todayStr } from '../js/dates.js';
import { fullDays, setup, setupFull, today, complete, setTo, tick } from './helpers/ui-env.mjs';
import { applyProgram } from '../js/program.js';

test('오늘: 체크 버튼을 누르면 완료 표시와 진행 문구가 바뀜', () => {
  const { store, root } = setup(today);
  assert.equal(root.querySelector('#progText').textContent, '0/3 종목');
  complete(root.querySelector('.row'));
  assert.equal(root.querySelector('#progText').textContent, '1/3 종목');
  assert.ok(root.querySelector('.row').classList.contains('done'));
  store.actions.flushAll();
});

test('오늘: 푸시업·풀업·스쿼트 줄에 각자의 운동법 영상(한국어 자세 영상) 링크가 있고 새 창으로 열림', () => {
  const { store, root } = setup(today);
  const links = [...root.querySelectorAll('.row a.video')];
  assert.deepEqual(
    links.map((a) => [a.closest('.row').querySelector('.name').textContent, a.getAttribute('href')]),
    [['푸시업', 'https://youtu.be/-_DUjHxgmWk'], ['풀업', 'https://youtu.be/nWhS28U6bCY'], ['스쿼트', 'https://youtu.be/9Sl5tI4_J-0']],
  );
  for (const a of links) {
    assert.equal(a.getAttribute('target'), '_blank');
    assert.match(a.getAttribute('rel'), /noopener/);
    assert.equal(a.textContent, '운동법', '아이콘 옆에 짧게 ‘운동법’');
    assert.match(a.getAttribute('aria-label'), /운동법 영상 보기/);
    assert.match(a.getAttribute('title'), /운동법 영상$/, '길게 누르면 채널 이름');
  }
  store.actions.flushAll();
});

test('오늘: 목표 옆에 세트 수만큼 진행 표시가 보임', () => {
  const { store, root } = setup(today);
  const row = root.querySelector('.row');
  assert.equal(row.querySelector('[data-f="target"]').textContent, '15');
  assert.equal(row.querySelector('[data-f="pips"]').parentElement.className, 'goal');
  assert.equal(row.querySelector('[data-f="pips"]').children.length, 3);
  assert.equal(row.querySelector('[data-f="pips"]').hidden, false);
  assert.equal(row.querySelector('[data-f="cnt"]').value, '15');
  assert.equal(row.querySelector('[data-f="setsIn"]').value, '3', '실제 세트도 기본은 목표 세트');
  store.actions.flushAll();
});

test('오늘: 한 세트는 세트 표시를 숨기고, 완료한 뒤 되돌리기 버튼으로 해제', () => {
  const { store, root } = setup(today);
  const row = root.querySelector('.row');
  const ex = store.activeExercises()[0];
  store.actions.setSets(ex.id, 1);
  assert.equal(row.querySelector('[data-f="pips"]').hidden, true);
  assert.equal(row.querySelector('[data-f="undo"]').hidden, true, '체크 전에는 되돌리기 없음');
  row.querySelector('[data-f="check"]').click();
  assert.ok(row.classList.contains('done'));
  assert.match(row.querySelector('[data-f="check"]').getAttribute('aria-label'), /완료됨/);
  row.querySelector('[data-f="undo"]').click();
  assert.ok(!row.classList.contains('done'));
  store.actions.flushAll();
});

test('오늘: 5단위 버튼은 없고, − +를 한 번 누르면 1씩', () => {
  const { store, root } = setup(today);
  const row = root.querySelector('.row');
  assert.equal(row.querySelector('[data-f="plus5"]'), null);
  assert.equal(row.querySelector('[data-f="minus5"]'), null);
  assert.equal(row.querySelectorAll('.stepper.reps button').length, 2, '개수 쪽 버튼은 − + 두 개');
  const f = (n) => row.querySelector(`[data-f="${n}"]`);
  f('plus').click();
  f('plus').click();
  assert.equal(f('cnt').value, '17');
  f('minus').click();
  assert.equal(f('cnt').value, '16');
  store.actions.flushAll();
});

test('오늘: − +를 꾹 누르면 5씩 계속 바뀌고, 떼면 멈추며 뒤따르는 click은 무시', (t) => {
  mock.timers.enable({ apis: ['setTimeout', 'setInterval'] });
  t.after(() => mock.timers.reset());
  const { store, root } = setup(today);
  const row = root.querySelector('.row');
  const f = (n) => row.querySelector(`[data-f="${n}"]`);
  const down = (b) => b.dispatchEvent(new Event('pointerdown'));
  const up = (b) => b.dispatchEvent(new Event('pointerup'));

  down(f('plus'));
  mock.timers.tick(400);
  assert.equal(f('cnt').value, '15', '아직 꾹 누름이 아님');
  mock.timers.tick(50);
  assert.equal(f('cnt').value, '20', '꾹 누르면 바로 5 증가');
  mock.timers.tick(200);
  assert.equal(f('cnt').value, '25', '누르고 있는 동안 반복');
  mock.timers.tick(400);
  assert.equal(f('cnt').value, '35');
  up(f('plus'));
  f('plus').click(); // 꾹 누른 뒤 따라오는 click
  mock.timers.tick(1000);
  assert.equal(f('cnt').value, '35', '떼면 멈추고 click은 +1로 세지 않음');

  f('plus').click();
  assert.equal(f('cnt').value, '36', '그다음 짧게 누르면 다시 1씩');

  down(f('minus'));
  mock.timers.tick(450);
  up(f('minus'));
  f('minus').click();
  assert.equal(f('cnt').value, '31', '줄이기도 꾹 누르면 5씩');

  down(f('plus')); // 꾹 누르기 전에 떼면 그냥 짧게 누른 것
  mock.timers.tick(200);
  up(f('plus'));
  mock.timers.tick(1000);
  f('plus').click();
  assert.equal(f('cnt').value, '32');
  store.actions.flushAll();
});

test('오늘: 0 아래로는 내려가지 않고, 직접 입력과 세트 수정도 됨', () => {
  const { store, root } = setup(today);
  const row = root.querySelector('.row');
  const f = (n) => row.querySelector(`[data-f="${n}"]`);
  f('cnt').value = '1';
  f('cnt').dispatchEvent(new Event('change'));
  f('minus').click();
  f('minus').click();
  assert.equal(f('cnt').value, '0', '0 아래로 내려가지 않음');
  f('cnt').value = '42';
  f('cnt').dispatchEvent(new Event('change'));
  assert.equal(f('cnt').value, '42');
  f('setsPlus').click();
  assert.equal(f('setsIn').value, '4');
  for (let i = 0; i < 4; i++) f('setsMinus').click();
  assert.equal(f('setsIn').value, '1', '1세트 아래로 내려가지 않음');
  f('setsIn').value = '5';
  f('setsIn').dispatchEvent(new Event('change'));
  assert.equal(f('setsIn').value, '5');
  assert.equal(f('delta').textContent, '+27개 · 세트 +2', '목표와 다른 부분만 보임');
  store.actions.flushAll();
});

test('오늘: 완료한 뒤에도 개수와 세트를 고칠 수 있고 완료 상태는 유지', () => {
  const { store, root } = setup(today);
  const row = root.querySelector('.row');
  const f = (n) => row.querySelector(`[data-f="${n}"]`);
  complete(row);
  f('plus').click();
  f('setsPlus').click();
  assert.ok(row.classList.contains('done'));
  const e = store.state.days[todayStr()].entries.push;
  assert.deepEqual({ done: e.done, count: e.count, sets: e.sets }, { done: true, count: 16, sets: 4 });
  store.actions.flushAll();
});

test('오늘: 모두 마치면 이어진 연속 일수를 보여 줌', () => {
  const { store, root } = setup(today, { days: fullDays(0) });
  for (const b of root.querySelectorAll('[data-f="check"]')) complete(b);
  assert.equal(root.querySelector('#progText').textContent, '모두 완료');
  store.actions.flushAll();
  const yesterday = Object.fromEntries(Object.entries(fullDays(4)).filter(([d]) => d !== todayStr()));
  const t2 = setup(today, { days: yesterday });
  for (const b of t2.root.querySelectorAll('[data-f="check"]')) complete(b);
  assert.equal(t2.root.querySelector('#progText').textContent, '연속 4일');
  t2.store.actions.flushAll();
});

test('오늘: 실제 개수 +를 누르면 목표와의 차이가 보임', () => {
  const { store, root } = setup(today);
  root.querySelector('.row [data-f="plus"]').click();
  assert.equal(root.querySelector('.row [data-f="delta"]').textContent, '+1개');
  store.actions.flushAll();
});

test('오늘: 로그인 권유는 기록이 쌓인 로그인 전 단독 실행에서만 보이고 "나중에"로 7일 숨김', () => {
  const signIn = async () => true;
  let { root, store } = setup(today, { kind: 'local', days: fullDays(8), account: { signIn } });
  assert.equal(root.querySelector('#loginNote').hidden, false);
  root.querySelector('#loginLater').click();
  assert.equal(root.querySelector('#loginNote').hidden, true);
  assert.equal(JSON.parse(localStorage.getItem('workout-check:login-nudge')).snoozeUntil, addDays(todayStr(), 7));
  store.actions.flushAll();

  localStorage.clear();
  ({ root } = setup(today, { kind: 'claude-db', days: fullDays(8) }));
  assert.equal(root.querySelector('#loginNote').hidden, true, '기기 간 저장소에서는 안내 없음');
  ({ root } = setup(today, { kind: 'local', days: fullDays(8), account: { email: 'me@example.com', signOut: async () => {} } }));
  assert.equal(root.querySelector('#loginNote').hidden, true, '이미 로그인했으면 안내 없음');
  ({ root } = setup(today, { kind: 'local', days: fullDays(2), account: { signIn } }));
  assert.equal(root.querySelector('#loginNote').hidden, true, '기록이 적으면 안내 없음');
  ({ root } = setup(today, { kind: 'local', days: fullDays(8) }));
  assert.equal(root.querySelector('#loginNote').hidden, true, '로그인 기능이 없는 환경에서는 안내 없음');
});

test('오늘: 초 단위 운동은 시작·종료로 시간을 재서 그 세트의 기록으로 넣음 (개수 운동에는 버튼 없음)', (t) => {
  mock.timers.enable({ apis: ['setTimeout', 'setInterval', 'Date'] });
  t.after(() => mock.timers.reset());
  const plank = { id: 'plank', name: '플랭크', unit: 'sec', base: 30, step: 5, sets: 3, active: true };
  const push = { id: 'push', name: '푸시업', unit: 'reps', base: 15, step: 2, sets: 3, active: true };
  const { store, root } = setup(today, { config: { startDate: todayStr(), exercises: [plank, push] } });
  const [rowPlank, rowPush] = root.querySelectorAll('.row');
  assert.equal(rowPush.querySelector('[data-f="watch"]'), null, '개수 운동에는 시간 재기 버튼이 없음');
  const watch = rowPlank.querySelector('[data-f="watch"]');
  const cnt = rowPlank.querySelector('[data-f="cnt"]');
  assert.equal(watch.textContent, '시작');
  assert.equal(cnt.value, '30', '시작 전에는 목표 초');
  watch.click();
  assert.equal(watch.textContent, '종료');
  assert.ok(rowPlank.classList.contains('timing'));
  mock.timers.tick(12_000);
  assert.equal(cnt.value, '12', '재는 동안 경과 초가 보임');
  watch.click();
  assert.equal(watch.textContent, '시작');
  assert.equal(rowPlank.classList.contains('timing'), false);
  assert.equal(cnt.value, '12');
  assert.equal(store.state.days[todayStr()].entries.plank.count, 12, '종료하면 잰 초가 실제 기록으로 저장');
  assert.equal(store.state.days[todayStr()].entries.plank.done, false, '완료 체크는 직접 함');

  // 한 번에 한 종목만: 다른 종목을 시작하면 앞의 것은 기록하고 끝남
  const plank2 = { ...plank, id: 'wall', name: '벽 서기' };
  const t2 = setup(today, { config: { startDate: todayStr(), exercises: [plank, plank2] } });
  const [a, b] = t2.root.querySelectorAll('.row');
  a.querySelector('[data-f="watch"]').click();
  mock.timers.tick(7_000);
  b.querySelector('[data-f="watch"]').click();
  assert.equal(t2.store.state.days[todayStr()].entries.plank.count, 7, '앞 종목은 그때까지 잰 값이 기록됨');
  assert.equal(a.querySelector('[data-f="watch"]').textContent, '시작');
  assert.equal(b.querySelector('[data-f="watch"]').textContent, '종료');
  store.actions.flushAll();
  t2.store.actions.flushAll();
});

test('오늘: 난이도 쉬움·보통·어려움 버튼으로 그날 목표가 바뀜', (t) => {
  mock.timers.enable({ apis: ['setTimeout'] });
  t.after(() => mock.timers.reset());
  const { store, root } = setup(today);
  const btns = [...root.querySelectorAll('#levels button')];
  assert.deepEqual(btns.map((b) => b.textContent), ['쉬움', '보통', '어려움']);
  const pressed = () => btns.filter((b) => b.getAttribute('aria-pressed') === 'true').map((b) => b.textContent);
  const target = () => root.querySelector('.row [data-f="target"]').textContent;
  assert.deepEqual(pressed(), ['보통']);
  assert.equal(target(), '15');
  btns[2].click();
  assert.deepEqual(pressed(), ['어려움']);
  assert.equal(target(), '18');
  assert.equal(root.querySelector('.row [data-f="cnt"]').value, '18', '실제 입력칸도 새 목표로 시작');
  btns[0].click();
  assert.equal(target(), '12');
  btns[1].click();
  assert.equal(target(), '15');
  assert.equal(root.querySelector('#weekLabel').textContent.includes('주차'), true, '주차 안내는 아래 줄로 옮겨 계속 보임');
  store.actions.flushAll();
});

test('종목 줄: 아직 마치지 않은 첫 종목 하나만 지금 할 종목으로 펼침, 보기 버튼은 없음', () => {
  const { store, root } = setupFull();
  assert.equal(root.querySelector('#views'), null);
  const cur = () => [...root.querySelectorAll('.row')].map((r) => r.classList.contains('current'));
  assert.deepEqual(cur(), [true, false, false]);
  complete(root.querySelector('.row'));
  assert.deepEqual(cur(), [false, true, false], '마치면 다음 종목이 펼쳐짐');
  assert.equal(root.querySelector('.row [data-f="sets"]').textContent, '×3', '접힌 줄은 세트 수를 글자로');
  store.actions.flushAll();
});

test('상태 줄: 정상 저장은 문구 없이 주차 안내 그대로, 저장 실패 문구만 그 자리에 보임', async () => {
  const { store, root } = setupFull();
  const st = root.querySelector('#status');
  const week = root.querySelector('#weekLabel');
  assert.equal(st.hidden, true);
  assert.equal(week.hidden, false);
  complete(root.querySelector('.row'));
  assert.equal(st.hidden, true, "'저장 중…'을 보이지 않음");
  assert.equal(week.hidden, false);
  store.actions.flushAll();
  await new Promise((r) => setImmediate(r));
  assert.equal(st.hidden, true, "'저장했습니다'도 보이지 않음");
  assert.equal(st.textContent, '');
});

test('오늘: 큰 버튼은 누를 때마다 한 세트씩만 완료하고, 마지막 세트에서 종목이 완료됨', () => {
  const { store, root } = setup(today);
  const row = root.querySelector('.row');
  const check = row.querySelector('[data-f="check"]');
  const pip = (i) => row.querySelector(`[data-set="${i}"]`);
  const id = store.activeExercises()[0].id;
  const entry = () => store.state.days[todayStr()] && store.state.days[todayStr()].entries[id];

  check.click();
  assert.equal(entry().setsDone, 1, '한 번에 한 세트만');
  assert.equal(entry().done, false, '아직 완료 아님');
  assert.ok(pip(1).classList.contains('on'));
  assert.ok(!pip(2).classList.contains('on'));
  assert.ok(pip(2).classList.contains('next'), '다음에 완료될 세트 표시');
  assert.match(check.getAttribute('aria-label'), /2세트 완료 \(1\/3세트 마침\)/);
  check.click();
  assert.equal(entry().setsDone, 2);
  check.click();
  assert.equal(entry().done, true, '마지막 세트까지 하면 완료');
  assert.equal(entry().setsDone, undefined);
  assert.equal(entry().sets, 3);
  assert.ok(row.classList.contains('done'));
  assert.ok(pip(3).classList.contains('on'));

  check.click(); // 모두 마친 뒤에는 실수로 더 눌러도 바뀌지 않음
  assert.equal(entry().done, true);
  assert.ok(row.classList.contains('done'));
  store.actions.flushAll();
});

test('오늘: 큰 버튼 글자가 다음에 완료될 세트와 진행을 알리고, 더블탭은 한 번만 셈', () => {
  const { store, root } = setup(today);
  const row = root.querySelector('.row');
  const check = row.querySelector('[data-f="check"]');
  const cap = () => row.querySelector('[data-f="cap"]').textContent;
  const frac = () => row.querySelector('[data-f="frac"]').textContent;
  assert.equal(cap(), '1세트 완료');
  assert.equal(frac(), '0/3');
  assert.ok(check.classList.contains('multi'));
  const tap = (detail) => check.dispatchEvent(new window.MouseEvent('click', { bubbles: true, detail }));
  tap(1);
  tap(2); // 더블탭의 두 번째 누름
  assert.equal(frac(), '1/3', '두 번째 누름은 무시');
  assert.equal(cap(), '2세트 완료');
  tap(1);
  tap(1);
  assert.ok(row.classList.contains('done'));
  assert.equal(cap(), '완료');
  assert.equal(frac(), '');
  assert.ok(!check.classList.contains('multi'));
  store.actions.flushAll();
});

test('오늘: 세트 표시는 누르는 버튼이 아니고, 되돌리기 버튼이 한 세트씩 취소', () => {
  const { store, root } = setup(today);
  const row = root.querySelector('.row');
  const undo = row.querySelector('[data-f="undo"]');
  const id = store.activeExercises()[0].id;
  const entry = () => store.state.days[todayStr()].entries[id];
  assert.equal(row.querySelector('[data-f="pips"] button'), null, '세트 표시에 버튼 없음');
  assert.equal(undo.hidden, true, '체크한 세트가 없으면 숨김');
  complete(row);
  assert.equal(undo.hidden, false);
  row.querySelector('[data-set="1"]').click(); // 표시를 눌러도 그대로
  assert.equal(entry().done, true);
  undo.click();
  assert.equal(entry().done, false);
  assert.equal(entry().setsDone, 2, '한 세트만 되돌림');
  undo.click();
  undo.click();
  assert.equal(entry().setsDone, undefined, '0세트면 기록 없음');
  assert.equal(undo.hidden, true);
  store.actions.flushAll();
});

test('오늘: 세트를 일부만 마치면 완료 버튼이 진행(2/3)을 보여 줌', () => {
  const { store, root } = setup(today);
  const row = root.querySelector('.row');
  const check = row.querySelector('[data-f="check"]');
  assert.ok(!check.classList.contains('part'));
  setTo(row, 2);
  assert.ok(check.classList.contains('part'));
  assert.equal(row.querySelector('[data-f="frac"]').textContent, '2/3');
  assert.equal(check.style.getPropertyValue('--p'), '67%');
  assert.match(check.getAttribute('aria-label'), /2\/3세트/);
  setTo(row, 3); // 모두 마침
  assert.ok(!check.classList.contains('part'));
  assert.equal(row.querySelector('[data-f="frac"]').textContent, '');
  store.actions.flushAll();
});

test('오늘: 지난 날 기록을 고치며 세트를 체크해도 휴식 타이머를 시작하라는 알림은 가지 않음', () => {
  const { store, root } = setup(today);
  let sent = 0;
  const on = () => sent++;
  document.addEventListener('workout:set-checked', on);
  setTo(root.querySelector('.row'), 1);
  assert.equal(sent, 1, '오늘은 알림이 감');
  store.actions.select(addDays(todayStr(), -1));
  setTo(root.querySelector('.row'), 1);
  assert.equal(sent, 1, '지난 날은 알림이 가지 않음');
  document.removeEventListener('workout:set-checked', on);
  store.actions.flushAll();
});

test('오늘: 아침·저녁 버튼은 없고, 모든 운동을 마치면 모두 완료로 셈', () => {
  const { store, root } = setup(today);
  assert.equal(root.querySelector('#cycles'), null, '아침·저녁 버튼 없음');
  assert.equal(store.allDone(), false);
  const checks = [...root.querySelectorAll('.row [data-f="check"]')];
  complete(checks[0]);
  complete(checks[1]);
  assert.equal(root.querySelector('#progText').textContent, '2/3 종목');
  assert.equal(store.allDone(), false);
  complete(checks[2]);
  assert.equal(store.allDone(), true);
  assert.equal(root.querySelector('#segs').children.length, 3);
  store.actions.flushAll();
});

test('브랜드: 첫 화면에 앱 이름과 현재 운동 회차 상태를 표시', () => {
  const { store, root } = setup(today);
  assert.equal(root.querySelector('.brand-name').getAttribute('aria-label'), 'Repday');
  assert.equal(root.querySelector('.brand-name use').getAttribute('href'), '#wordmark');
  const pill = root.querySelector('#brandState');
  assert.equal(pill.textContent, '1회차 준비');
  assert.equal(pill.hidden, true, '첫 회차 시작 전에는 숨김');
  assert.equal(root.querySelector('#segs').getAttribute('aria-valuemax'), '3');
  setTo(root.querySelector('.row'), 1);
  assert.equal(root.querySelector('#brandState').textContent, '1회차 진행 중');
  assert.equal(pill.hidden, false);
  assert.ok(pill.classList.contains('active'), '진행 중: 포인트 색 알약');
  assert.equal(root.querySelector('#segs').getAttribute('aria-valuenow'), '0');
  for (const row of root.querySelectorAll('.row')) complete(row);
  assert.equal(root.querySelector('#brandState').textContent, '1회차 완료');
  assert.ok(pill.classList.contains('done') && !pill.classList.contains('active'), '완료: 체크가 붙는 알약');
  assert.equal(pill.hidden, true, '아래 ‘1회차를 마쳤어요’ 줄과 겹치므로 머리말 알약은 숨김');
  assert.equal(root.querySelector('#roundSummary').textContent, '1회차를 마쳤어요');
  assert.equal(root.querySelector('#segs').getAttribute('aria-valuenow'), '3');
  root.querySelector('#wAgain').click();
  assert.equal(root.querySelector('#brandState').textContent, '2회차 진행 중');
  root.querySelector('#wCancel').click();
  store.actions.flushAll();
});

test('오늘: 세트 수를 줄여 체크한 세트가 전부가 되면 완료 표시·완료음, 마친 뒤 세트 수 수정은 조용히', () => {
  const played = [];
  globalThis.AudioContext = class {
    constructor() { this.currentTime = 0; this.state = 'running'; this.destination = {}; }
    resume() {}
    createGain() { return { gain: { setValueAtTime() {}, exponentialRampToValueAtTime() {} }, connect: () => ({ connect() {} }) }; }
    createOscillator() { const o = { frequency: {}, connect: (g) => g, start() { played.push(o.frequency.value); }, stop() {} }; return o; }
  };
  try {
    const { store, root } = setup(today);
    const row = root.querySelector('.row');
    const f = (n) => row.querySelector(`[data-f="${n}"]`);
    setTo(row, 2);
    played.length = 0;
    f('setsMinus').click();
    assert.ok(row.classList.contains('done'), '2/2 → 완료');
    assert.equal(played.length, 3, '종목 완료음');
    played.length = 0;
    f('setsMinus').click();
    assert.ok(row.classList.contains('done'));
    assert.equal(played.length, 0, '마친 종목 세트 수 수정은 되돌림 소리 없음');
    store.actions.flushAll();
  } finally {
    delete globalThis.AudioContext;
  }
});

test('오늘: 지금 할 종목(마치지 않은 첫 종목)만 current로 표시하고, 남은 종목을 누르면 지금 할 종목이 되고 한 번 더 누르면 조절 줄을 펴고 접음', () => {
  const { store, root } = setup(today);
  const rows = [...root.querySelectorAll('.row')];
  const current = () => rows.map((r) => r.classList.contains('current'));
  assert.deepEqual(current(), [true, false, false]);
  complete(rows[0]);
  assert.deepEqual(current(), [false, true, false], '마치면 다음 종목으로 넘어감');
  const info = rows[2].querySelector('.info');
  info.querySelector('.name').click();
  assert.deepEqual(current(), [false, false, true], '누른 종목이 지금 할 종목이 됨');
  assert.ok(!rows[2].classList.contains('open'), '처음 누르면 펴기만 하고 조절 줄은 그대로');
  info.querySelector('.name').click();
  assert.ok(rows[2].classList.contains('open'));
  const more = rows[2].querySelector('[data-f="more"]');
  assert.equal(more.getAttribute('aria-expanded'), 'true');
  more.click();
  assert.ok(!rows[2].classList.contains('open'), '⌄ 버튼으로도 접고 폄');
  assert.match(more.getAttribute('aria-label'), /펴기/);
  more.click();
  rows[2].querySelector('a.video').addEventListener('click', (ev) => ev.preventDefault());
  rows[2].querySelector('a.video').click();
  assert.ok(rows[2].classList.contains('open'), '영상 링크를 눌러서는 접히지 않음');
  info.querySelector('.name').click();
  assert.ok(!rows[2].classList.contains('open'));
  store.actions.flushAll();
});

test('오늘: 고른 종목을 마치면 다시 마치지 않은 첫 종목으로, 마친 종목을 누르면 조절 줄만 펴고, 남은 종목을 체크하면 그 종목이 지금 할 종목', () => {
  const { store, root } = setup(today);
  const rows = [...root.querySelectorAll('.row')];
  const current = () => rows.map((r) => r.classList.contains('current'));
  rows[2].querySelector('.name').click();
  assert.deepEqual(current(), [false, false, true]);
  complete(rows[2]);
  assert.deepEqual(current(), [true, false, false], '고른 종목을 마치면 첫 남은 종목으로');
  rows[2].querySelector('.name').click();
  assert.deepEqual(current(), [true, false, false], '마친 종목은 지금 할 종목이 되지 않음');
  assert.ok(rows[2].classList.contains('open'));
  rows[1].querySelector('[data-f="check"]').click();
  assert.deepEqual(current(), [false, true, false], '체크한 종목이 지금 할 종목');
  root.querySelector('#wCancel')?.click();
  store.actions.flushAll();
});

test('오늘: 회차를 마치고 다시 시작할 때도 휴식 타이머가 계속 보임', () => {
  const { store, root } = setup(today);
  const box = document.createElement('div');
  box.id = 'timer';
  document.body.appendChild(box);
  store.actions.select(store.state.today); // 다시 그리기
  assert.equal(box.hidden, false, '운동 중에는 보임');
  for (const r of root.querySelectorAll('.row')) complete(r);
  assert.equal(store.allDone(), true);
  assert.equal(box.hidden, false, '모두 마쳐도 표시');
  root.querySelector('#wAgain').click();
  assert.equal(box.hidden, false, '한 번 더 하기를 눌러도 표시');
  store.actions.flushAll();
});

test('오늘: 종목 줄을 길게 눌러 끌면 순서가 바뀌고(운동 중에도), 놓은 뒤 클릭으로 줄이 펴지지 않음', async () => {
  const { store, root } = setup(today);
  const names = () => [...root.querySelectorAll('.row .name')].map((n) => n.firstChild.textContent);
  const rowEls = [...root.querySelectorAll('.row')];
  rowEls.forEach((r, i) => (r.getBoundingClientRect = () => ({ top: i * 110, bottom: i * 110 + 100, height: 100, left: 0, right: 300 })));
  setTo(rowEls[0], 1); // 운동 중
  const touch = (type, el, y) => {
    const e = new window.Event(type, { bubbles: true, cancelable: true });
    Object.defineProperty(e, 'touches', { value: type === 'touchend' ? [] : [{ clientX: 10, clientY: y }] });
    el.dispatchEvent(e);
    return e;
  };
  const name = rowEls[0].querySelector('.name');
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));

  // 누르자마자 움직이면 스크롤(집지 않음)
  touch('touchstart', name, 50);
  assert.equal(touch('touchmove', name, 80).defaultPrevented, false);
  await wait(400);
  assert.equal(rowEls[0].classList.contains('dragging'), false);
  touch('touchend', name, 80);

  // 길게 누르면 집고, 끌면 따라옴
  touch('touchstart', name, 50);
  await wait(600);
  assert.ok(rowEls[0].classList.contains('dragging'), '0.5초 누르면 집음');
  assert.equal(touch('touchmove', name, 200).defaultPrevented, true, '집은 뒤에는 스크롤을 막음');
  assert.equal(rowEls[0].style.transform, 'translateY(150px)');
  assert.equal(rowEls[1].style.transform, 'translateY(-110px)', '지나친 줄은 비켜남');
  touch('touchmove', name, 290);
  touch('touchend', name, 290);
  assert.deepEqual(names(), ['풀업', '스쿼트', '푸시업']);
  assert.equal(rowEls[0].style.transform, '');
  assert.equal(rowEls[0].querySelector('[data-f="check"]').dataset.done, '1', '체크 그대로');
  assert.deepEqual(store.state.config.exercises.map((e) => e.id).slice(0, 3), ['pull', 'squat', 'push']);
  rowEls[0].querySelector('.info').click();
  assert.equal(rowEls[0].classList.contains('open'), false, '놓은 직후 클릭은 무시');

  // 버튼에서 시작하면 집지 않음
  touch('touchstart', rowEls[1].querySelector('[data-f="more"]'), 50);
  await wait(400);
  assert.equal(rowEls[1].classList.contains('dragging'), false);
  touch('touchend', rowEls[1], 50);
  root.querySelector('#wCancel')?.click();
  store.actions.flushAll();
});

test('오늘: 운동 전·후 스트레칭 버튼은 눌러 켜고 다시 눌러 끄며, 그날 기록에 남고 진행률·완료에는 영향 없음', () => {
  const { store, root } = setup(today);
  const pre = root.querySelector('#stretchPre');
  const post = root.querySelector('#stretchPost');
  const rows = root.querySelector('#rows');
  assert.equal(pre.nextElementSibling, rows, '운동 목록 위');
  assert.equal(rows.nextElementSibling, post, '운동 목록 아래');
  assert.equal(pre.getAttribute('aria-pressed'), 'false');
  pre.click();
  assert.equal(pre.getAttribute('aria-pressed'), 'true');
  assert.equal(post.getAttribute('aria-pressed'), 'false');
  assert.deepEqual(store.state.days[store.state.today].stretch, { pre: true });
  post.click();
  assert.deepEqual(store.state.days[store.state.today].stretch, { pre: true, post: true });
  assert.equal(root.querySelector('#progText').textContent, '0/3 종목', '진행률에 안 셈');
  assert.equal(store.allDone(), false);
  pre.click();
  post.click();
  assert.equal(pre.getAttribute('aria-pressed'), 'false');
  assert.equal('stretch' in store.state.days[store.state.today], false, '둘 다 끄면 필드도 없앰');
  store.actions.flushAll();
});

test('오늘: 계획 없는 날도 ‘달리기 완료’를 누르면 시간·거리 칸이 열리며 ↶로만 지움', () => {
  const { store, root } = setup(today);
  const box = root.querySelector('#runBox');
  const btn = root.querySelector('#runBtn');
  assert.equal(root.querySelector('#runBody').hidden, false, '달리기 화면에서는 늘 펼침(접기 없음)');
  assert.equal(btn.textContent, '30분 달리기 완료');
  assert.equal(root.querySelector('#runDetail').hidden, true);
  btn.click();
  assert.deepEqual(store.state.days[store.state.today].run, { done: true, sec: 1800 });
  assert.equal(root.querySelector('#runMin').value, '30');
  assert.equal(root.querySelector('#runMinChips [data-min="30"]').getAttribute('aria-pressed'), 'true');
  assert.equal(btn.getAttribute('aria-pressed'), 'true');
  assert.equal(root.querySelector('#runDetail').hidden, false);
  assert.equal(root.querySelector('#runSpeedChips').hidden, false, '완료 뒤에 러닝머신 속도 프리셋(기구를 고른 적 없으면 러닝머신도 있다고 봄)');
  assert.equal(root.querySelector('#runKmChips'), null, '거리 프리셋 없음');
  btn.click();
  assert.equal(store.state.days[store.state.today].run.done, true, '완료 버튼을 다시 눌러도 지워지지 않음');
  const type = (sel, v) => {
    const el = root.querySelector(sel);
    el.value = v;
    el.dispatchEvent(new window.Event('input', { bubbles: true }));
  };
  type('#runMin', '25');
  type('#runSec', '30');
  type('#runKm', '3.2');
  assert.deepEqual(store.state.days[store.state.today].run, { done: true, sec: 1530, km: 3.2 });
  assert.equal(root.querySelector('#runSum').textContent, `25분 30초 · 3.2km · 7'58"/km`);
  assert.equal(root.querySelector('#progText').textContent, '0/3 종목', '진행률에 안 셈');
  type('#runKm', '');
  assert.deepEqual(store.state.days[store.state.today].run, { done: true, sec: 1530 }, '칸을 비우면 그 값만 지움');
  root.querySelector('#runUndo').click();
  assert.equal('run' in store.state.days[store.state.today], false, '↶로 지움');
  assert.equal(box.classList.contains('done'), false);
  store.actions.flushAll();
});

test('오늘: 달리기만 하는 날은 달리기 카드가 위, 누르면 달리기 화면 → 완료하면 홈에 ✓와 ‘모두 마쳤어요’', () => {
  const dow = new Date(`${todayStr()}T12:00:00`).getDay();
  const { store, root } = setup(today, { config: { startDate: addDays(todayStr(), -3), restDays: [dow], program: 'balance', runPlan: { [dow]: 40 } } });
  assert.equal(root.dataset.mode, 'home');
  const cards = [...root.querySelectorAll('#hcards .hcard')];
  assert.deepEqual(cards.map((c) => c.dataset.go), ['run', 'str'], '달리기 카드가 먼저');
  assert.match(cards[0].querySelector('.hc-stat').textContent, /30분/);
  assert.ok(cards[1].classList.contains('off'), '근력은 쉬는 날');
  assert.match(cards[1].textContent, /쉬는 날/);
  cards[0].click();
  assert.equal(root.dataset.mode, 'run');
  assert.equal(root.querySelector('#subTitle').textContent, '달리기');
  assert.equal(root.querySelector('#subStat').textContent, '목표 30분');
  assert.equal(root.querySelector('#runBtn').textContent, '30분 달리기 완료');
  root.querySelector('#runBtn').click();
  assert.deepEqual(store.state.days[todayStr()].run, { done: true, sec: 1800 }, '계획과 별개로 30분 기본 기록');
  assert.equal(root.querySelector('#runFinish').hidden, false, '끝나면 ‘오늘 화면으로’');
  root.querySelector('#runMinChips [data-min="45"]').click();
  root.querySelector('#runMinChips [data-min="45"]').click();
  assert.deepEqual(store.state.days[todayStr()].run, { done: true, sec: 2700 }, '프리셋으로 고치고, 다시 눌러도 지워지지 않음');
  root.querySelector('#runFinish').click();
  assert.equal(root.dataset.mode, 'home');
  assert.equal(root.querySelector('#homeDone').hidden, false);
  assert.match(root.querySelector('#homeDoneText').textContent, /오늘 할 일을 모두 마쳤어요/);
  assert.ok(root.querySelector('.hcard.run').classList.contains('done'));
  assert.match(root.querySelector('.hcard.run').textContent, /완료.*45분/);
  store.actions.flushAll();
});

test('오늘: 어제 계획을 모두 놓쳤으면 ‘두 번 연속 쉬지 않기’ 한 줄, 오늘 하나라도 하면 사라짐', () => {
  const { store, root } = setup(today, { config: { startDate: addDays(todayStr(), -10), restDays: [], program: 'balance', runPlan: {} } });
  const nudge = root.querySelector('#todoNudge');
  assert.equal(nudge.hidden, false);
  assert.match(nudge.textContent, /두 번 연속 쉬지 않도록 오늘은 짧게라도/);
  assert.match(root.querySelector('.hcard.str .hc-stat').textContent, /0\/3/);
  root.querySelector('.row [data-f="check"]').click();
  assert.equal(nudge.hidden, true);
  assert.match(root.querySelector('.hcard.str .hc-stat').textContent, /0\/3/, '종목을 다 마쳐야 1이 오름');
  store.actions.flushAll();
});

test('오늘: 프로그램이 없어도 홈에는 근력·달리기 카드 두 장, 근력 카드를 누르면 근력 화면(종목·스트레칭)', () => {
  const { store, root } = setup(today);
  const cards = [...root.querySelectorAll('#hcards .hcard')];
  assert.deepEqual(cards.map((c) => c.dataset.go), ['str', 'run']);
  assert.match(cards[0].textContent, /근력0\/3푸시업 · 풀업 · 스쿼트/);
  assert.match(cards[1].textContent, /자유/);
  assert.ok(cards[1].classList.contains('off'));
  assert.equal(root.querySelector('#todoNudge').hidden, true);
  cards[0].click();
  assert.equal(root.dataset.mode, 'str');
  assert.equal(root.querySelector('#subTitle').textContent, '근력');
  assert.equal(root.querySelector('#subStat').textContent, '0/3');
  for (const r of root.querySelectorAll('.row')) complete(r);
  assert.equal(root.querySelector('#strFinish').hidden, false, '다 하면 ‘오늘 화면으로’');
  assert.match(root.querySelector('#subStat').textContent, /완료/);
  root.querySelector('#subBack').click();
  assert.equal(root.dataset.mode, 'home');
  assert.ok(root.querySelector('.hcard.str').classList.contains('done'));
  assert.equal(document.activeElement, root.querySelector('.hcard.str'), '돌아오면 방금 나온 카드에 포커스');
  store.actions.flushAll();
});

test('오늘: 프로그램의 근력 쉬는 날에 근력 화면에 들어가면 ‘쉬는 날’ 안내와 함께 그대로 할 수 있음', () => {
  const dow = new Date(`${todayStr()}T12:00:00`).getDay();
  const { store, root } = setup(today, { config: { startDate: addDays(todayStr(), -3), restDays: [dow], program: 'balance', runPlan: { [dow]: 30 } } });
  const page = document.createElement('div');
  page.className = 'page';
  root.parentNode.insertBefore(page, root);
  page.appendChild(root);
  store.actions.select(todayStr());
  assert.equal(page.dataset.mode, 'home', '페이지에도 모드 표시(휴식 타이머·마무리 칸 숨김용)');
  root.querySelector('.hcard.str').click();
  assert.equal(page.dataset.mode, 'str');
  assert.equal(root.querySelector('#strRest').hidden, false);
  assert.equal(root.querySelector('#rows').hidden, false);
  store.actions.flushAll();
});

test('오늘: 근력만 하는 날은 달리기 카드가 ‘자유’로 흐리게, 달린 날은 ✓와 기록', () => {
  const { store, root } = setup(today, { config: { startDate: addDays(todayStr(), -3), restDays: [], program: 'balance', runPlan: {} } });
  const run = () => root.querySelector('.hcard.run');
  assert.ok(run().classList.contains('off'));
  assert.match(run().textContent, /계획 없는 날/);
  store.actions.setRun(todayStr(), { done: true, sec: 600 });
  assert.ok(run().classList.contains('done'));
  assert.match(run().textContent, /완료10분/);
  store.actions.flushAll();
});

test('오늘: 프로그램을 안 골랐으면 한 줄 안내, ‘나중에’는 14일 숨김, 고르면 사라짐', () => {
  localStorage.removeItem('workout-check:program-note');
  const { store, root } = setup(today);
  const note = root.querySelector('#programNote');
  assert.equal(note.hidden, false);
  root.querySelector('#programLater').click();
  assert.equal(note.hidden, true);
  assert.equal(JSON.parse(localStorage.getItem('workout-check:program-note')).snoozeUntil, addDays(todayStr(), 14));
  localStorage.removeItem('workout-check:program-note');
  store.actions.flushAll();
  const withProgram = setup(today, { config: { startDate: addDays(todayStr(), -3), restDays: [], program: 'balance', runPlan: {} } });
  assert.equal(withProgram.root.querySelector('#programNote').hidden, true);
  withProgram.store.actions.flushAll();
});

test('오늘: 도감에 있는 종목은 자세 요령 한 줄과 더 쉬운 동작을 보여 줌', () => {
  const { store, root } = setup(today);
  const rows = [...root.querySelectorAll('.row')];
  assert.match(rows[0].querySelector('.cue').textContent, /팔꿈치는 몸통에서 45도/);
  assert.match(rows[0].querySelector('.cue .alt').textContent, /힘들면 무릎 푸시업/);
  assert.match(rows[1].querySelector('.cue .alt').textContent, /힘들면 친업/);
  assert.equal(rows[2].querySelector('.cue .alt'), null, '스쿼트는 더 쉬운 동작이 없음');
  store.actions.flushAll();
});

test('오늘: 러닝머신 속도를 고르면 속도 × 시간으로 거리가 채워지고, 시간을 바꾸면 거리도 다시 계산', () => {
  const { store, root } = setup(today);
  root.querySelector('#runMinChips [data-min="30"]').click();
  root.querySelector('#runSpeedChips [data-speed="7"]').click();
  assert.deepEqual(store.state.days[store.state.today].run, { done: true, sec: 1800, km: 3.5, speed: 7 });
  assert.equal(root.querySelector('#runSum').textContent, '30분 · 3.5km · 7km/h', '러닝머신은 페이스 대신 속도');
  root.querySelector('#runMinChips [data-min="60"]').click();
  assert.equal(store.state.days[store.state.today].run.km, 7);
  const inc = root.querySelector('#runIncline');
  inc.value = '1.5';
  inc.dispatchEvent(new window.Event('input', { bubbles: true }));
  assert.equal(store.state.days[store.state.today].run.incline, 1.5);
  assert.match(root.querySelector('#runSum').textContent, /경사\u00a01.5%$/);
  root.querySelector('#runSpeedChips [data-speed="7"]').click();
  assert.equal(store.state.days[store.state.today].run.speed, 7, '같은 칩을 다시 눌러도 값이 지워지지 않음(실수 방지)');
  assert.equal(store.state.days[store.state.today].run.km, 7);
  store.actions.flushAll();
});

test('오늘: 러닝머신이 없으면 거리 직접 입력만, 나이를 넣었으면 Zone 2 심박 범위를 안내', async () => {
  const { store, root } = setup(today, { config: { startDate: '2026-11-02', equipment: ['bar'], age: 40, exercises: [{ id: 'push', name: '푸시업', unit: 'reps', base: 10, step: 1, sets: 3 }] } });
  await tick();
  assert.match(root.querySelector('#runHint').textContent, /^심박 108~126회\/분 · /);
  root.querySelector('#runBtn').click();
  assert.equal(root.querySelector('#runKmChips'), null);
  assert.equal(root.querySelector('#runDetail').hidden, false);
  assert.ok(root.querySelector('#runKm'));
  assert.equal(root.querySelector('#runSpeedChips').hidden, true);
  assert.equal(root.querySelector('#runTread').hidden, true);
  store.actions.flushAll();
});

test('오늘: 바쁜 날을 켜면 근력은 1세트, 달리기는 10분으로 할 일을 마치고, 되돌릴 수 있음', async () => {
  const runPlan = { 0: 30, 1: 30, 2: 30, 3: 30, 4: 30, 5: 30, 6: 30 };
  const { store, root } = setup(today, { config: { startDate: '2026-01-05', program: 'balance', restDays: [], runPlan, exercises: [{ id: 'push', name: '푸시업', unit: 'reps', base: 10, step: 0, sets: 3 }, { id: 'squat', name: '스쿼트', unit: 'reps', base: 10, step: 0, sets: 3 }] } });
  await tick();
  const mini = root.querySelector('#todoMini');
  assert.equal(mini.hidden, false);
  assert.equal(root.querySelector('#miniBtn').textContent, '1세트·10분만 하기');
  root.querySelector('#miniBtn').click();
  assert.equal(store.state.days[store.state.today].mini, true);
  assert.match(root.querySelector('#miniText').textContent, /바쁜 날 · 근력 1세트 · 달리기 10분/);
  assert.equal(root.querySelector('#runBtn').textContent, '10분 달리기 완료');
  for (const row of root.querySelectorAll('.row')) row.querySelector('[data-f="check"]').click();
  assert.equal(root.querySelectorAll('.row.done').length, 2, '한 세트씩만 눌러도 완료');
  root.querySelector('#runBtn').click();
  assert.equal(store.state.days[store.state.today].run.sec, 600);
  assert.equal(root.querySelector('#homeDone').hidden, false, '홈 위에 ‘모두 마쳤어요’');
  root.querySelector('#miniBtn').click();
  assert.equal('mini' in store.state.days[store.state.today], false, '되돌리기');
  store.actions.flushAll();
});

test('오늘: 바쁜 날에는 1세트가 계획이라 ‘세트 -2’ 같은 차이를 보이지 않음', async () => {
  const runPlan = { 0: 30, 1: 30, 2: 30, 3: 30, 4: 30, 5: 30, 6: 30 };
  const { store, root } = setup(today, { config: { startDate: '2026-01-05', program: 'balance', restDays: [], runPlan, exercises: [{ id: 'push', name: '푸시업', unit: 'reps', base: 10, step: 0, sets: 3 }] } });
  await tick();
  root.querySelector('#miniBtn').click();
  assert.equal(root.querySelector('.row [data-f="delta"]').textContent, '');
  store.actions.flushAll();
});

test('오늘: 달린 뒤 ‘한 번 더’로 달리기를 더하면 합계가 쌓이고 홈 카드에 ‘2회 · 합계’, ✕로 지움', () => {
  const { store, root } = setup(today);
  root.querySelector('.hcard.run').click();
  assert.equal(root.querySelector('#runMore').hidden, true, '달리기 전에는 숨김');
  root.querySelector('#runMinChips [data-min="30"]').click();
  assert.equal(root.querySelector('#runMore').hidden, false);
  root.querySelector('#runMoreChips [data-more="20"]').click();
  root.querySelector('#runMoreChips [data-more="10"]').click();
  assert.deepEqual(store.state.days[store.state.today].run.more, [{ sec: 1200 }, { sec: 600 }]);
  assert.equal(root.querySelector('#runMoreTotal').textContent, '오늘 3회 · 합계 1시간');
  assert.equal(root.querySelectorAll('#runMoreList li').length, 2);
  root.querySelector('#runMoreList [data-i="0"]').click();
  assert.deepEqual(store.state.days[store.state.today].run.more, [{ sec: 600 }]);
  root.querySelector('#runFinish').click();
  const card = root.querySelector('.hcard.run');
  assert.match(card.textContent, /2회 · 합계 40분/);
  assert.match(card.textContent, /＋ 한 번 더/, '끝난 카드에 한 번 더 표시');
  store.actions.flushAll();
});

test('오늘: 근력을 다 하고 ‘운동 한 번 더 하기’로 2회차를 시작해도 홈 카드는 ✓완료, 근력 화면은 다시 0부터', async () => {
  const { store, root } = setup(today);
  root.querySelector('.hcard.str').click();
  for (const r of root.querySelectorAll('.row')) complete(r);
  await tick();
  const again = root.querySelector('#wAgain');
  assert.equal(root.querySelector('#roundAction').hidden, false, '근력 화면에 한 번 더 하기');
  again.click();
  await tick();
  assert.equal(root.querySelector('#subStat').textContent, '0/3', '2회차는 0부터');
  assert.equal(root.querySelector('#strFinish').hidden, true);
  root.querySelector('#subBack').click();
  const card = root.querySelector('.hcard.str');
  assert.ok(card.classList.contains('done'), '홈에서는 이미 끝낸 것으로 남음');
  assert.match(card.textContent, /2회차 하는 중 · 0\/3/);
  store.actions.flushAll();
});

test('오늘: 홈 맨 아래 이번 주 7칸, 계획이 없는 날은 쉬는 날 안내', async () => {
  const dow = new Date(`${todayStr()}T12:00:00`).getDay();
  const { store, root } = setup(today, { config: { startDate: '2026-01-05', program: 'balance', restDays: [dow], runPlan: {} } });
  await tick();
  assert.equal(root.querySelectorAll('#hweek li').length, 7);
  assert.equal(root.querySelectorAll('#hweek li.today').length, 1);
  assert.equal(root.querySelector('#homeRest').hidden, false, '근력·달리기 계획이 모두 없는 날');
  store.actions.flushAll();
});

test('오늘: 달린 곳을 고르고 완료하면 함께 기록, 야외면 거리 직접 입력, 다음 날 카드에 지난 장소', async () => {
  const y = addDays(todayStr(), -1);
  const runPlan = { 0: 30, 1: 30, 2: 30, 3: 30, 4: 30, 5: 30, 6: 30 };
  const { store, root } = setup(today, { days: { [y]: { entries: {}, run: { done: true, sec: 1800, place: 'gym' } } }, config: { startDate: '2026-01-05', program: 'balance', restDays: [], runPlan } });
  await tick();
  assert.match(root.querySelector('.hcard.run').textContent, /아파트 짐 러닝머신/);
  root.querySelector('.hcard.run').click();
  assert.equal(root.querySelector('#runPlaces [data-place="gym"]').getAttribute('aria-pressed'), 'true', '지난번 장소가 기본');
  root.querySelector('#runPlaces [data-place="out"]').click();
  root.querySelector('#runBtn').click();
  assert.equal(store.state.days[todayStr()].run.place, 'out');
  assert.equal(root.querySelector('#runKmChips'), null, '야외도 거리 프리셋 없음');
  assert.equal(root.querySelector('#runSpeedChips').hidden, true);
  root.querySelector('#runPlaces [data-place="work"]').click();
  assert.equal(store.state.days[todayStr()].run.place, 'work', '달린 뒤에도 고칠 수 있음');
  assert.equal(root.querySelector('#runSpeedChips').hidden, false, '회사 러닝머신은 속도');
  assert.match(root.querySelector('#runSum').textContent, /^회사/);
  store.actions.flushAll();
});

test('오늘: 영상이 없는 직접 만든 운동에도 ‘운동법 찾기’(유튜브 검색) 링크', () => {
  const { store, root } = setup(today, { config: { startDate: '2026-11-02', exercises: [{ id: 'm', name: '나만의 운동', unit: 'reps', base: 10, step: 1, sets: 3 }, { id: 'd', name: '딥스', unit: 'reps', base: 5, step: 1, sets: 3 }] } });
  const [mine, dips] = [...root.querySelectorAll('.row a.video')];
  assert.equal(mine.textContent, '운동법 찾기');
  assert.match(mine.getAttribute('href'), /^https:\/\/www\.youtube\.com\/results\?search_query=/);
  assert.equal(dips.textContent, '운동법');
  assert.equal(dips.getAttribute('href'), 'https://youtu.be/pQSfXvaQGas');
  store.actions.flushAll();
});

test('오늘: ‘내 루틴’ 안내에서 맞추기를 누르면 내 루틴 프로그램이 저장되고, 닫으면 다시 보이지 않음', async () => {
  const { store, root } = setup(today, { days: fullDays(1) }); // 기록이 있어 처음 시작 안내는 뜨지 않음
  const note = root.querySelector('#routineNote');
  assert.equal(note.hidden, false);
  assert.equal(root.querySelector('#programNote').hidden, true, '두 안내가 겹치지 않음');
  root.querySelector('#routineGo').click();
  await tick();
  assert.equal(store.state.config.program, 'mine');
  assert.deepEqual(store.state.config.restDays, [0]);
  assert.equal(note.hidden, true);
  store.actions.flushAll();
  const again = setup(today, { days: fullDays(1) });
  assert.equal(again.root.querySelector('#routineNote').hidden, true, '한 번 고른 뒤에는 다시 안내하지 않음');
  again.store.actions.flushAll();
});

test('오늘: 내 루틴의 일요일은 회복 카드(경사 걷기·스트레칭)를 보여 주고, 둘 다 하면 완료', () => {
  const t = todayStr();
  const sun = addDays(t, -new Date(`${t}T00:00`).getDay());
  const config = applyProgram({ startDate: addDays(sun, -14), restDays: [0], exercises: [] }, 'mine');
  delete config.exercises;
  const { store, root } = setup(today, { config });
  store.actions.select(sun);
  const box = root.querySelector('#homeRec');
  assert.equal(box.hidden, false);
  assert.equal(root.querySelector('#recStat').textContent, '0/2');
  assert.equal(root.querySelector('.hcard.str .hc-sub').textContent, '오늘은 회복하는 날이에요');
  root.querySelector('[data-rec="walk"]').click();
  assert.deepEqual(store.state.days[sun].recover, { walk: true });
  assert.equal(root.querySelector('[data-rec="walk"]').getAttribute('aria-pressed'), 'true');
  root.querySelector('[data-rec="stretch"]').click();
  assert.equal(box.classList.contains('done'), true);
  assert.match(root.querySelector('#recStat').textContent, /완료/);
  root.querySelector('[data-rec="walk"]').click();
  assert.deepEqual(store.state.days[sun].recover, { stretch: true }, '다시 누르면 해제');
  store.actions.flushAll();
});

test('오늘: 내 루틴 평일 달리기 카드에 시각과 곳(11:30 회사)이 보임', () => {
  const t = todayStr();
  const dow = new Date(`${t}T00:00`).getDay();
  const mon = addDays(t, dow === 0 ? -6 : 1 - dow);
  const config = applyProgram({ startDate: addDays(mon, -14), restDays: [0], exercises: [] }, 'mine');
  delete config.exercises;
  const { store, root } = setup(today, { config });
  store.actions.select(mon);
  assert.match(root.querySelector('.hcard.run .hc-sub').textContent, /^11:30 회사 러닝머신/);
  assert.equal(root.querySelector('#homeRec').hidden, true);
  store.actions.flushAll();
});

test('오늘: 처음 시작 시트를 ‘나중에’로 닫으면 가려 두었던 ‘내 루틴’ 안내가 바로 보임', () => {
  const { store, root } = setup(today);
  assert.ok(document.querySelector('#obLater'), '기록이 없으면 처음 시작 시트가 열림');
  assert.equal(root.querySelector('#routineNote').hidden, true);
  document.querySelector('#obLater').click();
  assert.equal(root.querySelector('#routineNote').hidden, false);
  store.actions.flushAll();
});

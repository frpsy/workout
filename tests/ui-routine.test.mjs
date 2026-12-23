// 하루 루틴: 시간표 정규화, 지금·다음 할 일, 그날 체크 저장, 하루 탭 화면
import test from 'node:test';
import assert from 'node:assert/strict';
import { addDays, mondayOf, todayStr } from '../js/dates.js';
import { normalizeConfig, normalizeDay, serializeConfig, serializeDay } from '../js/model.js';
import { DEFAULT_ROUTINE, inLabel, isWrapTime, normalizeWrap, ROUTINE_ADDED, ROUTINE_MAX, missedYesterday, normalizeRoutine, normalizeRoutineChecks, nowNext, routineFor, routineStreak, setFor, toMin } from '../js/routine.js';
import { adapter, createStore, tick } from './helpers/ui-env.mjs';
import { mountRoutine } from '../js/ui/routine.js';

test('기본 루틴: 평일·토·일 세 시간표, 시간 순, 기상 06:20·취침 22:50', () => {
  for (const id of ['weekday', 'sat', 'sun']) {
    const list = DEFAULT_ROUTINE[id];
    assert.equal(list[0].t, '06:20');
    assert.equal(list.at(-1).t, '22:50');
    const mins = list.map((v) => toMin(v.t));
    assert.deepEqual(mins, [...mins].sort((a, b) => a - b), `${id}: 시간 순`);
    assert.equal(new Set(list.map((v) => v.id)).size, list.length, `${id}: id가 겹치지 않음`);
    assert.equal(normalizeRoutine({ [id]: list })[id].length, list.length, `${id}: 정규화해도 그대로`);
  }
  assert.equal(setFor('2026-12-14'), 'weekday');
  assert.equal(setFor('2026-12-19'), 'sat');
  assert.equal(setFor('2026-12-20'), 'sun');
});

test('시간표 정규화: 잘못된 시각·빈 이름·겹친 id는 버리고 시간 순으로, 빠진 시간표는 기본값', () => {
  const r = normalizeRoutine({ weekday: [
    { id: 'b', t: '09:00', kind: 'food', title: ' 아침 ' },
    { id: 'a', t: '06:00', kind: '없는종류', title: '기상', note: '물' },
    { id: 'c', t: '25:00', title: '잘못' },
    { id: 'd', t: '10:00', title: '   ' },
    { id: 'b', t: '11:00', title: '겹침' },
  ], added: ROUTINE_ADDED });
  assert.deepEqual(r.weekday.map((v) => v.id), ['a', 'b']);
  assert.equal(r.weekday[0].kind, 'focus', '모르는 종류는 집중으로');
  assert.equal(r.weekday[1].title, '아침');
  assert.deepEqual(r.sat, DEFAULT_ROUTINE.sat);
  assert.equal(normalizeRoutine(null), null);
  assert.equal(normalizeRoutine({}), null, '시간표가 하나도 없으면 기본 루틴');
});

test('설정 저장: 루틴은 바꾼 경우에만 남고, 그날 체크는 하루 기록에', () => {
  const t = '2026-12-14';
  assert.equal('routine' in normalizeConfig({ startDate: t }, t), false);
  const routine = { ...DEFAULT_ROUTINE, weekday: [{ id: 'x', t: '07:00', kind: 'mind', title: '명상' }] };
  const c = normalizeConfig({ startDate: t, routine }, t);
  assert.equal(routineFor(c, t)[0].title, '명상');
  assert.equal(serializeConfig(c).routine.weekday[0].id, 'x');
  assert.deepEqual(normalizeDay({ entries: {}, routine: ['wake', 'wake', 3, 'bad id!'] }).routine, ['wake']);
  assert.equal('routine' in normalizeDay({ entries: {}, routine: [] }), false);
  assert.deepEqual(serializeDay(t, { entries: {}, routine: ['wake'] }).routine, ['wake']);
  assert.deepEqual(normalizeRoutineChecks('x'), []);
});

test('지금·다음 할 일: 시작한 마지막 항목과 아직 시작 전인 첫 항목', () => {
  const items = DEFAULT_ROUTINE.weekday;
  const at = (hm) => nowNext(items, toMin(hm));
  assert.equal(at('05:00').now, null);
  assert.equal(at('05:00').next.id, 'wake');
  assert.equal(at('11:40').now.id, 'workout');
  assert.equal(at('11:40').next.id, 'lunch');
  assert.equal(at('11:40').nextIn, 20);
  assert.equal(at('23:30').now.id, 'sleep');
  assert.equal(at('23:30').next, null);
  assert.equal(inLabel(35), '35분 뒤');
  assert.equal(inLabel(65), '1시간 5분 뒤');
  assert.equal(inLabel(120), '2시간 뒤');
});

function mount(opts = {}, hm = '11:40') {
  document.body.innerHTML = '<div id="routine"></div>';
  const store = createStore(adapter(opts));
  const root = document.getElementById('routine');
  const [h, m] = hm.split(':').map(Number);
  const now = () => { const d = new Date(); d.setHours(h, m, 0, 0); return d; };
  const render = mountRoutine(root, store, { now, undoGuard: 0 }); // 되돌리기 보호 시간은 ui-routine-flow에서 확인
  store.subscribe(render);
  return { store, root };
}

test('하루 탭: 지금 할 일 카드와 오늘 시간표, 누르면 체크하고 하루 기록에 저장', async () => {
  const { store, root } = mount();
  await tick();
  const items = routineFor(store.state.config, todayStr());
  assert.equal(root.querySelectorAll('.rt-item').length, items.length);
  const { now: cur } = nowNext(items, toMin('11:40'));
  assert.equal(root.querySelector('.rt-now .rt-title').textContent, cur.title);
  assert.equal(root.querySelector('.rt-now .rt-acts .btn').textContent, '완료', '카드 버튼 이름은 완료');
  assert.ok(root.querySelector(`.rt-item.now [data-check="${cur.id}"]`), '지금 항목을 목록에서도 표시');
  root.querySelector(`.rt-row[data-check="${items[0].id}"]`).click();
  assert.deepEqual(store.state.days[todayStr()].routine, [items[0].id]);
  await new Promise((r) => setTimeout(r, 10));
  assert.equal(root.querySelector(`.rt-row[data-check="${items[0].id}"]`).getAttribute('aria-pressed'), 'true');
  assert.match(root.querySelector('.rt-count').textContent, new RegExp(`1 / ${items.length}`));
  root.querySelector(`.rt-row[data-check="${items[0].id}"]`).click();
  assert.equal('routine' in store.state.days[todayStr()], false, '다시 누르면 풀림');
});

test('하루 탭: 지금 항목을 했으면 카드는 다음 할 일, 모두 했으면 축하 띠', async () => {
  const t = todayStr();
  const items = routineFor(normalizeConfig(null, t), t);
  const { now: cur, next } = nowNext(items, toMin('11:40'));
  const { root } = mount({ days: { [t]: { entries: {}, routine: [cur.id] } } });
  await tick();
  if (next) assert.equal(root.querySelector('.rt-now .rt-title').textContent, next.title);
  // 다음 할 일도 이미 했으면 건너뛰고 그다음 안 한 일을 보여 줌
  const later = items.filter((v) => toMin(v.t) > toMin('11:40'));
  if (later.length >= 2) {
    const skip = mount({ days: { [t]: { entries: {}, routine: [cur.id, later[0].id] } } });
    await tick();
    assert.equal(skip.root.querySelector('.rt-now .rt-title').textContent, later[1].title);
    assert.match(skip.root.querySelector('.rt-now .rt-label').textContent, /^다음/);
  }
  const all = mount({ days: { [t]: { entries: {}, routine: items.map((v) => v.id) } } });
  await tick();
  assert.match(all.root.querySelector('.rt-now').textContent, /모두 마쳤어요/);
});

test('하루 탭: 루틴 편집 → 항목을 바꿔 저장하면 설정에 남고, 기본 루틴으로 되돌리기는 한 번 더 눌러야 실행', async () => {
  const { store, root } = mount();
  await tick();
  root.querySelector('#rtEdit').click();
  assert.equal(root.querySelector('#rtEditor').hidden, false);
  const title = root.querySelector('.rt-ed input[data-f="title"]');
  title.value = '일어나기';
  title.dispatchEvent(new Event('input', { bubbles: true }));
  root.querySelector('#rtSave').click();
  await tick();
  assert.equal(root.querySelector('#rtEditor').hidden, true);
  const set = setFor(todayStr());
  assert.equal(store.state.config.routine[set][0].title, '일어나기');
  // 빈 이름은 저장하지 않고 알림
  root.querySelector('#rtEdit').click();
  root.querySelector('#rtAdd').click();
  root.querySelector('#rtSave').click();
  assert.equal(root.querySelector('#rtErr').hidden, false);
  assert.match(root.querySelector('#rtErr').textContent, /번째 항목에 시간과 할 일을 입력해 주세요/);
  root.querySelector('#rtReset').click();
  await tick();
  assert.equal(root.querySelector('#rtEditor').hidden, false, '한 번 눌러서는 되돌리지 않음');
  assert.ok('routine' in store.state.config);
  assert.match(root.querySelector('#rtReset').textContent, /한 번 더/);
  root.querySelector('#rtReset').click();
  await tick();
  assert.equal('routine' in store.state.config, false);
});

test('하루 탭: 운동·달리기 항목은 시간표에 남고, 예전 달리기·근력 기록이 있어도 저절로 체크하지 않고 손으로 체크', async () => {
  const t = todayStr();
  const full = { push: { done: true }, pull: { done: true }, squat: { done: true } };
  const { store, root } = mount({ days: { [t]: { entries: full, run: { done: true, sec: 1800 } } } });
  await tick();
  const move = root.querySelector('.rt-item.k-move .rt-row');
  assert.ok(move, '운동 항목은 시간표에 남음');
  assert.equal(move.getAttribute('aria-pressed'), 'false');
  move.click();
  assert.deepEqual(store.state.days[t].routine, ['workout']);
  assert.equal('run' in store.state.days[t], false, '달리기 기록은 읽지 않음');
});

test('하루 탭: 맨 위에 앱 이름, 아래에 이번 주 날마다 루틴을 얼마나 했는지 고리', async () => {
  const t = todayStr();
  const mon = mondayOf(t);
  const days = mon < t ? { [mon]: { entries: {}, routine: ['wake', 'lunch'] } } : {};
  const { root } = mount({ days });
  await tick();
  assert.ok(root.querySelector('.rt-head .brand-symbol'), '첫 화면에도 앱 아이콘과 이름');
  const cells = [...root.querySelectorAll('#rtWeek .rt-day')];
  assert.equal(cells.length, 7);
  assert.equal(cells.filter((c) => c.classList.contains('today')).length, 1);
  const ti = cells.findIndex((c) => c.classList.contains('today'));
  assert.ok(cells.slice(ti + 1).every((c) => c.classList.contains('future')), '앞날은 흐리게');
  if (mon < t) assert.match(cells[0].getAttribute('aria-label'), /^월요일 2\/\d+ 완료$/, '지난날 체크 수');
  root.querySelector('.rt-row').click();
  await new Promise((r) => setTimeout(r, 10));
  assert.match(root.querySelectorAll('#rtWeek .rt-day')[ti].getAttribute('aria-label'), /1\/\d+ 완료$/, '오늘 체크가 바로 고리에');
});

test('아토믹 해빗: 항목마다 신호·함께·2분 버전(선택, 30자), 기본 루틴에도 채워 둠', () => {
  const r = normalizeRoutine({ weekday: [{ id: 'a', t: '06:00', title: '기상', cue: '  물 한 컵 마신 뒤  ', pair: '', mini: 'x'.repeat(40) }] });
  assert.equal(r.weekday[0].cue, '물 한 컵 마신 뒤');
  assert.equal('pair' in r.weekday[0], false, '빈 칸은 저장하지 않음');
  assert.equal(r.weekday[0].mini.length, 30);
  const wake = DEFAULT_ROUTINE.weekday.find((v) => v.id === 'wake');
  assert.ok(wake.cue && wake.mini, '기상에 신호와 2분 버전');
  const work = DEFAULT_ROUTINE.weekday.find((v) => v.id === 'workout');
  assert.match(work.pair, /팟캐스트/);
  assert.match(work.mini, /푸시업 2분/);
});

test('아토믹 해빗: 며칠째 이어 가는지(오늘 안 했으면 어제부터, 없는 요일은 건너뜀)와 어제 거른 일', () => {
  const t = '2026-12-16'; // 수요일
  const c = normalizeConfig({ startDate: '2026-12-01' }, t);
  const days = {
    '2026-12-13': { routine: ['wake'] }, // 일
    '2026-12-14': { routine: ['wake', 'daylight'] }, // 월
    '2026-12-15': { routine: ['wake', 'lunch'] }, // 화: 햇빛은 거름
  };
  assert.equal(routineStreak(c, days, 'wake', t), 3, '오늘 아직 안 했으면 어제까지 센 3일');
  assert.equal(routineStreak(c, { ...days, [t]: { routine: ['wake'] } }, 'wake', t), 4);
  assert.equal(routineStreak(c, days, 'daylight', t), 0, '어제 거르면 끊김');
  // 햇빛은 평일에만 있으므로 주말은 건너뛰고 셈
  const sat = { '2026-12-11': { routine: ['daylight'] }, '2026-12-14': { routine: ['daylight'] } };
  assert.equal(routineStreak(c, sat, 'daylight', '2026-12-15'), 2);
  assert.equal(missedYesterday(c, days, 'daylight', t), true);
  assert.equal(missedYesterday(c, days, 'wake', t), false);
  assert.equal(missedYesterday(c, {}, 'wake', t), false, '어제 루틴을 아예 안 썼으면 안내하지 않음');
});

test('2분 버전 저장: 체크한 항목 안에서만 남음', () => {
  const t = '2026-12-14';
  assert.deepEqual(normalizeDay({ entries: {}, routine: ['wake'], routineMini: ['wake', 'lunch'] }).routineMini, ['wake']);
  assert.equal('routineMini' in serializeDay(t, { entries: {}, routine: ['lunch'], routineMini: ['wake'] }), false);
  assert.deepEqual(serializeDay(t, { entries: {}, routine: ['wake'], routineMini: ['wake'] }).routineMini, ['wake']);
});

test('하루 탭: 지금 카드에 신호·2분 버전, 2분만 하기로 완료하면 며칠째인지 보여 주고, 다시 누르면 풀림', async () => {
  const t = todayStr();
  const days = { [addDays(t, -1)]: { entries: {}, routine: ['wake'] }, [addDays(t, -2)]: { entries: {}, routine: ['wake'] } };
  const { store, root } = mount({ days }, '06:25');
  await tick();
  assert.equal(root.querySelector('.rt-now .rt-title').textContent, '기상·명상');
  assert.match(root.querySelector('.rt-laws').textContent, /신호물 한 컵 마신 뒤 바로/);
  assert.match(root.querySelector('.rt-mini').textContent, /눈 감고 호흡 2분만 해도 돼요/);
  assert.equal(root.querySelector('.rt-now .rt-acts .btn').textContent, '완료', '첫 버튼은 그대로 완료');
  root.querySelector('[data-mini="wake"]').click();
  await new Promise((r) => setTimeout(r, 10));
  assert.deepEqual(store.state.days[t].routine, ['wake']);
  assert.deepEqual(store.state.days[t].routineMini, ['wake']);
  assert.match(root.querySelector('.rt-cheer').textContent, /기상·명상 2분 버전으로 완료 · 3일째 이어 가요/);
  assert.equal(root.querySelector('.rt-item.done .rt-tag').textContent, '2분 버전');
  assert.equal(root.querySelector('.rt-streaks').hidden, false);
  assert.equal(root.querySelector('.rt-streaks li span').textContent, '기상·명상');
  assert.equal(root.querySelector('.rt-streaks li b').textContent, '3일째');
  root.querySelector('.rt-row[data-check="wake"]').click();
  await new Promise((r) => setTimeout(r, 10));
  assert.equal('routine' in store.state.days[t], false);
  assert.equal('routineMini' in store.state.days[t], false, '풀면 2분 버전 표시도 지움');
  assert.equal(root.querySelector('.rt-streaks').hidden, true);
  assert.equal(root.querySelector('.rt-streaks li'), null);
  assert.equal(root.querySelector('.rt-cheer'), null);
});

test('하루 탭: 어제 기록이 없으면 2분 안내에 합쳐 표시하고 정체성 한 줄 유지', async () => {
  const t = todayStr();
  const { root } = mount({ days: { [addDays(t, -1)]: { entries: {}, routine: ['lunch'] } } }, '06:25');
  await tick();
  assert.match(root.querySelector('.rt-twice').textContent, /어제 기록이 없어요.*오늘은 눈 감고 호흡 2분만/);
  assert.ok(root.querySelector('.rt-item:not(.done) .rt-tag.miss'), '목록에도 어제 기록이 없다고 표시');
  assert.match(root.querySelector('.rt-identity').textContent, /나는 매일 몸을 챙기는 사람/);
});

test('하루 탭: 루틴 편집에 신호·함께·2분 버전 칸, 저장하면 남음', async () => {
  const { store, root } = mount();
  await tick();
  root.querySelector('#rtEdit').click();
  const pair = root.querySelector('.rt-ed input[data-f="pair"]');
  assert.ok(pair && root.querySelector('.rt-ed input[data-f="cue"]') && root.querySelector('.rt-ed input[data-f="mini"]'));
  pair.value = '좋아하는 음악';
  pair.dispatchEvent(new Event('input', { bubbles: true }));
  root.querySelector('#rtSave').click();
  await tick();
  assert.equal(store.state.config.routine[setFor(todayStr())][0].pair, '좋아하는 음악');
});

test('매달리기 1분: 기본 루틴 운동 항목 세 곳에 들어가고, 저장해 둔 시간표의 손대지 않은 예전 메모도 바뀜', () => {
  for (const id of ['weekday', 'sat', 'sun']) {
    assert.match(DEFAULT_ROUTINE[id].find((v) => v.id === 'workout').note, /매달리기 1분/, `${id}: 기본 루틴`);
  }
  const saved = normalizeRoutine({
    weekday: [{ id: 'workout', t: '11:30', kind: 'move', title: '운동', note: 'Zone 2 달리기 30분 + 푸시업·풀업·스쿼트', mini: '푸시업 2분' }],
    sat: [{ id: 'workout', t: '07:30', kind: 'move', title: '달리기', note: '40분 천천히' }],
    sun: [{ id: 'workout', t: '08:00', kind: 'move', title: '회복', note: '경사 걷기·스트레칭' }],
  });
  assert.match(saved.weekday[0].note, /매달리기 1분/, '예전 기본 메모는 새 메모로');
  assert.equal(saved.weekday[0].mini, '푸시업 2분', '다른 칸은 그대로');
  assert.equal(saved.sat[0].note, '40분 천천히', '사용자가 고친 메모는 그대로');
  assert.equal(saved.sat[0].t, '07:30');
  assert.match(saved.sun[0].note, /매달리기 1분/);
  const other = normalizeRoutine({ weekday: [{ id: 'x', t: '11:30', title: '운동', note: 'Zone 2 달리기 30분 + 푸시업·풀업·스쿼트' }] });
  assert.equal(other.weekday[0].note, 'Zone 2 달리기 30분 + 푸시업·풀업·스쿼트', '다른 id의 항목은 건드리지 않음');
});

test('밤 8시 30분 맨몸운동 10분: 세 시간표에 들어가고, 저장해 둔 시간표에도 한 번만 넣음', () => {
  for (const id of ['weekday', 'sat', 'sun']) {
    const v = DEFAULT_ROUTINE[id].find((d) => d.id === 'bodyweight');
    assert.equal(v.t, '20:30', `${id}: 20:30`);
    assert.equal(v.kind, 'move');
    assert.match(v.note, /10분/);
  }
  // 맨몸운동이 생기기 전에 저장한 시간표: 시간 순 자리에 넣음
  const old = { weekday: DEFAULT_ROUTINE.weekday.filter((v) => v.id !== 'bodyweight') };
  const r = normalizeRoutine(old);
  const ids = r.weekday.map((v) => v.id);
  assert.equal(ids.indexOf('bodyweight'), ids.indexOf('dinner') + 1, '저녁 뒤, 조명 낮추기 앞');
  assert.deepEqual(r.added, ROUTINE_ADDED, '넣었다고 적어 둠');
  // 넣은 뒤 사용자가 지우고 저장하면 다시 살리지 않음
  const del = normalizeRoutine({ ...r, weekday: r.weekday.filter((v) => v.id !== 'bodyweight') });
  assert.equal(del.weekday.some((v) => v.id === 'bodyweight'), false);
  // 시각·메모를 고친 항목은 그대로
  const moved = normalizeRoutine({ weekday: [{ id: 'bodyweight', t: '19:30', kind: 'move', title: '홈트' }] });
  assert.deepEqual(moved.weekday.map((v) => [v.t, v.title]), [['19:30', '홈트']]);
  // 항목이 가득 찬 시간표에는 넣지 않음(다른 항목이 밀려나지 않게)
  const full = Array.from({ length: ROUTINE_MAX }, (_, i) => ({ id: `x${i}`, t: '07:00', kind: 'focus', title: `할 일 ${i}` }));
  assert.equal(normalizeRoutine({ weekday: full }).weekday.length, ROUTINE_MAX);
  assert.equal(normalizeRoutine({ weekday: full }).weekday.some((v) => v.id === 'bodyweight'), false);
});

test('루틴 편집: 기본 루틴에서 맨몸운동을 지우고 저장하면 다시 나타나지 않음', async () => {
  const { root, store } = mount();
  await tick();
  root.querySelector('#rtEdit').click();
  const rows = [...root.querySelectorAll('.rt-ed')];
  const set = setFor(store.state.today);
  const i = DEFAULT_ROUTINE[set].findIndex((v) => v.id === 'bodyweight');
  rows[i].querySelector('[data-del]').click();
  root.querySelector('#rtSave').click();
  await tick();
  assert.equal(store.state.config.routine[set].some((v) => v.id === 'bodyweight'), false);
  const again = normalizeConfig(serializeConfig(store.state.config), store.state.today);
  assert.equal(again.routine[set].some((v) => v.id === 'bodyweight'), false, '다시 불러와도 없음');
});

test('평일 11:30 운동 메모: Zone 2·맨몸운동·매달리기 한 줄, 저장해 둔 예전 기본 메모도 바뀜', () => {
  const now = DEFAULT_ROUTINE.weekday.find((v) => v.id === 'workout').note;
  assert.equal(now, 'Zone 2 30분 + 맨몸운동 + 매달리기 1분');
  for (const note of ['Zone 2 달리기 30분 + 푸시업·풀업·스쿼트 + 매달리기 1분', 'Zone 2 달리기 30분 + 푸시업·풀업·스쿼트']) {
    const r = normalizeRoutine({ weekday: [{ id: 'workout', t: '11:30', kind: 'move', title: '운동', note }] });
    assert.equal(r.weekday[0].note, now, note);
  }
  const mine = normalizeRoutine({ weekday: [{ id: 'workout', t: '11:30', kind: 'move', title: '운동', note: '회사 헬스장' }] });
  assert.equal(mine.weekday[0].note, '회사 헬스장', '고친 메모는 그대로');
});

test('하루 마무리: 밤 20:30~자정에만, 고른 값은 그날 기록(day.wrap)에 남고 잘못된 값은 버림', () => {
  assert.equal(isWrapTime(toMin('20:29')), false);
  assert.equal(isWrapTime(toMin('20:30')), true);
  assert.equal(isWrapTime(toMin('23:59')), true);
  assert.equal(isWrapTime(toMin('00:10')), false);
  assert.equal(normalizeWrap('both'), 'both');
  assert.equal(normalizeWrap('nope'), null);
  assert.equal(normalizeDay({ entries: {}, wrap: 'rest' }).wrap, 'rest');
  assert.equal('wrap' in normalizeDay({ entries: {}, wrap: 'x' }), false);
  assert.equal(serializeDay('2026-12-14', { entries: {}, wrap: 'move' }).wrap, 'move');
  assert.equal('wrap' in normalizeDay({ wrap: { done: true } }).entries, false, '운동 종목 id로 읽지 않음');
});

test('하루 탭: 밤에는 하루 마무리 카드, 고르면 저장하고 한 줄로 접힘, 바꾸기로 다시 고름', async () => {
  const day = mount({}, '11:40');
  await tick();
  assert.equal(day.root.querySelector('#rtWrap').hidden, true, '낮에는 숨김');

  const { store, root } = mount({}, '21:10');
  await tick();
  const card = root.querySelector('#rtWrap');
  assert.equal(card.hidden, false);
  assert.equal(root.querySelector('#rtQuote'), null, '하루 탭에는 명언 카드 없음');
  assert.equal(card.previousElementSibling.id, 'rtNow', '저녁에도 지금 할 일을 먼저 표시');
  assert.deepEqual([...card.querySelectorAll('[data-wrap]')].map((b) => b.textContent), ['운동 + 명상', '운동만', '쉬었어요']);
  assert.match(card.querySelector('.rt-wrap-left').textContent, /남은 저녁 루틴 \d+개/);
  assert.equal(card.querySelector('.rt-wrap-tip'), null);

  card.querySelector('[data-wrap="move"]').click();
  assert.equal(store.state.days[todayStr()].wrap, 'move');
  assert.equal('routine' in store.state.days[todayStr()], false, '루틴 항목은 저절로 체크하지 않음');
  await tick();
  assert.equal(card.querySelectorAll('[data-wrap]').length, 0, '고르면 버튼을 접음');
  assert.match(card.querySelector('.rt-wrap-done').textContent, /운동만 했어요/);

  card.querySelector('[data-wrap-again]').click();
  assert.equal(card.querySelector('[data-wrap="move"]').getAttribute('aria-pressed'), 'true', '고른 것을 표시하고 다시 고르게');
  card.querySelector('[data-wrap="both"]').click();
  assert.equal(store.state.days[todayStr()].wrap, 'both');
  await tick();
  assert.match(card.querySelector('.rt-wrap-done').textContent, /운동하고 명상도 했어요/);
});

test('하루 마무리: 운동 뒤에도 마무리 선택 가능, 저녁 루틴을 다 했으면 그렇게 알려 줌', async () => {
  const t = todayStr();
  const items = routineFor(normalizeConfig(null, t), t);
  const moved = mount({ days: { [t]: { entries: {}, routine: items.filter((v) => v.kind === 'move').map((v) => v.id) } } }, '21:10');
  await tick();
  assert.equal(moved.root.querySelectorAll('#rtWrap [data-wrap]').length, 3);
  const evening = items.filter((v) => toMin(v.t) >= toMin('20:30')).map((v) => v.id);
  const all = mount({ days: { [t]: { entries: {}, routine: evening } } }, '23:00');
  await tick();
  assert.equal(all.root.querySelector('.rt-wrap-left').textContent, '저녁 루틴을 다 했어요');
});

test('남은 일만 보기에서도 전체 진행률을 유지하고 완료한 항목을 다시 볼 수 있음', async () => {
  const { root, store } = mount();
  await tick();
  const filter = root.querySelector('#rtFilter');
  const total = root.querySelectorAll('.rt-item').length;
  assert.equal(filter.getAttribute('aria-pressed'), 'false');
  filter.click();
  root.querySelector('.rt-row').click();
  assert.equal(root.querySelectorAll('.rt-item:not([hidden])').length, total - 1);
  assert.equal(root.querySelector('.rt-count b').textContent, '1');
  filter.click();
  assert.equal(root.querySelector('.done.rt-item').hidden, false);
  store.actions.flushAll();
});

test('오래 지난 점심은 아직 안 한 일로 표시하고 저녁 30분 전부터는 저녁을 안내한다', async () => {
  const early = mount({}, '17:29');
  await tick();
  assert.match(early.root.querySelector('.rt-label').textContent, /^아직 안 한 일/);
  assert.equal(early.root.querySelector('.rt-title').textContent, '점심');
  const { root } = mount({}, '17:30');
  await tick();
  assert.match(root.querySelector('.rt-label').textContent, /^다음.*30분 뒤/);
  assert.equal(root.querySelector('.rt-title').textContent, '저녁');
  assert.ok(root.querySelector('.rt-item.now [data-check="dinner"]'));
  assert.equal(root.querySelector('.rt-row[data-check="lunch"]').getAttribute('aria-pressed'), 'false');
});

test('남은 일만 볼 때도 카드에서 2분 완료를 바로 취소하면 목록과 진행률이 복원된다', async () => {
  const { root } = mount({}, '06:25');
  await tick();
  root.querySelector('#rtFilter').click();
  root.querySelector('[data-mini="wake"]').click();
  await tick();
  assert.equal(root.querySelector('.rt-item.done').hidden, true);
  root.querySelector('.rt-undo').click();
  await tick();
  assert.equal(root.querySelector('.rt-count b').textContent, '0');
  assert.equal(root.querySelector('.rt-row[data-check="wake"]').closest('li').hidden, false);
  assert.equal(root.querySelector('.rt-undo'), null);
});

test('저녁 카드에는 오늘 일정만 두고 어제 미기록은 시간표에 표시한다', async () => {
  const days = { [addDays(todayStr(), -1)]: { entries: {}, routine: ['lunch'] } };
  const { root } = mount({ days }, '18:07');
  await tick();
  const card = root.querySelector('#rtNow');
  assert.equal(card.querySelector('.rt-summary .rt-title').textContent, '저녁');
  assert.ok(card.querySelector('.rt-summary [data-check="dinner"]'));
  assert.doesNotMatch(card.textContent, /어제/);
  assert.match(card.querySelector('.rt-after').textContent, /20:30 맨몸운동.*2시간 23분 뒤/);
  assert.ok(root.querySelector('.rt-row[data-check="dinner"] .miss'));
});

test('저녁 운동은 이동과 2분 완료를 구분하고 첫 진입에 완료한 항목까지 표시한다', async () => {
  const days = { [todayStr()]: { entries: {}, routine: ['wake', 'dinner'] } };
  const { root } = mount({ days }, '20:46');
  await tick();
  assert.equal(root.querySelector('.rt-row[data-check="wake"]').closest('li').hidden, false);
  assert.equal(root.querySelector('#rtEarlier').hidden, true);
  assert.equal(root.querySelector('.rt-count b').textContent, '2');
  assert.match(root.querySelector('.rt-options [data-goto="today"]').textContent, /운동 탭 열기/);
  assert.match(root.querySelector('.rt-options [data-mini="bodyweight"]').textContent, /스쿼트 2분 완료/);
  assert.equal(root.querySelector('.rt-mini'), null);
  root.querySelector('#rtFilter').click();
  assert.equal(root.querySelectorAll('.rt-item[hidden]').length, 2);
});

test('주간 탐색에서 지난날 체크·취소는 그날에만 적용되고 오늘로 돌아오면 전체 표시', () => {
  const t = todayStr();
  const last = addDays(t, -7);
  const { root, store } = mount({ days: { [t]: { routine: ['lunch'] } } }, '21:10');
  root.querySelector('[data-week="-1"]').click();
  assert.equal(root.querySelector('#rtWeek [aria-pressed=true]').dataset.rtDate, last);
  assert.equal(root.querySelector('#rtWrap').hidden, true);
  assert.equal(root.querySelector('#rtFilter').getAttribute('aria-pressed'), 'false');
  const date = addDays(mondayOf(last), 1);
  root.querySelector(`[data-rt-date="${date}"]`).click();
  root.querySelector('.rt-row[data-check="wake"]').click();
  assert.deepEqual(store.state.days[date].routine, ['wake']);
  assert.deepEqual(store.state.days[t].routine, ['lunch']);
  assert.equal(store.state.selected, t);
  assert.equal(root.querySelector('#rtWeek [aria-pressed=true] .rt-ring').style.getPropertyValue('--p'), '8');
  root.querySelector('[data-undo="wake"]').click();
  assert.equal(store.state.days[date].routine, undefined);
  root.querySelector('#rtToday').click();
  assert.equal(root.querySelector('#rtWrap').hidden, false);
  assert.equal(root.querySelector('#rtFilter').getAttribute('aria-pressed'), 'false');
  assert.equal(root.querySelector('.rt-count b').textContent, '1');
});

test('다음 주 시간표는 읽기 전용이며 편집기는 고른 날짜의 요일로 시작', () => {
  const { root, store } = mount({}, '21:10');
  root.querySelector('[data-week="1"]').click();
  const sun = addDays(mondayOf(todayStr()), 13);
  root.querySelector(`[data-rt-date="${sun}"]`).click();
  assert.match(root.querySelector('#rtNow').textContent, /미리보기/);
  assert.equal(root.querySelectorAll('.rt-row:disabled').length, DEFAULT_ROUTINE.sun.length);
  assert.equal(root.querySelectorAll('[data-check], [data-mini], [data-wrap]').length, 0);
  root.querySelector('.rt-row').click();
  assert.equal(store.state.days[sun], undefined);
  root.querySelector('#rtEdit').click();
  assert.equal(root.querySelector('#rtSets :checked').value, 'sun');
  root.querySelector('#rtCancel').click();
  assert.equal(root.querySelector('#rtWeek [aria-pressed=true]').dataset.rtDate, sun);
});

test('지난 일정은 미완료 수만 표시하고 펼침을 유지하며 전체 보기로 바꾸면 시간순으로 합침', () => {
  const { root } = mount({}, '18:12');
  const items = routineFor({}, todayStr());
  const count = items.findIndex((v) => v.id === 'dinner');
  root.querySelector('#rtFilter').click();
  const earlier = root.querySelector('#rtEarlier');
  assert.equal(root.querySelector('#rtPast').hidden, true);
  assert.equal(earlier.querySelector('b').textContent, count + '개');
  assert.equal(root.querySelector('#rtAgenda .rt-row').dataset.check, 'dinner');
  earlier.click();
  root.querySelector('#rtPast .rt-row').click();
  assert.equal(root.querySelector('#rtPast').hidden, false);
  assert.equal(earlier.querySelector('b').textContent, (count - 1) + '개');
  root.querySelector('#rtFilter').click();
  assert.equal(earlier.hidden, true);
  assert.deepEqual([...root.querySelectorAll('#rtAgenda .rt-row')].map((v) => v.dataset.check), items.map((v) => v.id));
});

test('편집 중 복제한 항목은 별개이며 삭제를 다른 요일에서 취소해도 원래 자리에 복구', () => {
  const { root, store } = mount();
  const set = setFor(todayStr());
  root.querySelector('#rtEdit').click();
  root.querySelector('[data-copy="0"]').click();
  const copy = root.querySelector('.rt-ed:nth-child(2) [data-f="title"]');
  assert.equal(document.activeElement, copy);
  copy.value = '<독서>';
  copy.dispatchEvent(new Event('input', { bubbles: true }));
  assert.equal(root.querySelector('.rt-ed:nth-child(2) summary b').textContent, '<독서>');
  root.querySelector('[data-del="1"]').click();
  root.querySelector('#rtSets input:not(:checked)').click();
  root.querySelector('#rtRestore').click();
  assert.equal(root.querySelector('#rtSets input:checked').value, set);
  root.querySelector('#rtSave').click();
  const [first, second] = store.state.config.routine[set];
  assert.notEqual(first.id, second.id);
  assert.equal(second.title, '<독서>');
  assert.equal(second.mini, first.mini);
  assert.equal(first.title, '기상·명상');
});

test('비어 있는 필드로 저장하면 해당 시간표를 열고 잘못된 입력에 초점을 맞춤', () => {
  const { root, store } = mount();
  root.querySelector('#rtEdit').click();
  root.querySelector('#rtAdd').click();
  root.querySelector('#rtSets input:not(:checked)').click();
  root.querySelector('#rtSave').click();
  assert.equal(root.querySelector('#rtSets :checked').value, setFor(todayStr()));
  assert.equal(document.activeElement, root.querySelector('.rt-ed:last-child details[open] [aria-invalid]'));
  root.querySelector('#rtCancel').click();
  assert.equal(store.state.config.routine, undefined);
});

// 하루 탭: 오늘 시간표를 시간 순으로 보여 주고, 지금 할 일과 다음 할 일을 맨 위에 크게 둡니다.
// 항목을 누르면 완료로 표시하고(다시 누르면 풀림), ‘루틴 편집’으로 평일·토·일 시간표를 바로 고칩니다.

import { addDays, DOW, dowName, labelMD, mondayOf } from '../dates.js';
import { EV, emit } from '../events.js';
import {
  DEFAULT_ROUTINE, inLabel, newRoutineId, normalizeRoutineChecks, normalizeRoutineItem, nowNext,
  ROUTINE_KINDS, ROUTINE_MAX, ROUTINE_NOTE_MAX, ROUTINE_SETS, ROUTINE_TITLE_MAX, routineFor, setFor, toMin,
} from '../routine.js';
import { $, esc, haptic } from './dom.js';
import { icon } from './icon.js';

const TICK_MS = 30_000; // 지금·다음 할 일을 다시 계산하는 간격
const minutesNow = (d = new Date()) => d.getHours() * 60 + d.getMinutes();
const clone = (v) => JSON.parse(JSON.stringify(v));

export function mountRoutine(root, store, { now = () => new Date() } = {}) {
  const { actions } = store;
  let editing = null; // 고치는 중인 시간표 { sets: {weekday,sat,sun}, set: 'weekday' }
  let lastKey = '';

  root.innerHTML = `
    <header class="rt-head">
      <div class="brandline">
        <img class="brand-symbol" src="icons/icon-192.png" width="32" height="32" alt="">
        <svg class="brand-name" role="img" aria-label="Repday"><use href="#wordmark"/></svg>
      </div>
      <h1 class="page-title" id="routineTitle">오늘 하루</h1>
      <p class="rt-date" id="rtDate"></p>
    </header>
    <section class="rt-now" id="rtNow" aria-live="polite"></section>
    <div class="rt-progress" id="rtProgress"></div>
    <ol class="rt-list" id="rtList" aria-label="오늘 시간표"></ol>
    <section class="rt-week" aria-labelledby="rtWeekH">
      <h2 class="rt-week-h" id="rtWeekH">이번 주 루틴</h2>
      <ol class="rt-days" id="rtWeek"></ol>
    </section>
    <button type="button" class="btn ghost sm rt-editbtn" id="rtEdit">${icon('edit', 18)}루틴 편집</button>
    <section class="rt-editor" id="rtEditor" hidden aria-labelledby="rtEdH">
      <h2 class="sgh" id="rtEdH">루틴 편집</h2>
      <div class="modes three" role="radiogroup" aria-label="편집할 시간표" id="rtSets">
        ${ROUTINE_SETS.map((s) => `<label class="seg"><input type="radio" name="rtSet" value="${s.id}"><span>${s.label}</span></label>`).join('')}
      </div>
      <ol class="rt-edlist" id="rtEdList"></ol>
      <button type="button" class="btn ghost sm" id="rtAdd">항목 추가</button>
      <p class="errors" id="rtErr" role="alert" hidden></p>
      <div class="btnrow">
        <button type="button" class="btn" id="rtSave">저장</button>
        <button type="button" class="btn ghost" id="rtCancel">취소</button>
        <button type="button" class="link" id="rtReset">기본 루틴으로 되돌리기</button>
      </div>
    </section>
  `;

  const listEl = $('#rtList', root);
  const nowEl = $('#rtNow', root);

  /* ---------- 보기 ---------- */

  /** 그날 시간표와 ‘했음’ 판정. 운동·달리기 항목도 다른 항목처럼 손으로 체크(달리기는 애플워치로 기록) */
  function dayStatus(date) {
    const { state } = store;
    const items = routineFor(state.config, date);
    const checks = new Set(normalizeRoutineChecks(state.days[date]?.routine));
    const isDone = (v) => checks.has(v.id);
    return { items, checks, isDone, done: items.filter(isDone).length };
  }

  /** 이번 주(월~일) 날마다 루틴을 얼마나 했는지 작은 고리로. 오늘은 테두리, 앞날은 흐리게 */
  function paintWeek(today) {
    const mon = mondayOf(today);
    $('#rtWeek', root).innerHTML = Array.from({ length: 7 }, (_, i) => {
      const date = addDays(mon, i);
      const future = date > today;
      const { items, done } = dayStatus(date);
      const pct = items.length && !future ? Math.round((done / items.length) * 100) : 0;
      const say = future ? '아직' : `${done}/${items.length} 완료`;
      const cls = ['rt-day', date === today ? 'today' : '', future ? 'future' : '', !future && items.length && done === items.length ? 'full' : ''].filter(Boolean).join(' ');
      return `<li class="${cls}" aria-label="${DOW[(i + 1) % 7]}요일 ${say}">
        <span class="rt-ring" style="--p:${pct}" aria-hidden="true"><b>${future ? '' : done}</b></span>
        <span class="rt-dow" aria-hidden="true">${DOW[(i + 1) % 7]}</span>
      </li>`;
    }).join('');
  }

  function paint() {
    const { state } = store;
    const date = state.today;
    const { items, checks, isDone } = dayStatus(date);
    const mins = minutesNow(now());
    const { now: cur } = nowNext(items, mins);
    const doneCount = items.filter(isDone).length;
    const key = JSON.stringify([date, mins, state.configRev, [...checks], items.length, Array.from({ length: 7 }, (_, i) => state.days[addDays(mondayOf(date), i)] ?? 0)]);
    if (key === lastKey) return;
    lastKey = key;
    paintWeek(date);

    $('#rtDate', root).textContent = `${labelMD(date)} ${dowName(date)}요일 · ${ROUTINE_SETS.find((s) => s.id === setFor(date)).label} 루틴`;

    // 지금 카드: 지금 할 일(아직 안 했으면) → 다음 할 일. 다 했으면 축하 띠
    if (items.length && doneCount === items.length) {
      nowEl.className = 'rt-now all';
      nowEl.innerHTML = `<p class="rt-all">${icon('check', 20)}오늘 루틴을 모두 마쳤어요</p>`;
    } else {
      // 이미 한 일은 건너뜀: 지금 할 일 → 아직 안 한 다음 할 일 → 시간이 지났지만 안 한 일
      const undone = items.filter((v) => !isDone(v));
      const ahead = undone.find((v) => toMin(v.t) > mins);
      let focus = null;
      let label = '';
      let when = '';
      if (cur && !isDone(cur)) [focus, label] = [cur, '지금'];
      else if (ahead) [focus, label, when] = [ahead, '다음', ` · ${inLabel(toMin(ahead.t) - mins)}`];
      else if (undone.length) [focus, label] = [undone.at(-1), '아직 안 한 일'];
      const after = focus === cur && ahead ? `<p class="rt-after">다음 <b>${esc(ahead.t)}</b> ${esc(ahead.title)} · ${inLabel(toMin(ahead.t) - mins)}</p>` : '';
      nowEl.className = `rt-now k-${focus ? focus.kind : 'rest'}`;
      nowEl.innerHTML = focus ? `
        <p class="rt-label">${label} <span class="rt-when">${esc(focus.t)}${when}</span></p>
        <p class="rt-title">${esc(focus.title)}</p>
        ${focus.note ? `<p class="rt-note">${esc(focus.note)}</p>` : ''}
        <div class="rt-acts">
          <button type="button" class="btn" data-check="${esc(focus.id)}" aria-label="${esc(focus.title)} 완료">${icon('check', 18)}완료</button>
          ${focus.kind === 'move' ? '<button type="button" class="btn ghost" data-goto="today">운동하러 가기</button>' : ''}
        </div>
        ${after}` : '<p class="rt-note">오늘 할 일이 없어요. 아래 ‘루틴 편집’에서 추가해 보세요.</p>';
    }

    const pct = items.length ? Math.round((doneCount / items.length) * 100) : 0;
    $('#rtProgress', root).innerHTML = `
      <span class="rt-count"><b>${doneCount}</b> / ${items.length} 완료</span>
      <span class="rt-bar" role="progressbar" aria-label="오늘 루틴 진행" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${pct}"><i style="width:${pct}%"></i></span>`;

    listEl.innerHTML = items.map((v) => {
      const done = isDone(v);
      const past = !done && v !== cur && toMin(v.t) < mins; // 지나간 채 안 한 항목은 흐리게
      const cls = ['rt-item', `k-${v.kind}`, done ? 'done' : '', v === cur ? 'now' : '', past ? 'past' : ''].filter(Boolean).join(' ');
      return `<li class="${cls}">
        <button type="button" class="rt-row" data-check="${esc(v.id)}" aria-pressed="${done}">
          <span class="rt-time">${esc(v.t)}</span>
          <span class="rt-dot" aria-hidden="true"></span>
          <span class="rt-body"><b>${esc(v.title)}</b>${v.note ? `<small>${esc(v.note)}</small>` : ''}</span>
          <span class="rt-mark" aria-hidden="true">${done ? icon('check', 18) : ''}</span>
          <span class="sr">${ROUTINE_KINDS[v.kind]}${done ? ', 완료' : ''}</span>
        </button>
      </li>`;
    }).join('');
  }

  root.addEventListener('click', (ev) => {
    const go = ev.target.closest('[data-goto]');
    if (go) return emit(EV.gotoTab, go.dataset.goto);
    const b = ev.target.closest('[data-check]');
    if (!b || !root.contains(b)) return;
    haptic();
    actions.toggleRoutine(b.dataset.check);
  });

  /* ---------- 고치기 ---------- */

  const edEl = $('#rtEditor', root);
  const edList = $('#rtEdList', root);
  const errEl = $('#rtErr', root);
  const kindOptions = (sel) => Object.entries(ROUTINE_KINDS).map(([k, l]) => `<option value="${k}"${k === sel ? ' selected' : ''}>${l}</option>`).join('');

  function paintEditor() {
    const list = editing.sets[editing.set];
    root.querySelectorAll('input[name="rtSet"]').forEach((r) => (r.checked = r.value === editing.set));
    edList.innerHTML = list.map((v, i) => `
      <li class="rt-ed" data-i="${i}">
        <input type="time" data-f="t" value="${esc(v.t)}" aria-label="시간" required>
        <select data-f="kind" aria-label="종류">${kindOptions(v.kind)}</select>
        <button type="button" class="icon danger" data-del="${i}" aria-label="${esc(v.title || '항목')} 삭제">삭제</button>
        <input type="text" data-f="title" value="${esc(v.title)}" maxlength="${ROUTINE_TITLE_MAX}" placeholder="할 일" aria-label="할 일">
        <input type="text" data-f="note" value="${esc(v.note || '')}" maxlength="${ROUTINE_NOTE_MAX}" placeholder="메모(선택)" aria-label="메모">
      </li>`).join('');
    $('#rtAdd', root).disabled = list.length >= ROUTINE_MAX;
  }

  function openEditor() {
    const cfg = store.state.config.routine || DEFAULT_ROUTINE;
    editing = { sets: clone(cfg), set: setFor(store.state.today) };
    errEl.hidden = true;
    edEl.hidden = false;
    $('#rtEdit', root).hidden = true;
    paintEditor();
    edEl.scrollIntoView({ block: 'start', behavior: 'smooth' });
  }
  function closeEditor() {
    disarmReset();
    editing = null;
    edEl.hidden = true;
    $('#rtEdit', root).hidden = false;
  }

  $('#rtEdit', root).addEventListener('click', openEditor);
  $('#rtCancel', root).addEventListener('click', closeEditor);
  $('#rtSets', root).addEventListener('change', (ev) => {
    if (!editing || ev.target.name !== 'rtSet') return;
    editing.set = ev.target.value;
    paintEditor();
  });
  edList.addEventListener('input', (ev) => {
    const row = ev.target.closest('.rt-ed');
    const f = ev.target.dataset.f;
    if (!editing || !row || !f) return;
    editing.sets[editing.set][Number(row.dataset.i)][f] = ev.target.value;
  });
  edList.addEventListener('click', (ev) => {
    const del = ev.target.closest('[data-del]');
    if (!editing || !del) return;
    editing.sets[editing.set].splice(Number(del.dataset.del), 1);
    paintEditor();
  });
  $('#rtAdd', root).addEventListener('click', () => {
    const list = editing.sets[editing.set];
    if (list.length >= ROUTINE_MAX) return;
    const ids = new Set(Object.values(editing.sets).flat().map((v) => v.id));
    list.push({ id: newRoutineId(ids), t: list.at(-1)?.t || '12:00', kind: 'focus', title: '', note: '' });
    paintEditor();
    edList.querySelector('.rt-ed:last-child input[data-f="title"]')?.focus();
  });
  $('#rtSave', root).addEventListener('click', () => {
    const errors = [];
    for (const { id, label } of ROUTINE_SETS) {
      editing.sets[id].forEach((v, i) => {
        if (!normalizeRoutineItem(v)) errors.push(`${label} ${i + 1}번째 항목에 시간과 할 일을 입력해 주세요.`);
      });
    }
    if (errors.length) {
      errEl.textContent = errors.slice(0, 3).join(' ');
      errEl.hidden = false;
      return;
    }
    actions.saveRoutine(editing.sets).catch(() => {}); // 실패는 저장 상태 문구로 알림
    closeEditor();
  });
  // 기본 루틴으로 되돌리기: 고친 시간표가 모두 사라지므로 3초 안에 한 번 더 눌러야 실행
  const resetBtn = $('#rtReset', root);
  const RESET_LABEL = resetBtn.textContent;
  let resetTimer;
  const disarmReset = () => {
    clearTimeout(resetTimer);
    resetBtn.classList.remove('armed');
    resetBtn.textContent = RESET_LABEL;
  };
  resetBtn.addEventListener('click', () => {
    if (!resetBtn.classList.contains('armed')) {
      resetBtn.classList.add('armed');
      resetBtn.textContent = '한 번 더 누르면 되돌려요';
      resetTimer = setTimeout(disarmReset, 3000);
      return;
    }
    disarmReset();
    actions.saveRoutine(null).catch(() => {});
    closeEditor();
  });

  // 시각이 흐르면 지금·다음 할 일이 바뀌므로 가끔 다시 그림
  setInterval(() => store.state.ready && paint(), TICK_MS);

  return (state) => {
    if (!state.ready) return;
    paint();
  };
}

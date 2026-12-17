// 하루 탭: 오늘 시간표를 시간 순으로 보여 주고, 지금 할 일과 다음 할 일을 맨 위에 크게 둡니다.
// 항목을 누르면 완료로 표시하고(다시 누르면 풀림), ‘루틴 편집’으로 평일·토·일 시간표를 바로 고칩니다.
// 아토믹 해빗 네 법칙: 지금 카드에 습관 쌓기 신호(분명하게)·함께 할 즐거움(매력적으로)·2분 버전 버튼(쉽게),
// 완료하면 며칠째 이어 가는지(만족스럽게), 어제 거른 일에는 ‘두 번 연속 거르지 않기’ 안내를 붙입니다.
// 밤(20:30~자정)에는 ‘지금’ 카드 아래에 낮은 ‘하루 마무리’ 카드를 띄워, 세 버튼 중 하나로 오늘을 돌아보게 합니다.

import { addDays, DOW, dowName, labelMD, mondayOf } from '../dates.js';
import { EV, emit } from '../events.js';
import {
  DEFAULT_ROUTINE, inLabel, isWrapTime, missedYesterday, newRoutineId, normalizeRoutineChecks, normalizeRoutineItem, normalizeRoutineMini, nowNext,
  ROUTINE_ADDED, ROUTINE_EXTRA_MAX, ROUTINE_EXTRAS, ROUTINE_KINDS, ROUTINE_MAX, ROUTINE_NOTE_MAX, ROUTINE_SETS, ROUTINE_TITLE_MAX, routineFor, routineStreak, setFor, toMin,
  normalizeWrap, WRAP_CHOICES, WRAP_FROM,
} from '../routine.js';
import { $, esc, haptic } from './dom.js';
import { icon } from './icon.js';

// 종료 시간이 없는 일정은 90분이 지나면 미확인으로 두고, 30분 이내의 다음 일정을 우선 안내합니다.
const RECENT_MIN = 90;
const UPCOMING_MIN = 30;
const TICK_MS = 30_000; // 지금·다음 할 일을 다시 계산하는 간격
const CHEER_MS = 60_000; // 완료한 뒤 ‘며칠째 이어 가요’를 보여 주는 시간
const minutesNow = (d = new Date()) => d.getHours() * 60 + d.getMinutes();
const clone = (v) => JSON.parse(JSON.stringify(v));

export function mountRoutine(root, store, { now = () => new Date() } = {}) {
  const { actions } = store;
  let editing = null; // 고치는 중인 시간표 { sets: {weekday,sat,sun}, set: 'weekday' }
  let lastKey = '';
  let cheer = null; // 방금 완료한 항목 { id, until }
  let rewrap = false; // 하루 마무리를 다시 고르는 중

  root.innerHTML = `
    <header class="rt-head">
      <div class="brandline">
        <img class="brand-symbol" src="icons/icon-192.png" width="32" height="32" alt="">
        <svg class="brand-name" role="img" aria-label="Dayflow"><use href="#wordmark"/></svg>
      </div>
      <p class="rt-date" id="rtDate"></p>
    </header>
    <section class="rt-now" id="rtNow" aria-live="polite"></section>
    <section class="rt-wrap" id="rtWrap" aria-label="하루 마무리" hidden></section>
    <div class="rt-progress">
      <div id="rtProgress"></div>
      <button type="button" id="rtFilter" aria-controls="rtList" aria-pressed="false">남은 일만</button>
    </div>
    <ol class="rt-list" id="rtList" aria-label="오늘 시간표"></ol>
    <details class="rt-streaks" hidden>
      <summary>연속 기록</summary>
      <ul></ul>
    </details>
    <section class="rt-week" aria-labelledby="rtWeekH">
      <h2 class="rt-week-h" id="rtWeekH">이번 주 루틴</h2>
      <ol class="rt-days" id="rtWeek"></ol>
      <p class="rt-identity">체크 하나하나가 ‘나는 매일 몸을 챙기는 사람’이라는 한 표예요.</p>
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
  const filter = $('#rtFilter', root);
  function filterList() {
    const remaining = filter.getAttribute('aria-pressed') === 'true';
    for (const row of listEl.children) row.hidden = remaining && row.classList.contains('done');
    listEl.hidden = !listEl.querySelector('li:not([hidden])');
  }
  filter.addEventListener('click', () => {
    filter.setAttribute('aria-pressed', String(filter.getAttribute('aria-pressed') !== 'true'));
    filterList();
  });
  const nowEl = $('#rtNow', root);

  /* ---------- 보기 ---------- */

  /** 그날 시간표와 ‘했음’ 판정. 운동·달리기 항목도 다른 항목처럼 손으로 체크(달리기는 애플워치로 기록) */
  function dayStatus(date) {
    const { state } = store;
    const items = routineFor(state.config, date);
    const checks = new Set(normalizeRoutineChecks(state.days[date]?.routine));
    const minis = new Set(normalizeRoutineMini(state.days[date]?.routineMini, [...checks]));
    const isDone = (v) => checks.has(v.id);
    return { items, checks, minis, isDone, done: items.filter(isDone).length };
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

  /** 하루 마무리(밤 카드): 고르기 전에는 짧은 안내와 세 버튼, 고른 뒤에는 한 줄로 접어 고른 것을 보여 줌 */
  function paintWrap(date, items, isDone, mins) {
    const el = $('#rtWrap', root);
    const show = isWrapTime(mins);
    el.hidden = !show;
    if (!show) return void (el.innerHTML = '');
    const picked = normalizeWrap(store.state.days[date]?.wrap);
    const choice = WRAP_CHOICES.find((c) => c.id === picked);
    if (choice && !rewrap) {
      el.className = 'rt-wrap picked';
      el.innerHTML = `<p class="rt-wrap-done">${icon('check', 18)}<span class="rt-wrap-k">하루 마무리</span><span class="rt-wrap-pick">${esc(choice.label)}</span>
        <button type="button" class="link" data-wrap-again aria-label="하루 마무리 다시 고르기">바꾸기</button></p>`;
      return;
    }
    // 밤 시각 이후의 저녁 항목 중 아직 안 한 것(지나간 밤 운동 포함)
    const left = items.filter((v) => toMin(v.t) >= toMin(WRAP_FROM) && !isDone(v)).length;
    const moved = items.some((v) => v.kind === 'move' && isDone(v));
    const tip = moved
      ? '오늘 운동까지 챙기셨네요. 자기 전에 명상 5분, 책 10분으로 가볍게 마무리해 보세요.'
      : '무리하지 않아도 괜찮아요. 하신다면 운동 앞뒤로 명상 5분, 끝나고 책 10분을 붙여 보세요.';
    el.className = 'rt-wrap';
    el.innerHTML = `
      <p class="rt-wrap-h"><span class="rt-wrap-k">하루 마무리</span><span class="rt-wrap-left">${left ? `남은 저녁 루틴 <b>${left}</b>개` : '저녁 루틴을 다 했어요'}</span></p>
      <p class="rt-wrap-tip">${tip}</p>
      <div class="rt-wrap-acts" role="group" aria-label="오늘 어땠는지 고르기">
        ${WRAP_CHOICES.map((c) => `<button type="button" class="rt-wrap-btn" data-wrap="${c.id}" aria-pressed="${c.id === picked}">${esc(c.label)}</button>`).join('')}
      </div>`;
  }

  function paint() {
    const { state } = store;
    const date = state.today;
    const { items, checks, minis, isDone } = dayStatus(date);
    const mins = minutesNow(now());
    const { now: cur } = nowNext(items, mins);
    const doneCount = items.filter(isDone).length;
    if (cheer && (Date.now() > cheer.until || !checks.has(cheer.id))) cheer = null;
    const yday = addDays(date, -1);
    const key = JSON.stringify([date, mins, state.configRev, [...checks], [...minis], cheer?.id, state.days[date]?.wrap ?? '', rewrap, items.length, state.days[yday]?.routine ?? 0, Array.from({ length: 7 }, (_, i) => state.days[addDays(mondayOf(date), i)] ?? 0)]);
    if (key === lastKey) return;
    lastKey = key;
    paintWeek(date);
    paintWrap(date, items, isDone, mins);

    $('#rtDate', root).textContent = `${labelMD(date)} ${dowName(date)}요일 · ${ROUTINE_SETS.find((s) => s.id === setFor(date)).label} 루틴`;
    const streakOf = (id) => routineStreak(state.config, state.days, id, date);

    // 만족스럽게: 방금 완료한 항목이 며칠째 이어지는지 카드 맨 위에 잠깐
    const cheerItem = cheer && items.find((v) => v.id === cheer.id);
    const cheerN = cheerItem ? streakOf(cheerItem.id) : 0;
    const cheerHtml = cheerItem ? `<p class="rt-cheer">${icon('check', 16)}<span>${esc(cheerItem.title)} ${minis.has(cheerItem.id) ? '2분 버전으로 ' : ''}완료${cheerN > 1 ? ` · <b>${cheerN}일째</b> 이어 가요` : ''}</span><button type="button" class="rt-undo" data-undo="${esc(cheerItem.id)}" aria-label="${esc(cheerItem.title)} 완료 취소">되돌리기</button></p>` : '';

    // 지금 카드: 지금 할 일(아직 안 했으면) → 다음 할 일. 다 했으면 축하 띠
    let focus = null;
    if (items.length && doneCount === items.length) {
      nowEl.className = 'rt-now all';
      nowEl.innerHTML = `${cheerHtml}<p class="rt-all">${icon('check', 20)}오늘 루틴을 모두 마쳤어요</p>`;
    } else {
      // 이미 한 일은 건너뜀: 지금 할 일 → 아직 안 한 다음 할 일 → 시간이 지났지만 안 한 일
      const undone = items.filter((v) => !isDone(v));
      const ahead = undone.find((v) => toMin(v.t) > mins);
      const stale = cur && mins - toMin(cur.t) >= RECENT_MIN;
      const soon = ahead && toMin(ahead.t) - mins <= UPCOMING_MIN;
      let label = '';
      let when = '';
      if (cur && !isDone(cur) && !(stale && soon)) {
        [focus, label] = [cur, stale ? '미확인' : '지금'];
      } else if (ahead) [focus, label, when] = [ahead, '다음', ` · ${inLabel(toMin(ahead.t) - mins)}`];
      else if (undone.length) [focus, label] = [undone.at(-1), '아직 안 한 일'];
      const after = focus === cur && ahead ? `<p class="rt-after"><span>다음 <b>${esc(ahead.t)} ${esc(ahead.title)}</b></span> <span>${inLabel(toMin(ahead.t) - mins)}</span></p>` : '';
      nowEl.className = `rt-now k-${focus ? focus.kind : 'rest'}`;
      // 분명하게(신호)·매력적으로(함께)는 한 줄씩, 쉽게(2분 버전)는 버튼으로
      const laws = focus ? [['cue', '신호'], ['pair', '함께']].filter(([f]) => focus[f])
        .map(([f, l]) => `<li><span class="rt-law-k">${l}</span>${esc(focus[f])}</li>`).join('') : '';
      const missedMini = focus?.mini && missedYesterday(state.config, state.days, focus.id, date);
      nowEl.innerHTML = focus ? `
        ${cheerHtml}
        <div class="rt-summary">
          <div class="rt-heading">
            <p class="rt-label">${label} <span class="rt-when">${esc(focus.t)}${when}</span></p>
            <p class="rt-title">${esc(focus.title)}</p>
          </div>
          <div class="rt-acts">
            <button type="button" class="btn" data-check="${esc(focus.id)}" aria-label="${esc(focus.title)} 완료">${icon('check', 18)}완료</button>
          </div>
        </div>
        ${focus.note ? `<p class="rt-note">${esc(focus.note)}</p>` : ''}
        ${laws ? `<ul class="rt-laws">${laws}</ul>` : ''}
        ${focus.mini || focus.kind === 'move' ? `<div class="rt-acts rt-options">
          ${focus.mini ? `<button type="button" class="btn ghost" data-mini="${esc(focus.id)}" aria-label="${esc(focus.mini)}만 하고 완료">2분만 하기</button>` : ''}
          ${focus.kind === 'move' ? '<button type="button" class="btn ghost" data-goto="today">운동하러 가기</button>' : ''}
        </div>` : ''}
        ${focus.mini ? `<p class="rt-mini${missedMini ? ' rt-twice' : ''}">${missedMini ? '어제 기록이 없어요. 오늘은' : '바쁜 날엔'} ${esc(focus.mini)}만 해도 돼요.</p>` : ''}
        ${after}` : `${cheerHtml}<p class="rt-note">오늘 할 일이 없어요. 아래 ‘루틴 편집’에서 추가해 보세요.</p>`;
    }

    const pct = items.length ? Math.round((doneCount / items.length) * 100) : 0;
    $('#rtProgress', root).innerHTML = `
      <span class="rt-count"><b>${doneCount}</b> / ${items.length} 완료</span>
      <span class="rt-bar" role="progressbar" aria-label="오늘 루틴 진행" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${pct}"><i style="width:${pct}%"></i></span>`;

    const streaks = [];
    listEl.innerHTML = items.map((v) => {
      const done = isDone(v);
      const past = !done && v !== focus && toMin(v.t) < mins;
      const cls = ['rt-item', `k-${v.kind}`, done ? 'done' : '', v === focus ? 'now' : '', past ? 'past' : ''].filter(Boolean).join(' ');
      // 한 일에는 며칠째인지·2분 버전 표시, 어제 거른 일에는 짧은 안내
      const n = done ? streakOf(v.id) : 0;
      if (n > 1) streaks.push(`<li><span>${esc(v.title)}</span><b>${n}일째</b></li>`);
      const tags = done && minis.has(v.id) ? '2분 버전' : '';
      const miss = !done && missedYesterday(state.config, state.days, v.id, date);
      return `<li class="${cls}">
        <button type="button" class="rt-row" data-check="${esc(v.id)}" aria-pressed="${done}">
          <span class="rt-time">${esc(v.t)}</span>
          <span class="rt-body"><b>${esc(v.title)}</b>${v.note ? `<small>${esc(v.note)}</small>` : ''}${tags ? `<small class="rt-tag">${tags}</small>` : ''}${miss ? '<small class="rt-tag miss">어제 기록 없음</small>' : ''}</span>
          <span class="rt-mark" aria-hidden="true">${done ? icon('check', 18) : ''}</span>
          <span class="sr">${ROUTINE_KINDS[v.kind]}${done ? ', 완료' : ''}</span>
        </button>
      </li>`;
    }).join('');
    const details = $('.rt-streaks', root);
    details.hidden = !streaks.length;
    $('ul', details).innerHTML = streaks.join('');
    filterList();
  }

  root.addEventListener('click', (ev) => {
    const wrap = ev.target.closest('[data-wrap]');
    if (wrap) {
      haptic();
      rewrap = false;
      actions.setWrap(wrap.dataset.wrap);
      lastKey = '';
      paint(); // 다시 고를 때 같은 값을 누르면 기록이 그대로라 저장 알림이 없으므로 직접 다시 그림
      $('#rtWrap .rt-wrap-done .link', root)?.focus();
      return;
    }
    if (ev.target.closest('[data-wrap-again]')) {
      rewrap = true;
      lastKey = '';
      paint();
      $('#rtWrap [aria-pressed="true"]', root)?.focus();
      return;
    }
    const undo = ev.target.closest('[data-undo]');
    if (undo) {
      const id = undo.dataset.undo;
      if (id !== cheer?.id || !normalizeRoutineChecks(store.state.days[store.state.today]?.routine).includes(id)) return;
      cheer = null;
      haptic();
      actions.toggleRoutine(id);
      return;
    }
    const go = ev.target.closest('[data-goto]');
    if (go) return emit(EV.gotoTab, go.dataset.goto);
    const mini = ev.target.closest('[data-mini]');
    if (mini) {
      haptic();
      // 다시 그리기 전에 정해 둠(저장하면 바로 다시 그림)
      cheer = { id: mini.dataset.mini, until: Date.now() + CHEER_MS };
      if (!actions.checkRoutineMini(mini.dataset.mini)) cheer = null;
      return;
    }
    const b = ev.target.closest('[data-check]');
    if (!b || !root.contains(b)) return;
    haptic();
    const id = b.dataset.check;
    const on = !normalizeRoutineChecks(store.state.days[store.state.today]?.routine).includes(id);
    cheer = on ? { id, until: Date.now() + CHEER_MS } : null;
    actions.toggleRoutine(id);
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
        ${ROUTINE_EXTRAS.map(({ f, hint }) => `<input type="text" data-f="${f}" value="${esc(v[f] || '')}" maxlength="${ROUTINE_EXTRA_MAX}" placeholder="${hint}" aria-label="${hint.replace('(선택)', '')}">`).join('')}
      </li>`).join('');
    $('#rtAdd', root).disabled = list.length >= ROUTINE_MAX;
  }

  function openEditor() {
    const cfg = store.state.config.routine || DEFAULT_ROUTINE;
    // 편집 화면에는 나중에 더한 기본 항목이 이미 들어 있으므로, 여기서 지우고 저장하면 다시 넣지 않음
    editing = { sets: { ...clone(cfg), added: [...ROUTINE_ADDED] }, set: setFor(store.state.today) };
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
    const ids = new Set(ROUTINE_SETS.flatMap(({ id }) => editing.sets[id]).map((v) => v.id));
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

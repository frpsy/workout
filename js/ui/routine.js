// 하루 탭: 오늘 시간표를 시간 순으로 보여 주고, 지금 할 일과 다음 할 일을 맨 위에 크게 둡니다.
// 항목을 누르면 완료로 표시하고(다시 누르면 풀림), ‘루틴 편집’으로 평일·토·일 시간표를 바로 고칩니다.
// 아토믹 해빗 네 법칙: 지금 카드에 습관 쌓기 신호(분명하게)·함께 할 즐거움(매력적으로)·2분 버전 버튼(쉽게),
// 완료하면 며칠째 이어 가는지(만족스럽게), 어제 거른 일에는 ‘두 번 연속 거르지 않기’ 안내를 붙입니다.
// 밤(20:30~자정)에는 ‘지금’ 카드 아래에 낮은 ‘하루 마무리’ 카드를 띄워, 세 버튼 중 하나로 오늘을 돌아보게 합니다.

import { addDays, DOW, dowName, labelMD, mondayOf } from '../dates.js';
import { EV, emit, on } from '../events.js';
import {
  inLabel, isWrapTime, lateItems, missedYesterday, normalizeRoutineChecks, normalizeRoutineMini, nowNext,
  ROUTINE_KINDS, ROUTINE_SETS, routineFor, routineStreak, setFor, setOn, toMin,
  normalizeWrap, WRAP_CHOICES, WRAP_FROM,
} from '../routine.js';
import { $, esc, haptic } from './dom.js';
import { icon } from './icon.js';
import { mountRoutineEditor } from './routine-editor.js';

// 종료 시간이 없는 일정은 90분이 지나면 ‘아직 안 한 일’로 두고, 30분 이내의 다음 일정을 우선 안내합니다.
const RECENT_MIN = 90;
const UPCOMING_MIN = 30;
const TICK_MS = 30_000; // 지금·다음 할 일을 다시 계산하는 간격
const CHEER_MS = 60_000; // 완료한 뒤 ‘며칠째 이어 가요’를 보여 주는 시간
const UNDO_GUARD_MS = 400; // 완료를 두 번 누를 때, 같은 자리에 나타난 ‘되돌리기’가 눌리지 않게 잠깐 무시
const minutesNow = (d = new Date()) => d.getHours() * 60 + d.getMinutes();

export function mountRoutine(root, store, { now = () => new Date(), undoGuard = UNDO_GUARD_MS } = {}) {
  const { actions } = store;
  let selected = null; // null이면 자정이 지나도 오늘을 따라감. 운동 탭의 날짜와 별개.
  const viewDate = () => selected || store.state.today;
  let earlierOpen = false;
  let lastKey = '';
  let cheer = null; // 방금 완료한 항목 { id, until }
  let rewrap = false; // 하루 마무리를 다시 고르는 중
  let drawnToday = ''; // 마지막으로 그린 오늘. 날이 바뀌면 지난날 보기를 끝냄
  // 완료한 줄은 한 줄로 낮추되, 잇달아 체크하는 동안에는 줄이 손가락 아래에서 움직이지 않게 그대로 둡니다.
  const fresh = new Set();
  let freshUntil = 0;
  let tapped = null; // 방금 누른 곳: 목록의 항목 id, 카드에서 눌렀으면 ''

  root.innerHTML = `
    <div id="rtView">
      <div class="rt-overview">
        <header class="rt-head">
          <div class="brandline">
            <img class="brand-symbol" src="icons/icon-192.png" width="32" height="32" alt="">
            <svg class="brand-name" role="img" aria-label="Dayflow"><use href="#wordmark"/></svg>
          </div>
          <button type="button" class="link rt-editbtn" id="rtEdit">${icon('edit', 16)}루틴 편집</button>
        </header>
        <section class="rt-week" aria-label="주간 루틴">
          <div class="rt-datebar">
            <h2 id="rtDate" aria-live="polite"></h2>
            <span class="rt-set"><span id="rtSetName" aria-hidden="true"></span>${icon('down', 16)}<select id="rtSet" aria-label="이날 쓸 시간표"></select></span>
            <button type="button" class="link" id="rtToday" hidden>오늘</button>
            <button type="button" class="link" data-week="-1" aria-label="이전 주">${icon('back', 21)}</button>
            <button type="button" class="link" data-week="1" aria-label="다음 주">${icon('next', 21)}</button>
          </div>
          <ol class="rt-days" id="rtWeek"></ol>
        </section>
        <section class="rt-now" id="rtNow" aria-live="polite"></section>
        <section class="rt-wrap" id="rtWrap" aria-label="하루 마무리" hidden></section>
        <p class="rt-late" id="rtLate" hidden></p>
      </div>
      <div class="rt-schedule">
        <div class="rt-progress">
          <div id="rtProgress"></div>
          <button type="button" id="rtFilter" aria-controls="rtList" aria-pressed="false">남은 일만</button>
        </div>
        <div class="rt-list" id="rtList">
          <button type="button" id="rtEarlier" aria-controls="rtPast" aria-expanded="false" hidden></button>
          <ol id="rtPast" aria-label="지난 시간에 남은 일"></ol>
          <ol id="rtAgenda" aria-label="시간표"></ol>
        </div>
        <details class="rt-streaks" hidden>
          <summary>연속 기록 ${icon('down', 18)}</summary>
          <ul></ul>
        </details>
        <p class="rt-identity">체크 하나하나가 ‘나는 매일 몸을 챙기는 사람’이라는 한 표예요.</p>
      </div>
    </div>
    <section class="rt-editor" id="rtEditor" hidden aria-labelledby="rtEdH"></section>
    <p id="rtStatus" class="errors" role="alert" hidden></p>
  `;

  mountRoutineEditor(root, store, viewDate);
  const listEl = $('#rtList', root);
  const filter = $('#rtFilter', root);
  const earlier = $('#rtEarlier', root);
  const pastList = $('#rtPast', root);
  const agenda = $('#rtAgenda', root);
  function filterList() {
    const remaining = filter.getAttribute('aria-pressed') === 'true';
    const group = remaining && viewDate() === store.state.today;
    // 전체 보기에서는 이전 일정을 원래 시간순으로 되돌립니다.
    const rows = [...listEl.querySelectorAll('.rt-item')];
    for (const row of rows) {
      row.hidden = remaining && row.classList.contains('done');
      (group && row.classList.contains('past') ? pastList : agenda).append(row);
    }
    const count = pastList.querySelectorAll('li:not([hidden])').length;
    earlier.hidden = !count;
    earlier.innerHTML = `지난 일정 <b>${count}개</b>${icon('down', 20)}`;
    earlier.setAttribute('aria-expanded', String(earlierOpen));
    pastList.hidden = !count || !earlierOpen;
    listEl.hidden = !rows.some((row) => !row.hidden);
  }
  earlier.addEventListener('click', () => {
    earlierOpen = !earlierOpen;
    earlier.setAttribute('aria-expanded', String(earlierOpen));
    pastList.hidden = !earlierOpen;
  });
  filter.addEventListener('click', () => {
    filter.setAttribute('aria-pressed', String(filter.getAttribute('aria-pressed') !== 'true'));
    filterList();
  });
  const nowEl = $('#rtNow', root);
  const page = root.closest('.page');
  const rowOf = (id) => [...listEl.querySelectorAll('.rt-row')].find((el) => el.dataset.check === id);

  /** 다시 그리기 전 기준 줄(방금 누른 줄, 없으면 화면에 보이는 첫 줄)의 자리를 기억해, 그린 뒤 같은 자리로 되돌림 */
  function keepPlace() {
    const id = tapped;
    tapped = null;
    if (!page || !lastKey || id === '' || (!id && !page.scrollTop)) return () => {};
    const top = page.getBoundingClientRect().top;
    const row = id ? rowOf(id) : [...listEl.querySelectorAll('.rt-item:not([hidden]) .rt-row')].find((el) => el.getBoundingClientRect().bottom > top);
    if (!row?.dataset.check) return () => {};
    const { check } = row.dataset;
    const y = row.getBoundingClientRect().top;
    return () => {
      const next = rowOf(check);
      if (next && !next.closest('[hidden]')) page.scrollTop += next.getBoundingClientRect().top - y;
    };
  }

  /* ---------- 보기 ---------- */

  /** 그날 시간표와 ‘했음’ 판정. 운동·달리기 항목도 다른 항목처럼 손으로 체크(달리기는 애플워치로 기록) */
  function dayStatus(date) {
    const { state } = store;
    const items = routineFor(state.config, date, state.days[date]);
    const checks = new Set(normalizeRoutineChecks(state.days[date]?.routine));
    const minis = new Set(normalizeRoutineMini(state.days[date]?.routineMini, [...checks]));
    const isDone = (v) => checks.has(v.id);
    return { items, checks, minis, isDone, done: items.filter(isDone).length };
  }

  function selectDate(date) {
    const today = store.state.today;
    selected = date === today ? null : date;
    cheer = null;
    fresh.clear();
    earlierOpen = false;
    rewrap = false;
    filter.setAttribute('aria-pressed', 'false');
    lastKey = '';
    paint();
  }

  function paintWeek(today, active) {
    const mon = mondayOf(active);
    const base = setFor(active);
    const set = $('#rtSet', root);
    set.innerHTML = ROUTINE_SETS.map(({ id, label }) => `<option value="${id}">${id === base ? '' : '이날만 '}${label} 루틴</option>`).join('');
    set.value = setOn(active, store.state.days[active]);
    set.disabled = active > today;
    $('#rtSetName', root).innerHTML = `${ROUTINE_SETS.find(({ id }) => id === set.value).label}<i> 루틴</i>`;
    set.parentElement.classList.toggle('changed', set.value !== base);
    const year = active.slice(0, 4) === today.slice(0, 4) ? '' : active.slice(0, 4) + '년 ';
    $('#rtDate', root).innerHTML = `${year}${labelMD(active)} ${dowName(active)}<i>요일</i>`;
    $('.rt-datebar', root).classList.toggle('away', active !== today);
    $('#rtToday', root).hidden = active === today;
    $('#rtWeek', root).innerHTML = Array.from({ length: 7 }, (_, i) => {
      const date = addDays(mon, i);
      const future = date > today;
      const { items, done } = dayStatus(date);
      const pct = items.length && !future ? Math.round((done / items.length) * 100) : 0;
      const say = future ? '미리보기' : `${done}/${items.length} 완료`;
      const label = `${DOW[(i + 1) % 7]}요일 ${say}`;
      const cls = ['rt-day', date === today ? 'today' : '', future ? 'future' : '', pct === 100 ? 'full' : ''].filter(Boolean).join(' ');
      return `<li class="${cls}" aria-label="${label}">
        <button type="button" data-rt-date="${date}" aria-label="${labelMD(date)} ${label}" aria-pressed="${date === active}"${date === today ? ' aria-current="date"' : ''}>
          <span class="rt-dow">${DOW[(i + 1) % 7]}</span>
          <span class="rt-ring" style="--p:${pct}"><b>${Number(date.slice(-2))}</b></span>
        </button>
      </li>`;
    }).join('');
  }

  /** 하루 마무리(밤 카드): 고르기 전에는 세 버튼, 고른 뒤에는 한 줄로 접어 고른 것을 보여 줌 */
  function paintWrap(date, items, isDone, mins) {
    const el = $('#rtWrap', root);
    const show = date === store.state.today && isWrapTime(mins);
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
    const labels = { both: '운동 + 명상', move: '운동만', rest: '쉬었어요' };
    el.className = 'rt-wrap';
    el.innerHTML = `
      <p class="rt-wrap-h"><span class="rt-wrap-k">하루 마무리</span><span class="rt-wrap-left">${left ? `남은 저녁 루틴 <b>${left}</b>개` : '저녁 루틴을 다 했어요'}</span></p>
      <div class="rt-wrap-acts" role="group" aria-label="오늘 어땠는지 고르기">
        ${WRAP_CHOICES.map((c) => `<button type="button" class="rt-wrap-btn" data-wrap="${c.id}" title="${esc(c.label)}" aria-pressed="${c.id === picked}">${labels[c.id]}</button>`).join('')}
      </div>`;
  }

  /** 어제 저녁에 남은 일: 오전에만 한 줄. 두 개까지는 한 번에 적고, 더 많으면 어제로 옮겨 하나씩 고름 */
  function paintLate(late) {
    const el = $('#rtLate', root);
    el.hidden = !late.length;
    const few = late.length < 3;
    el.innerHTML = !late.length ? '' : `<span>어제 ${few ? late.map((v) => esc(v.title)).join(' · ') : `저녁 ${late.length}개`}</span>
      ${few ? '<button type="button" class="link" data-late="done">했어요</button>' : ''}
      <button type="button" class="link" data-late="open">${few ? '고르기' : '적기'}</button>`;
  }

  function paint() {
    const { state } = store;
    if (drawnToday && drawnToday !== state.today) selected = null;
    drawnToday = state.today;
    if (Date.now() > freshUntil) fresh.clear();
    const date = viewDate();
    const live = date === state.today;
    const future = date > state.today;
    if (live) selected = null;
    const { items, checks, minis, isDone, done: doneCount } = dayStatus(date);
    const mins = minutesNow(now());
    const { now: cur } = nowNext(items, mins);
    if (cheer && (cheer.date !== date || Date.now() > cheer.until || !checks.has(cheer.id))) cheer = null;
    const key = JSON.stringify([date, state.today, live && mins, state.configRev, state.daysRev, cheer?.id, rewrap, fresh.size]);
    if (key === lastKey) return;
    const settle = keepPlace();
    lastKey = key;
    const active = document.activeElement;
    const focusedDate = root.contains(active) && active.dataset.rtDate;
    const focusedItem = root.contains(active) && active.dataset.check;
    paintWeek(state.today, date);
    paintWrap(date, items, isDone, mins);
    paintLate(live ? lateItems(state.config, state.days, date, mins) : []);

    const streakOf = (id) => routineStreak(state.config, state.days, id, date);

    // 만족스럽게: 방금 완료한 항목이 며칠째 이어지는지 카드 맨 위에 잠깐
    const cheerItem = cheer && items.find((v) => v.id === cheer.id);
    const cheerN = cheerItem ? streakOf(cheerItem.id) : 0;
    const cheerHtml = cheerItem ? `<p class="rt-cheer">${icon('check', 16)}<span>${esc(cheerItem.title)} ${minis.has(cheerItem.id) ? '2분 버전으로 ' : ''}완료${cheerN > 1 ? ` · <b>${cheerN}일째</b> 이어 가요` : ''}</span><button type="button" class="rt-undo" data-undo="${esc(cheerItem.id)}" aria-label="${esc(cheerItem.title)} 완료 취소">되돌리기</button></p>` : '';

    // 지금 카드: 지금 할 일(아직 안 했으면) → 다음 할 일. 다 했으면 축하 띠
    let focus = null;
    if (!live) {
      nowEl.className = 'rt-now rt-review';
      nowEl.innerHTML = `${cheerHtml}
        <p class="rt-title">${future ? '시간표 미리보기' : '지난 루틴'}</p>
        <p class="rt-note">${!items.length ? '등록된 일정이 없어요.' : future ? '예정된 일은 당일부터 체크할 수 있어요.' : '현재 시간표 기준이에요. 항목을 눌러 이날의 기록을 수정하세요.'}</p>`;
    } else if (items.length && doneCount === items.length) {
      nowEl.className = 'rt-now all';
      nowEl.innerHTML = `${cheerHtml}<p class="rt-all">${icon('check', 20)}오늘 루틴을 모두 마쳤어요</p>`;
    } else {
      // 이미 한 일은 건너뜀: 지금 할 일 → 아직 안 한 다음 할 일 → 시간이 지났지만 안 한 일
      const undone = items.filter((v) => !isDone(v));
      const ahead = undone.find((v) => toMin(v.t) > mins);
      // 같은 시각에 시작한 일이 둘이면 아직 안 한 앞의 것부터
      const twins = undone.filter((v) => v.t === cur?.t);
      const stale = cur && mins - toMin(cur.t) >= RECENT_MIN;
      const soon = ahead && toMin(ahead.t) - mins <= UPCOMING_MIN;
      let label = '';
      let when = '';
      if (twins.length && !(stale && soon)) {
        [focus, label] = [twins[0], stale ? '아직 안 한 일' : '지금'];
      } else if (ahead) [focus, label, when] = [ahead, '다음', ` · ${inLabel(toMin(ahead.t) - mins)}`];
      else if (undone.length) [focus, label] = [undone.at(-1), '아직 안 한 일'];
      const after = twins[1] && focus === twins[0] ? `<p class="rt-after"><span>이어서 <b>${esc(twins[1].title)}</b></span></p>` : focus === twins[0] && ahead ? `<p class="rt-after"><span>다음 <b>${esc(ahead.t)} ${esc(ahead.title)}</b></span> <span>${inLabel(toMin(ahead.t) - mins)}</span></p>` : '';
      nowEl.className = `rt-now k-${focus ? focus.kind : 'rest'}`;
      // 분명하게(신호)·매력적으로(함께)는 한 줄씩, 쉽게(2분 버전)는 버튼으로
      const laws = focus ? [['cue', '신호'], ['pair', '함께']].filter(([f]) => focus[f])
        .map(([f, l]) => `<li><span class="rt-law-k">${l}</span>${esc(focus[f])}</li>`).join('') : '';
      // 오늘 종목을 모두 마쳤으면 운동 탭에 더 할 일이 없으므로 다른 일처럼 ‘완료’를 앞세움
      const moving = focus?.kind === 'move' && !store.allDone(date);
      const missedMini = !moving && focus?.mini && missedYesterday(state.config, state.days, focus.id, date);
      nowEl.innerHTML = focus ? `
        ${cheerHtml}
        <div class="rt-summary${moving ? ' rt-move' : ''}">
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
        ${focus.mini || moving ? `<div class="rt-acts${moving ? ' rt-options' : ''}">
          ${moving ? `<button type="button" class="btn" data-goto="today">운동 탭 열기 ${icon('next', 18)}</button>` : ''}
          ${focus.mini ? `<button type="button" class="btn ghost" data-mini="${esc(focus.id)}" aria-label="${esc(focus.mini)}만 하고 완료">${moving ? esc(focus.mini) + ' 완료' : '2분으로 완료'}</button>` : ''}
        </div>` : ''}
        ${!moving && focus.mini ? `<p class="rt-mini${missedMini ? ' rt-twice' : ''}">${missedMini ? '어제 기록이 없어요. 오늘은' : '바쁜 날엔'} ${esc(focus.mini)}만 해도 돼요.</p>` : ''}
        ${after}` : `${cheerHtml}<p class="rt-note">오늘 할 일이 없어요. 위 ‘루틴 편집’에서 추가해 보세요.</p>`;
    }

    const pct = items.length ? Math.round((doneCount / items.length) * 100) : 0;
    filter.hidden = future || !items.length;
    $('.rt-progress', root).classList.toggle('rt-dated', !live);
    $('#rtProgress', root).innerHTML = future ? `<b>${labelMD(date)} · 예정된 일 ${items.length}개</b>` : `
      ${live ? '' : `<span class="rt-day-label">${labelMD(date)}</span>`}
      <span class="rt-count"><b>${doneCount}</b> / ${items.length} 완료</span>
      <span class="rt-bar" role="progressbar" aria-label="${labelMD(date)} 루틴 진행" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${pct}"><i style="width:${pct}%"></i></span>`;

    const streaks = [];
    const cutoff = focus ? Math.min(mins, toMin(focus.t)) : mins;
    pastList.replaceChildren();
    agenda.innerHTML = items.map((v) => {
      const done = isDone(v);
      const past = live && toMin(v.t) < cutoff;
      const cls = ['rt-item', `k-${v.kind}`, done ? 'done' : '', v === focus ? 'now' : '', past ? 'past' : '', fresh.has(v.id) ? 'fresh' : ''].filter(Boolean).join(' ');
      // 한 일에는 며칠째인지·2분 버전 표시, 어제 거른 일에는 짧은 안내
      const n = done ? streakOf(v.id) : 0;
      if (n > 1) streaks.push(`<li><span>${esc(v.title)}</span><b>${n}일째</b></li>`);
      const tags = done && minis.has(v.id) ? '2분 버전' : '';
      const miss = live && !done && toMin(v.t) - mins <= UPCOMING_MIN && missedYesterday(state.config, state.days, v.id, date);
      return `<li class="${cls}">
        <button type="button" class="rt-row" ${future ? 'disabled' : `data-check="${esc(v.id)}" aria-pressed="${done}"`}>
          <span class="rt-time">${esc(v.t)}</span>
          <span class="rt-body"><b>${esc(v.title)}</b>${v.note ? `<small>${esc(v.note)}</small>` : ''}${tags ? `<small class="rt-tag">${tags}</small>` : ''}${miss ? '<small class="rt-tag miss">어제 기록 없음</small>' : ''}</span>
          <span class="rt-mark" aria-hidden="true"${future ? ' hidden' : ''}>${done ? icon('check', 18) : ''}</span>
          <span class="sr">${ROUTINE_KINDS[v.kind]}${done ? ', 완료' : ''}</span>
        </button>
      </li>`;
    }).join('');
    const details = $('.rt-streaks', root);
    details.hidden = !streaks.length;
    $('ul', details).innerHTML = streaks.join('');
    filterList();
    settle();
    if (focusedDate) $('#rtWeek [aria-pressed="true"]', root)?.focus({ preventScroll: true });
    if (focusedItem) {
      const row = $(`.rt-row[data-check="${focusedItem}"]`, root);
      const target = active.classList.contains('rt-row') && row && !row.closest('[hidden]') ? row : $('.rt-undo, .rt-summary [data-check]', root);
      (target || filter).focus({ preventScroll: true });
    }
  }

  root.addEventListener('click', (ev) => {
    const day = ev.target.closest('[data-rt-date]');
    if (day) return selectDate(day.dataset.rtDate);
    const week = ev.target.closest('[data-week]');
    const date = viewDate();
    if (week) return selectDate(addDays(date, Number(week.dataset.week) * 7));
    if (ev.target.closest('#rtToday')) {
      selectDate(store.state.today);
      $('#rtWeek [aria-current]', root).focus();
      return;
    }
    if (date > store.state.today) return;
    const late = ev.target.closest('[data-late]')?.dataset.late;
    if (late) {
      const y = addDays(store.state.today, -1);
      if (late === 'open') {
        selectDate(y);
        $('#rtWeek [aria-pressed="true"]', root).focus({ preventScroll: true });
        return;
      }
      haptic();
      for (const v of lateItems(store.state.config, store.state.days, store.state.today, minutesNow(now()))) actions.toggleRoutine(v.id, y);
      return;
    }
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
      if (cheer && Date.now() - cheer.at < undoGuard) return;
      if (id !== cheer?.id || !normalizeRoutineChecks(store.state.days[date]?.routine).includes(id)) return;
      cheer = null;
      tapped = '';
      haptic();
      actions.toggleRoutine(id, date);
      return;
    }
    const go = ev.target.closest('[data-goto]');
    if (go) return emit(EV.gotoTab, go.dataset.goto);
    const mini = ev.target.closest('[data-mini]');
    if (mini) {
      haptic();
      // 다시 그리기 전에 정해 둠(저장하면 바로 다시 그림)
      cheer = { date, id: mini.dataset.mini, at: Date.now(), until: Date.now() + CHEER_MS };
      touch(mini);
      if (!actions.checkRoutineMini(mini.dataset.mini, date)) cheer = null;
      return;
    }
    const b = ev.target.closest('[data-check]');
    if (!b || !root.contains(b)) return;
    haptic();
    const id = b.dataset.check;
    const checking = !normalizeRoutineChecks(store.state.days[date]?.routine).includes(id);
    cheer = checking ? { date, id, at: Date.now(), until: Date.now() + CHEER_MS } : null;
    touch(b);
    actions.toggleRoutine(id, date);
  });

  /** 체크한 줄을 잠깐 그대로 두고, 다시 그릴 때 기준이 될 자리를 기억 */
  function touch(button) {
    const id = button.dataset.check || button.dataset.mini;
    fresh.add(id);
    freshUntil = Date.now() + CHEER_MS;
    tapped = button.classList.contains('rt-row') ? id : '';
  }

  $('#rtSet', root).addEventListener('change', (ev) => {
    cheer = null;
    if (!actions.setRoutineSet(ev.target.value, viewDate())) lastKey = '';
    paint();
  });
  // 기록 탭에서 고른 날의 루틴 고치기
  on(EV.routineDay, ({ detail }) => {
    selectDate(detail);
    if (page) page.scrollTop = 0;
  });

  // 시각이 흐르면 지금·다음 할 일이 바뀌므로 가끔 다시 그림
  setInterval(() => store.state.ready && paint(), TICK_MS);

  return (state) => {
    if (!state.ready) return;
    const error = $('#rtStatus', root);
    error.hidden = !state.status.error;
    error.textContent = state.status.error ? state.status.text : '';
    paint();
  };
}

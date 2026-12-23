// 기록 탭은 운동 빈도와 달력을 먼저 보여 주고, 날짜를 고르면 그날의 상세 기록을 펼칩니다.


import { UNITS } from '../config.js';
import { addDays, dowName, fmt, isDateStr, labelMD, mondayOf, pad, parse, shortMD } from '../dates.js';
import { weekIndex } from '../progression.js';
import { achievement, bestStreak, currentStreak, workoutOn, workoutTrend, percent, periodSummary } from '../stats.js';
import { activeSessionDate, fmtKo, SESSION_EVENT } from '../session.js';
import { kgOf, setsOf, volume } from '../setlog.js';
import { milestones } from '../milestones.js';
import { $, esc } from './dom.js';
import { icon } from './icon.js';
import { EV, emit } from '../events.js';
import { bodySeries, bodySpark, bodySummary, fmtDelta, normalizeBodyKg } from '../body.js';
import { habitWeekStreak, RECOVER_STRETCH_MIN, RECOVER_WALK_MIN, vsLastWeek, weekHabit } from '../program.js';
import { normalizeRoutineChecks, normalizeRoutineMini, routineFor, routineSteady, WRAP_CHOICES } from '../routine.js';

/** 하루 마무리(밤 카드)에서 고른 말 */
const wrapLabel = (id) => WRAP_CHOICES.find((c) => c.id === id)?.label || '';

const clock = (ms) => {
  const d = new Date(ms);
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

const monthOf = (d) => `${d.slice(0, 7)}-01`;
const addMonths = (m, n) => fmt(new Date(parse(m).getFullYear(), parse(m).getMonth() + n, 1));

const HEAD = '<div class="cal-head">' + ['월', '화', '수', '목', '금', '토', '일'].map((x) => `<span>${x}</span>`).join('') + '</div>';

export function mountHistory(root, store) {
  root.innerHTML = `
    <section class="hmain trend" aria-label="운동 빈도" id="trend"></section>
    <section class="hmain" aria-label="달력과 그날 기록">
      <div class="cal-bar">
        <h2 class="sec" id="calTitle">이번 주</h2>
        <button type="button" class="infobtn" id="calInfo" aria-label="달력 보는 법" aria-expanded="false" aria-controls="calSub">${icon('info', 16)}</button>
        <span class="cal-nav">
          <button type="button" class="calbtn" id="calToday" hidden>오늘</button>
          <button type="button" class="calbtn" id="calPrev" aria-label="이전 달" hidden>${icon('back', 20)}</button>
          <button type="button" class="calbtn" id="calNext" aria-label="다음 달" hidden>${icon('next', 20)}</button>
          <button type="button" class="calbtn calfold" id="calToggle" aria-expanded="false" aria-controls="cal">한 달 보기</button>
        </span>
      </div>
      <div id="cal" class="cal"></div>

      <p class="sub" id="calSub" hidden></p>
      <details class="record-fold" id="dayDetails">
      <summary id="dayStatus"></summary>
      <div class="daycard" id="dayCard" aria-live="polite"></div>
    <section class="history-empty" id="emptyHistory" hidden>
      <h2 class="sec">하루 기록</h2>
      <p class="sub">하루 탭에서 체크한 루틴과 운동 기록을 날짜별로 볼 수 있어요.</p>
      <button type="button" class="btn" id="firstRecord" data-edit="">오늘 운동하러 가기</button>
    </section>
      </details>
    </section>
    <details class="record-fold" id="routineSteady" hidden>
      <summary><span>루틴 꾸준함</span><span id="rtSteadyNow"></span></summary>
      <p class="tallytext" id="rtSteadyText"></p>
      <ul class="perex" id="rtSteady"></ul>
      <p class="sub">최근 28일 동안 해야 했던 날 가운데 한 날이에요. 자주 빠진 일부터 보여요.</p>
    </details>
    <details class="record-fold" id="weightDetails">
      <summary><span id="wtTitle">몸무게</span><span class="wt-now" id="wtNow"></span></summary>
    <section class="wt" id="historyWeight" aria-labelledby="wtTitle">
      <form class="wt-form" id="wtForm" novalidate>
        <label class="wt-date">측정일<input type="date" id="wtDate" required></label>
        <label class="sr" for="wtIn">몸무게(kg)</label>
        <input id="wtIn" type="number" inputmode="decimal" step="0.1" min="20" max="300" placeholder="오늘 kg" enterkeyhint="done">
        <span class="wt-unit">kg</span>
        <button type="submit" class="btn sm">저장</button>
      </form>
      <div class="wt-chart" id="wtChart"></div>
      <div class="wt-bar" id="wtBar" hidden><i></i></div>
      <div id="wtText"><p role="status" id="wtStatus"></p><p class="tallytext" id="wtSummary"></p></div>
      <details class="wt-goalbox">
        <summary>목표 몸무게</summary>
        <form class="wt-form" id="wtGoalForm" novalidate>
          <label class="sr" for="wtGoal">목표 몸무게(kg)</label>
          <input id="wtGoal" type="number" inputmode="decimal" step="0.1" min="20" max="300" placeholder="목표 kg" aria-describedby="wtGoalError">
          <button type="submit" class="btn sm ghost">저장</button>
        </form>
        <p id="wtGoalError" role="alert"></p>
      </details>
    </section>
    </details>
    <details class="record-fold" id="historyMore">
      <summary>운동 상세 통계</summary>
      <p class="tallytext" id="periodText"></p>
    <section class="habit" id="habitBox" aria-labelledby="habitTitle" hidden>
      <div class="habit-head"><h2 class="sec" id="habitTitle">이번 주 습관</h2><span class="habit-rate" id="habitRate"></span></div>
      <ol class="habit-week" id="habitWeek"></ol>
      <div class="bento" id="habitBento"></div>
    </section>
    <section class="hflat" id="historySummary">
      <h2 class="sec">달성·연속</h2>
      <dl class="totals" id="summary"></dl>
      <p class="tallytext" id="workText"></p>
    </section>
    <section class="hflat" id="historyVolume" hidden>
      <h2 class="sec">최근 7일 총 개수</h2>
      <ul class="vol" id="vol"></ul>
      <p class="sub">막대는 하루 총 개수, 괄호는 그 전 7일과의 차이예요.</p>
    </section>
    <section class="hflat" id="historyPerExercise">
      <h2 class="sec">종목별 꾸준함</h2>
      <ul class="perex" id="perEx"></ul>
      <p class="sub">달성률은 최근 30일 동안 해야 했던 날(쉬는 요일·시작 전 제외) 가운데 마친 날의 비율이에요.</p>
    </section></details>`;

  let picked = null; // 달력에서 누른 날(없으면 오늘). 오늘 탭에서 고치는 날(store.state.selected)과는 별개
  let expanded = false; // 기본은 이번 주만, ‘한 달 보기’로 달 단위 달력
  let month = null; // 펼친 달력이 보여 주는 달의 1일(없으면 이번 달)
  const redraw = () => {
    key = '';
    if (last) render(last);
  };
  // 이번 주 습관의 요일을 누르면 아래 카드에 그날 기록을 보여 줌
  $('#habitWeek', root).addEventListener('click', (ev) => {
    const b = ev.target.closest('[data-pick]');
    if (!b) return;
    picked = b.dataset.pick;
    $('#dayDetails', root).open = true;
    month = monthOf(picked);
    redraw();
    $('#dayCard', root).scrollIntoView({ block: 'nearest', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  });
  $('#calInfo', root).addEventListener('click', () => {
    const open = $('#calSub', root).hidden; // 숨겨져 있으면 펼침
    $('#calSub', root).hidden = !open;
    $('#calInfo', root).setAttribute('aria-expanded', String(open));
  });
  $('#calToggle', root).addEventListener('click', () => {
    expanded = !expanded;
    if (!expanded && picked && picked < mondayOf(last.today)) picked = null;
    month = expanded ? monthOf(picked || last.today) : null;
    redraw();
  });
  function moveMonth(offset) {
    month = addMonths(month, offset);
    const latest = Object.keys(last.days).filter((d) => monthOf(d) === month && d <= last.today).sort().at(-1);
    picked = month === monthOf(last.today) ? null : latest || month;
    redraw();
  }
  $('#calPrev', root).addEventListener('click', () => moveMonth(-1));
  $('#calNext', root).addEventListener('click', () => moveMonth(1));
  $('#calToday', root).addEventListener('click', () => {
    picked = null;
    month = monthOf(last.today);
    redraw();
    $('.cell.today', root)?.focus({ preventScroll: true });
  });

  $('#cal', root).addEventListener('click', (ev) => {
    const b = ev.target.closest('button.cell');
    if (!b || b.disabled) return;
    picked = b.dataset.date;
    $('#dayDetails', root).open = true;
    redraw();
    $('.cell.sel', root)?.focus({ preventScroll: true });
    // 한 달 보기에서는 그날 기록이 탭 막대 뒤나 화면 밖에 있을 수 있음
    $('#dayCard', root).scrollIntoView({ block: 'nearest' });
  });
  root.addEventListener('click', (ev) => {
    const day = ev.target.closest('button[data-routine-day]')?.dataset.routineDay;
    if (day) {
      emit(EV.routineDay, day);
      return emit(EV.gotoTab, 'routine');
    }
    const b = ev.target.closest('button[data-edit]');
    if (!b) return;
    store.actions.select(b.dataset.edit);
    // 고칠 날을 골랐으면 오늘 탭으로 (탭이 없는 환경에서는 알릴 곳이 없어도 무방)
    emit(EV.gotoTab, 'today');
    const title = document.getElementById('dateLabel');
    if (title) title.focus({ preventScroll: true });
  });

  const weightDate = $('#wtDate', root);
  const weight = $('#wtIn', root);
  const status = $('#wtStatus', root);
  function showStatus(message, error = false) {
    status.classList.toggle('err', error);
    status.textContent = message;
  }
  const goalInput = $('#wtGoal', root);
  const goalError = $('#wtGoalError', root);
  const validDate = () => isDateStr(weightDate.value) && weightDate.value <= store.state.today;
  function updateWeightField() {
    const kg = normalizeBodyKg(store.state.days[weightDate.value]?.bodyKg);
    weight.value = kg === null ? '' : kg.toFixed(1);
    $('#wtForm button', root).textContent = kg === null ? '저장' : '수정';
  }
  weightDate.addEventListener('change', () => {
    showStatus(validDate() ? '' : '오늘까지의 날짜를 선택해 주세요.', !validDate());
    weight.removeAttribute('aria-invalid');
    updateWeightField();
  });
  weight.addEventListener('input', () => {
    weight.removeAttribute('aria-invalid');
    showStatus('');
  });
  $('#wtForm', root).addEventListener('submit', (ev) => {
    ev.preventDefault();
    if (!validDate()) {
      showStatus('오늘까지의 날짜를 선택해 주세요.', true);
      weightDate.focus();
      return;
    }
    const kg = normalizeBodyKg(weight.value);
    if (kg === null) {
      showStatus('20–300kg 사이 숫자로 입력해 주세요.', true);
      weight.setAttribute('aria-invalid', 'true');
      weight.focus();
      return;
    }
    const date = weightDate.value;
    if (!store.actions.setBodyKg(date, kg)) return;
    weight.blur();
    updateWeightField();
    showStatus(`${labelMD(date)} · ${kg.toFixed(1)}kg을 기록했어요.`);
  });
  goalInput.addEventListener('input', () => {
    goalInput.removeAttribute('aria-invalid');
    goalError.textContent = '';
  });
  $('#wtGoalForm', root).addEventListener('submit', (ev) => {
    ev.preventDefault();
    const v = goalInput.value.trim();
    if (goalInput.validity.badInput || (v && normalizeBodyKg(v) === null)) {
      goalError.textContent = '목표 몸무게는 20–300kg 사이로 입력해 주세요.';
      goalInput.setAttribute('aria-invalid', 'true');
      goalInput.focus();
      return;
    }
    goalError.textContent = '';
    goalInput.removeAttribute('aria-invalid');
    store.actions.setBodyGoal(v || null);
    $('.wt-goalbox', root).open = false;
    showStatus(v ? `목표를 ${normalizeBodyKg(v).toFixed(1)}kg으로 설정했어요.` : '목표를 해제했어요.');
  });

  let key = '';
  let last = null;

  /** 월요일 weeks 줄(각 줄 7칸). inMonth가 있으면 그 달 밖의 칸은 비워 둠 */
  function calHtml(state, weeks, inMonth = null) {
    const { today } = state;
    const selected = picked || today;
    let h = HEAD;
    for (const ws of weeks) {
      h += `<div class="cal-row">`;
      for (let i = 0; i < 7; i++) {
        const d = addDays(ws, i);
        if (inMonth && monthOf(d) !== inMonth) {
          h += '<span class="cell blank" aria-hidden="true"></span>';
          continue;
        }
        const trained = workoutOn(state, d);
        const count = state.days[d]?.routine?.length || 0;
        const cls = ['cell', count && 'logged-routine', trained && 'trained', d === today && 'today', d === selected && 'sel'].filter(Boolean).join(' ');
        const status = d > today ? '' : trained ? ', 운동함' : ', 운동 기록 없음';
        h += `<button type="button" class="${cls}" data-date="${d}"${d > today ? ' disabled' : ''}${d === selected ? ' aria-current="date"' : ''} aria-label="${labelMD(d)}${status}${count ? `, 루틴 ${count}개 완료` : ''}"><span class="dn">${parse(d).getDate()}</span></button>`;
      }
      h += '</div>';
    }
    return h;
  }

  /** 그 달이 걸친 주들의 월요일 */
  function weeksOfMonth(m) {
    const last = fmt(new Date(parse(m).getFullYear(), parse(m).getMonth() + 1, 0));
    const out = [];
    for (let w = mondayOf(m); w <= last; w = addDays(w, 7)) out.push(w);
    return out;
  }

  /** 그날 루틴 ‘10/12’. 지금 시간표에 없는 항목까지 더하면 분모를 넘을 수 있어, 시간표에 있는 것만 셈. 체크가 없으면 빈 문자열 */
  function routineTally(state, date) {
    const day = state.days[date];
    const checks = normalizeRoutineChecks(day?.routine);
    if (!checks.length) return '';
    const items = routineFor(state.config, date, day);
    const done = items.filter((v) => checks.includes(v.id)).length;
    return done ? `${done}/${items.length}` : `${checks.length}개`; // 체크한 항목이 모두 시간표에서 빠졌으면 개수로
  }

  /** 루틴 꾸준함: 최근 28일 항목마다 한 날/해야 했던 날, 머리에는 최근 7일 완료율 */
  function renderSteady({ config, days, today }) {
    const { items, recent, before } = routineSteady(config, days, today);
    $('#routineSteady', root).hidden = !items.length;
    $('#rtSteadyNow', root).textContent = recent === null ? '' : `최근 7일 ${recent}%`;
    const diff = before === null ? 0 : recent - before;
    const text = $('#rtSteadyText', root);
    text.hidden = before === null;
    text.innerHTML = before === null ? '' : diff > 0 ? `그 전 7일보다 <b>${diff}%p</b> 올랐어요.` : diff < 0 ? `그 전 7일은 <b>${before}%</b>였어요.` : '그 전 7일과 같아요.';
    $('#rtSteady', root).innerHTML = items.map((v) => `<li>
      <div class="pe-head"><span class="pe-name">${esc(v.title)}</span><span class="pe-meta"><b>${v.done}</b>/${v.due}일</span></div>
      <div class="pe-bar"><i style="width:${v.pct}%"></i></div><span class="pe-pct">${v.pct}%</span></li>`).join('');
  }

  function renderStats(state, ctx) {
    const { days, today, config } = state;
    const { exs, rest } = ctx;
    $('#calSub', root).textContent = '날짜를 누르면 그날 기록이 아래에 보여요. 초록 점은 루틴을 체크한 날, 파란 점은 운동한 날이에요. 세트, 운동 시간, 운동 루틴 체크, 회복 완료 또는 하루 마무리에서 운동했다고 표시한 날을 하루 한 번만 세요.';
    const date = picked || today;
    const tally = routineTally(state, date);
    const status = [tally && `루틴 ${tally}`, workoutOn(state, date) && '운동했어요'].filter(Boolean).join(' · ');
    $('#dayStatus', root).innerHTML = `<span>${date === today ? '오늘' : labelMD(date)}</span><span>${status || '운동 기록 없음'}</span>`;
    const { weeks, current, delta } = workoutTrend(state);
    const comparison = delta === null ? '14일째부터 비교해요' : delta === 0 ? '직전 7일과 같아요'
      : delta > 0 ? `직전 7일보다 ${delta}일 늘었어요` : `직전 7일은 ${current - delta}일`;
    const bars = weeks.map(({ end, count }, i) =>
      `<span role="img" aria-label="${shortMD(addDays(end, -6))}부터 ${shortMD(end)}까지 ${count}일"><i><b style="height:${count / 7 * 100}%"></b></i>${end === today ? '최근' : (weeks.length - 1 - i) + '주 전'}</span>`).join('');
    $('#trend', root).innerHTML = `<h2 class="sec">최근 7일 운동</h2>
      <div class="trend-number"><strong>${current}<small>일</small></strong><span>${comparison}</span></div>
      <div class="trend-bars" role="group" aria-label="오늘까지 6주간 7일씩 집계한 운동일 수">${bars}</div>`;
    /* 지금 보이는 기간(이번 주 또는 펼친 달)의 요약 */
    const m0 = expanded && month ? month : null;
    const from = m0 || mondayOf(today);
    const to = m0 ? fmt(new Date(parse(m0).getFullYear(), parse(m0).getMonth() + 1, 0)) : addDays(from, 6);
    const ps = periodSummary(days, today, exs, { from, to, rest, startDate: config.startDate });
    const label = m0 ? `${parse(m0).getMonth() + 1}월` : '이번 주';
    const period = $('#periodText', root);
    period.hidden = !ps.total && !ps.workSec; // 이번 주 첫날처럼 아직 셀 날이 없으면 숨김
    period.innerHTML = [ps.total ? `${label} <b>${ps.done}</b>/${ps.total}일 모두 마침` : '', ps.workSec ? `${ps.total ? '' : `${label} `}운동시간 <b>${fmtKo(ps.workSec)}</b>` : ''].filter(Boolean).join(' · ');

    /* 운동시간: 오늘과 최근 7일 (스톱워치로 잰 총 운동시간) */
    const secOf = (d) => (days[d] && days[d].workSec) || 0;
    let week = 0;
    let active = 0;
    for (let i = 0; i < 7; i++) {
      const s = secOf(addDays(today, -i));
      week += s;
      if (s) active++;
    }
    $('#workText', root).innerHTML = week
      ? `운동시간 오늘 <b>${secOf(today) ? fmtKo(secOf(today)) : '없음'}</b> · 최근 7일 <b>${fmtKo(week)}</b> <span class="nowrap">(하루 평균 ${fmtKo(Math.round(week / active))})</span>`
      : '운동 탭에서 ‘운동 시작’을 누르면 운동시간이 기록돼요.';

    /* 총 개수(볼륨): 종목마다 최근 7일 하루 총 개수 막대와 합계, 그 전 7일과의 차이. 세트 기록이 없는 예전 날은 세트당 개수 × 세트로 계산 */
    const volFrom = addDays(today, -6);
    const week7 = Array.from({ length: 7 }, (_, i) => addDays(volFrom, i));
    const vols = exs
      .map((e) => {
        const per = week7.map((d) => volume(days, e.id, d, d));
        const now = per.reduce((a, b) => a + b, 0);
        if (!now) return '';
        const before = volume(days, e.id, addDays(volFrom, -7), addDays(volFrom, -1));
        const unit = (UNITS[e.unit] || UNITS.reps).label;
        const diff = now - before;
        const top = Math.max(...per);
        const bars = per
          .map((n, i) => `<i class="${week7[i] === today ? 'today' : ''}${n ? '' : ' zero'}" style="height:${n ? Math.max(8, Math.round((n / top) * 100)) : 0}%" title="${labelMD(week7[i])} ${n}${unit}"></i>`)
          .join('');
        return (
          `<li><span class="vol-name">${esc(e.name)}</span>` +
          `<span class="vol-sum"><b>${now}</b>${unit}${before ? ` <span class="vol-diff${diff > 0 ? ' up' : ''}">(${diff >= 0 ? '+' : ''}${diff})</span>` : ''}</span>` +
          `<span class="vol-bars" role="img" aria-label="${esc(e.name)} 최근 7일 하루 총 개수 ${per.join(', ')}${unit}">${bars}</span></li>`
        );
      })
      .filter(Boolean);
    $('#historyVolume', root).hidden = !vols.length;
    $('#vol', root).innerHTML = vols.join('');

    /* 연속·달성률 (모든 운동을 마친 날 기준) */
    const opts = { rest, startDate: config.startDate };
    const cur = currentStreak(days, today, exs, rest);
    const best = bestStreak(days, exs, rest);
    const a30 = achievement(days, today, exs, { ...opts, window: 30 });
    const a7 = achievement(days, today, exs, { ...opts, window: 7 });
    const p30 = percent(a30);
    $('#summary', root).innerHTML =
      `<div><dt>현재 연속</dt><dd>${cur}<small>일</small></dd></div>` +
      `<div><dt>최고 연속</dt><dd>${best}<small>일</small></dd></div>` +
      `<div><dt>30일 달성률</dt><dd>${p30 === null ? '–' : p30}<small>${p30 === null ? '' : '%'}</small></dd>` +
      `<dd class="best">${a7.total ? `최근 7일 ${a7.done}/${a7.total}일` : config.startDate > today ? '기록 시작 전' : '아직 셀 날 없음'}</dd></div>`;

    /* 종목별: 연속·최고 연속·30일 달성률 (해낸 주만 늘리기면 이번 주 진행도 함께) */
    const adaptive = config.plan.mode === 'adaptive';
    const res = adaptive ? store.resolver() : null;
    const wk = Math.max(0, weekIndex(today, config.startDate));
    // 종목별 기록은 그 종목의 체크만 봄(운동을 바꿀 때 남긴 하루 전체 판정 full은 빼고 계산)
    const own = Object.fromEntries(Object.entries(days).map(([d, v]) => [d, { ...v, full: undefined }]));
    $('#perEx', root).innerHTML = exs
      .map((e) => {
        const one = [e];
        const p = percent(achievement(own, today, one, { ...opts, window: 30 }));
        const c = currentStreak(own, today, one, rest);
        const b = bestStreak(own, one, rest);
        return (
          `<li><div class="pe-head"><span class="pe-name">${esc(e.name)}</span><span class="pe-meta">연속 <b>${c}</b>일 · 최고 <b>${b}</b>일${adaptive ? ` · 이번 주 <b>${res.ctx.counts(e.id).get(wk) || 0}</b>/${config.plan.passDays}일` : ''}</span></div>` +
          `<div class="pe-bar" role="img" aria-label="${esc(e.name)} 30일 달성률 ${p === null ? '없음' : p + '%'}"><i style="width:${p || 0}%"></i></div>` +
          `<span class="pe-pct">${p === null ? '–' : p + '%'}</span></li>`
        );
      })
      .join('');
  }

  /** 이번 주 습관: 요일마다 계획(테두리)과 한 것(채움), 계획 달성률, 근력·연속·운동한 날·이정표 타일 */
  function renderHabit(state, ctx) {
    const { days, today, config } = state;
    const h = weekHabit(days, today, config, ctx.exs);
    const streak = habitWeekStreak(days, today, config, ctx.exs);
    const ms = milestones(days, ctx.exs, today);
    const mark = (kind, planned, done, label) =>
      planned || done ? `<i class="hm ${kind}${done ? ' on' : ''}${planned ? '' : ' extra'}" aria-hidden="true"></i>` + `<span class="sr">${label} ${done ? '함' : '안 함'}</span>` : '';
    $('#habitWeek', root).innerHTML = h.days
      .map((d) => {
        const empty = !d.plan.strength && !d.plan.recover && !d.strength && !d.recover;
        return (
          `<li class="${d.date === today ? 'today' : ''}${d.date === (picked || today) ? ' sel' : ''}${d.future ? ' future' : ''}${empty ? ' off' : ''}">${d.future ? '' : `<button type="button" class="hw-btn" data-pick="${d.date}" aria-label="${labelMD(d.date)} 기록 보기"></button>`}` +
          `<span class="hw-dow">${dowName(d.date)}</span>` +
          `<span class="hw-marks">${mark('str', d.plan.strength, d.strength, '근력')}${mark('rec', d.plan.recover, d.recover, '회복')}${empty ? '<span class="hw-rest">쉼</span>' : ''}</span></li>`
        );
      })
      .join('');
    $('#habitRate', root).innerHTML = h.rate === null ? '' : `계획 <b>${h.done}/${h.planned}</b> · ${h.rate}%`;
    // 이번 주 링(Apple 피트니스처럼): 근력 횟수. 계획을 채우면 링이 닫힘
    const strPct = h.strengthPlanned ? Math.min(1, h.strengthDone / h.strengthPlanned) : 0;
    const c = 2 * Math.PI * 32;
    const rings = `<svg class="rings" viewBox="0 0 80 80" width="88" height="88" role="img" aria-label="이번 주 근력 ${Math.round(strPct * 100)}%">` +
      `<circle class="rg-track str" cx="40" cy="40" r="32"/><circle class="rg str" cx="40" cy="40" r="32" stroke-dasharray="${c.toFixed(1)}" stroke-dashoffset="${(c * (1 - strPct)).toFixed(1)}"/></svg>`;
    // 지난주 같은 때와 비교: 늘었으면 칭찬, 줄었으면 지난주 값만 담담하게(Strava 주간 스냅샷의 ‘기분이 상한다’는 비판을 피함)
    const vs = vsLastWeek(days, today, config, ctx.exs);
    const cmp = vs.strength > 0 ? `지난주 이맘때보다 근력 <b>+${vs.strength}회</b>` : vs.beforeStrength ? `지난주 이맘때: 근력 ${vs.beforeStrength}회` : '';
    $('#habitBento', root).innerHTML =
      `<div class="tile wide week">${rings}<dl class="ring-legend">` +
      `<div class="str"><dt>근력</dt><dd>${h.strengthDone}<small> / ${h.strengthPlanned}회</small></dd></div>` +
      `</dl>${cmp ? `<p class="tsub cmp">${cmp}</p>` : ''}</div>` +
      `<div class="tile"><span class="tl">습관 연속</span><span class="tv">${streak}<small>주</small></span></div>` +
      `<div class="tile"><span class="tl">운동한 날</span><span class="tv">${ms.nDays}<small>일</small></span></div>` +
      milestoneTile(ms);
  }

  /** 이정표: 이룬 것(최근 세 개)과 가장 가까운 다음 이정표까지 남은 양 */
  function milestoneTile(ms) {
    if (!ms.earned.length && !ms.next) return '';
    const got = ms.earned.slice(-3).map((m) => `<li class="ms-badge ${m.kind}">${esc(m.label)}</li>`).join('');
    const next = ms.next
      ? `<p class="ms-next"><span>다음: <b>${esc(ms.next.label)}</b>까지 ${esc(ms.next.left)}</span><i class="ms-bar" style="--p:${Math.round(ms.next.pct * 100)}%" aria-hidden="true"></i></p>`
      : '<p class="ms-next">모든 이정표를 이뤘어요</p>';
    return `<div class="tile wide ms"><span class="tl">이정표 <small>${ms.earned.length}개</small></span>${got ? `<ul class="ms-list">${got}</ul>` : ''}${next}</div>`;
  }

  /** 고른 날 기록 카드: 총 시간, 운동 시작–종료 시각, 종목별 한 것, 소감·감사 */
  function dayCardHtml(state, ctx, date) {
    const day = state.days[date];
    const sessions = (day && day.sessions) || [];
    const total = (day && day.workSec) || 0;
    const live = activeSessionDate() === date; // 재는 중인 운동은 종료해야 합산되므로 ‘운동 중’으로 알림
    const timeText = total ? `총 ${fmtKo(total)}${live ? ' · 운동 중' : ''}` : live ? '운동 중' : '시간 기록 없음';
    const list = state.config.exercises
      .map((ex) => ({ ex, v: store.view(date, ex, undefined, { aggregate: true }) }))
      .filter(({ ex, v }) => ex.active !== false || v.done || v.setsDone);
    const has = list.some(({ v }) => v.done || v.setsDone);
    const rowsHtml = (list) =>
      '<ul class="dayex">' +
      list
        .map(({ ex, v }) => {
          const unit = (UNITS[ex.unit] || UNITS.reps).label === '초' ? '초' : '';
          const reps = `${v.count}${unit}`;
          // 세트마다 개수가 달랐으면 ‘15·15·12’처럼 세트별로 보여 줌(세트 기록이 있는 날만)
          const each = day?.log?.some((x) => x.ex === ex.id) ? setsOf(day, ex.id) : [];
          const uneven = each.length > 1 && each.some((n) => n !== each[0]);
          const val = uneven
            ? `${each.join('·')}${unit}${v.done ? '' : `/${v.sets}세트`}`
            : v.done ? `${reps}${v.setsKnown ? `×${v.sets}` : ''}` : v.setsDone ? `${reps}×${v.setsDone}/${v.sets}` : '–';
          const kg = kgOf(day, ex.id);
          return `<li class="${v.done ? 'done' : v.setsDone ? 'part' : ''}"><span>${esc(ex.name)}</span><b>${val}${kg ? ` · ${kg}kg` : ''}</b></li>`;
        })
        .join('') +
      '</ul>';
    const rounds = day?.rounds?.length ? [...day.rounds, { entries: day.activeEntries || {} }] : day?.sessionClosed ? [{ entries: day.entries || {} }] : [];
    const roundHtml = rounds.length ? '<div class="round-history"><h3 class="sec">운동 회차별 기록</h3>' +
      rounds.map((round, index) => {
        const checked = state.config.exercises
          .filter((ex) => round.entries?.[ex.id]?.done || round.entries?.[ex.id]?.setsDone)
          .map((ex) => {
            const v = round.entries[ex.id];
            const number = v.done ? (v.sets || ex.sets) : v.setsDone;
            return `<li><span>${esc(ex.name)}</span><b>${v.count ?? v.target ?? ex.base}${(UNITS[ex.unit] || UNITS.reps).label} × ${number}세트${v.done ? ' 완료' : ''}</b></li>`;
          }).join('');
        return `<details class="round-details"><summary>${index + 1}회차 ${index < rounds.length - 1 || day?.sessionClosed ? '종료' : '진행 중'} · ${checked ? '운동 기록' : '체크 없음'}</summary>${checked ? `<ul class="dayex">${checked}</ul>` : '<p class="sub">체크한 운동이 없어요.</p>'}</details>`;
      }).join('') + '</div>' : '';
    const checks = normalizeRoutineChecks(day?.routine);
    const minis = normalizeRoutineMini(day?.routineMini, checks);
    // 예전 기록에는 항목 id만 있어 지금 시간표에 없는 항목은 개수로 남깁니다.
    const completed = routineFor(state.config, date, day).filter((v) => checks.includes(v.id));
    const removed = checks.length - completed.length;
    const keepOpen = $('.day-routines[open]', root)?.dataset.day === date;
    const routines = checks.length ? `<details class="record-fold day-routines" data-day="${date}"${keepOpen ? ' open' : ''}>
      <summary>완료한 루틴</summary>
      <ul>${completed.map((v) => `<li>${icon('check', 16)}<span>${esc(v.title)}</span>${minis.includes(v.id) ? '<b>2분 버전</b>' : ''}</li>`).join('')}
      ${removed ? `<li>${icon('check', 16)}현재 시간표에 없는 항목 ${removed}개</li>` : ''}</ul>
      <p>항목 이름은 현재 시간표 기준이에요.</p>
    </details>` : '';
    const kg = normalizeBodyKg(day?.bodyKg);
    const facts = [
      checks.length && `루틴 ${routineTally(state, date)} 완료${minis.length ? ` (2분 버전 ${minis.length}개)` : ''}`,
      kg !== null && `몸무게 ${kg.toFixed(1)}kg`,
    ].filter(Boolean);
    const note = (day && day.note) || {};
    const st = (day && day.stretch) || {};
    const stretchText = st.pre && st.post ? '운동 전 · 후' : st.pre ? '운동 전' : st.post ? '운동 후' : '';
    const rest = ctx.rest.has(parse(date).getDay());
    const times = sessions.map((x) => `${clock(x.s)} – ${clock(x.e)}`).join(', '); // 하루에 여러 번 했으면 구간이 모두 나열됨
    return (
      `<div class="day-head"><h2 class="sec">${labelMD(date)} <small>(${dowName(date)})${date === state.today ? ' · 오늘' : ''}</small></h2>` +
      `<span class="log-total${total || live ? '' : ' none'}">${timeText}</span></div>` +
      (times ? `<p class="log-time">${times}</p>` : '') +
      (facts.length ? `<p class="day-facts">${facts.map((v) => `<span>${v}</span>`).join('')}</p>` : '') +
      routines +
      (has ? rowsHtml(list) : `<p class="sub">${total || sessions.length ? '체크한 종목이 없어요.' : rest ? (day?.recover ? '회복하는 날이에요.' : '쉬는 날이에요.') : facts.length || day?.wrap || stretchText || note.feel || note.thanks ? '근력 운동 기록이 없어요.' : '기록이 없어요.'}</p>`) +
      roundHtml +
      (stretchText ? `<p class="note-line"><b>스트레칭</b> ${stretchText}</p>` : '') +
      (day?.recover ? `<p class="note-line rec"><b>회복</b> ${[day.recover.walk && `경사 걷기 ${RECOVER_WALK_MIN}분`, day.recover.stretch && `스트레칭 ${RECOVER_STRETCH_MIN}분`].filter(Boolean).join(' · ')}</p>` : '') +
      (note.feel ? `<p class="note-line"><b>소감</b> ${esc(note.feel)}</p>` : '') +
      (note.thanks ? `<p class="note-line"><b>감사</b> ${esc(note.thanks)}</p>` : '') +
      (wrapLabel(day?.wrap) ? `<p class="note-line"><b>마무리</b> ${wrapLabel(day.wrap)}</p>` : '') +
      `<div class="day-acts"><button type="button" class="btn ghost sm" data-routine-day="${date}">루틴 고치기</button>` +
      `<button type="button" class="btn ghost sm" data-edit="${date}">운동 고치기</button></div>`
    );
  }

  function renderCal(state) {
    const { today, days, config } = state;
    // 한 달 보기에서는 ‘오늘’ 자리를 늘 두어, 날짜를 누를 때 단추가 생기며 달력이 밀리지 않게 함
    const onToday = !picked || picked === today;
    $('#calToday', root).hidden = !expanded && onToday;
    $('#calToday', root).disabled = onToday && (!month || month === monthOf(today));
    const toggle = $('#calToggle', root);
    toggle.textContent = expanded ? '이번 주만' : '한 달 보기';
    toggle.setAttribute('aria-expanded', String(expanded));
    $('#calPrev', root).hidden = !expanded;
    $('#calNext', root).hidden = !expanded;
    if (!expanded) {
      $('#calTitle', root).textContent = '이번 주';
      $('#cal', root).innerHTML = calHtml(state, [mondayOf(today)]);
      return;
    }
    if (!month || month > monthOf(today)) month = monthOf(today);
    const first = monthOf(Object.keys(days).concat(config.startDate, picked || today, today).sort()[0]); // 기록이 시작된 달까지만 거슬러 감
    month = month < first ? first : month;
    const m = parse(month);
    $('#calTitle', root).textContent = `${m.getFullYear() === parse(today).getFullYear() ? '' : `${m.getFullYear()}년 `}${m.getMonth() + 1}월`; // 올해는 월만
    $('#calPrev', root).disabled = month <= first;
    $('#calNext', root).disabled = month >= monthOf(today);
    $('#cal', root).innerHTML = calHtml(state, weeksOfMonth(month), month);
  }

  window.addEventListener(SESSION_EVENT, () => last && render(last));

  /** 몸무게: 지금 값, 처음 대비 변화, 목표까지 남은 양, 최근 기록 선 그래프 */
  function renderBody(state) {
    const goal = state.config.bodyGoal ?? null;
    const sum = bodySummary(state.days, state.today, goal);
    if (weightDate.max !== state.today) {
      weightDate.value = state.today; // 어제 고른 지난 측정일이 남아 옛 기록을 덮지 않게
      weightDate.max = state.today;
      showStatus('');
    }
    if (document.activeElement !== weight) updateWeightField();
    weight.placeholder = sum ? sum.last.kg.toFixed(1) : '몸무게';
    if (document.activeElement !== goalInput) goalInput.value = goal !== null ? goal.toFixed(1) : '';
    $('#wtNow', root).innerHTML = sum ? `<small>${sum.last.date === state.today ? '오늘' : labelMD(sum.last.date)}</small> <b>${sum.last.kg.toFixed(1)}</b>kg` : '';
    $('#wtChart', root).innerHTML = sum ? bodySpark(bodySeries(state.days, state.today), goal) : '';
    const bar = $('#wtBar', root);
    bar.hidden = !(sum && sum.goal !== undefined);
    if (!bar.hidden) bar.firstElementChild.style.width = `${sum.pct}%`;
    let text;
    if (!sum) text = '아침에 잰 몸무게를 넣으면 흐름을 보여 드려요.';
    else {
      const parts = [];
      if (sum.count > 1) parts.push(`처음보다 <b>${fmtDelta(sum.change)}</b>`);
      if (sum.perWeek !== undefined) parts.push(`최근 주당 ${fmtDelta(sum.perWeek)}`);
      if (sum.goal !== undefined) parts.push(Math.abs(sum.left) < 0.05 ? '<b>목표 도달</b>' : `목표 ${sum.goal.toFixed(1)}kg까지 <b>${Math.abs(sum.left).toFixed(1)}kg</b>`);
      text = parts.length ? parts.join(' · ') : '내일도 같은 시간에 재 보세요.';
    }
    $('#wtSummary', root).innerHTML = text;
  }

  function render(state) {
    last = state;
    // 기록·설정·날짜·고른 날이 바뀌었을 때만 다시 그림 (저장 상태 문구 같은 변화에는 그대로 둠)
    const next = `${state.daysRev}:${state.configRev}:${state.today}:${picked || ''}:${expanded}:${month || ''}:${activeSessionDate() || ''}`;
    if (next === key) return;
    key = next;
    if (picked && (picked > state.today || (!expanded && picked < mondayOf(state.today)))) picked = null; // 자정 지나 날짜가 바뀐 경우 등

    const exs = store.activeExercises();
    const ctx = { exs, ids: exs.map((e) => e.id), rest: new Set(state.config.restDays || []) };
    const hasRecord = Object.entries(state.days).some(([date, day]) => date <= state.today && (
      day.workSec > 0 || day.sessions?.length || day.recover || day.note?.feel || day.note?.thanks ||
      Object.values(day.entries || {}).some((entry) => entry.done || entry.setsDone > 0)
    ));
    root.closest('.page')?.classList.toggle('history-empty-state', !hasRecord);
    $('#firstRecord', root).dataset.edit = state.today;
    $('#historyMore', root).hidden = !hasRecord && !state.config.program;
    $('#historySummary', root).hidden = !hasRecord;
    $('#historyPerExercise', root).hidden = !hasRecord;
    const current = state.days[state.today];
    const hasDaily = current?.routine?.length || current?.wrap || current?.bodyKg || current?.stretch?.pre || current?.stretch?.post;
    const hasRoutine = Object.entries(state.days).some(([date, day]) => date <= state.today && day.routine?.length);
    const showDay = hasRecord || hasRoutine || hasDaily || picked || activeSessionDate();
    $('#dayCard', root).hidden = !showDay;
    $('#emptyHistory', root).hidden = !!showDay;
    renderCal(state);
    $('#dayCard', root).innerHTML = dayCardHtml(state, ctx, picked || state.today);
    renderStats(state, ctx);
    renderSteady(state);
    $('#habitBox', root).hidden = !hasRecord && !state.config.program;
    renderHabit(state, ctx);
    renderBody(state);
  }
  return render;
}

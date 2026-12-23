// 머리말의 운동 스톱워치: ▶ 운동 시작 / ■ 종료, 중지·재개, 초기화(지금 재는 시간만) 버튼.
// 시작하면 시간이 흐르고, 종료하면 잰 시간을 그날 총 운동시간에 기록합니다. 재는 동안 화면이 꺼지지 않게 요청합니다.
// 화면 조각(버튼들)은 today.js의 머리말에 있고, 여기서는 그 버튼들의 동작과 표시만 맡습니다.

import { createSession, fmtClock, fmtKo } from '../session.js';
import { playSound } from '../sound.js';
import { setScreenAwake } from '../screen-awake.js';
import { MAX_SESSIONS } from '../model.js';
import { $, esc, haptic } from './dom.js';
import { icon } from './icon.js';
import { EV, emit, on } from '../events.js';
import { normalizeRoutineChecks, routineFor, toMin } from '../routine.js';

/** 돌려주는 값: render(저장 상태가 바뀔 때 다시 그림), autoStart(세트 체크 전후 상태를 받아 첫 세트면 시작) */
export function mountWorkbar(root, store, { showUndo = () => {}, dismissUndo = () => {} } = {}) {
  const { actions } = store;
  const options = root.querySelector('.work-extra');
  const week = root.querySelector('.exercise-week');
  const page = root.closest('.page');
  const weeklyCard = $('#weeklyCard', root);
  const weeklyAnchor = document.createComment('weekly workout');
  weeklyCard.before(weeklyAnchor);
  const secondary = [...root.querySelectorAll('#weekLabel, .prog, #recNote, #levelNote')].map(node => {
    const anchor = document.createComment('workout');
    node.before(anchor);
    return { node, anchor };
  });
  function syncRest() {
    page?.classList.toggle('rest-compact', root.classList.contains('session-complete') && !options.open);
  }
  options.addEventListener('toggle', syncRest);

  function showResult(complete) {
    if (root.classList.contains('session-complete') === complete) return;
    root.classList.toggle('session-complete', complete);
    if (complete) {
      week.prepend(...secondary.map(item => item.node));
      options.before(weeklyCard);
    } else {
      for (const { node, anchor } of secondary) anchor.after(node);
      weeklyAnchor.after(weeklyCard);
    }
    $('#resultMetric', root).hidden = !complete;
    $('#resultTimeLabel', root).hidden = !complete;
    syncRest();
  }

  const session = createSession();
  let workTick = 0;
  // 회차 도중(체크한 것이 있을 때) 초기화했는지. 그 회차에서는 다음 세트를 체크해도 다시 켜지 않음
  let cancelledMidRound = false;

  const wakeOwner = Symbol('workout-session');

  // 오늘 체크한 세트·완료를 모두 되돌리면 진행 중인 타이머만 취소하고 저장된 운동시간은 보존합니다.
  let prevProgress = null; // { date, any }
  function resetTimeIfCleared() {
    const state = store.state;
    if (!state.ready) return;
    const any = store.hasProgress(state.selected, { current: true }); 
    const was = prevProgress && prevProgress.date === state.selected && prevProgress.any;
    prevProgress = { date: state.selected, any };
    if (!was || any || state.selected !== state.today) return;
    if (session.running) {
      ticking(false);
      session.cancel();
    }
    // 체크를 되돌리는 것은 시간 기록 삭제가 아닙니다. 저장된 운동시간은 명시적으로 초기화할 때만 지웁니다.
    emit(EV.progressCleared);
  }

  /** 종목을 모두 마쳤는데 하루 탭에 체크한 운동이 하나도 없을 때 함께 완료할 항목: 운동을 끝낸 시각까지 시작한 것 중 마지막, 없으면 그날 첫 운동 */
  function openRoutine() {
    const { config, days, today } = store.state;
    const day = days[today];
    const checks = normalizeRoutineChecks(day?.routine);
    const moves = routineFor(config, today, day).filter((v) => v.kind === 'move');
    if (moves.some((v) => checks.includes(v.id))) return undefined;
    const end = new Date(day?.sessions?.at(-1)?.e || Date.now());
    return moves.filter((v) => toMin(v.t) <= end.getHours() * 60 + end.getMinutes()).at(-1) || moves[0];
  }

  function renderWork() {
    resetTimeIfCleared();
    const state = store.state;
    const running = session.running;
    const paused = session.paused;
    page?.classList.toggle('work-active', running || (store.hasProgress(state.selected, { current: true }) && !store.isSessionClosed()));
    const wTime = $('#wTime', root);
    const btn = $('#wBtn', root);
    const pauseBtn = $('#wPause', root);
    const cancelBtn = $('#wCancel', root);
    const total = (state.days[state.selected] && state.days[state.selected].workSec) || 0;
    const round = (state.days[state.today]?.rounds?.length || 0) + 1;
    const brandState = $('#brandState', root);
    const stage = running ? (paused ? '일시정지' : '진행 중') : state.ready && state.selected === state.today && store.allDone() ? '완료' : state.ready && state.selected === state.today && store.isSessionClosed() ? '종료' : '준비';
    brandState.textContent = `${round}회차 ${stage}`;
    brandState.hidden = stage === '준비' && round === 1; // 첫 회차를 시작하기 전에는 알릴 상태가 없어 숨김
    brandState.classList.toggle('active', running && !paused);
    brandState.classList.toggle('done', !running && stage === '완료');
    wTime.textContent = running ? fmtClock(session.elapsed()) : total ? `총 ${fmtKo(total)}` : '';
    wTime.classList.toggle('running', running);
    wTime.classList.toggle('paused', paused);
    if (btn.dataset.running !== String(running)) {
      btn.dataset.running = String(running);
      btn.innerHTML = running ? `${icon('stop', 18)}종료` : `${icon('play', 18)}운동 시작`;
    }
    btn.classList.toggle('stop', running);
    btn.disabled = !state.ready;
    // 지난 날을 고치는 중에는 시작 버튼을 숨김 (시간은 늘 오늘 기록으로 들어가므로 헷갈리지 않게)
    btn.hidden = !running && state.selected !== state.today;
    const again = $('#wAgain', root);
    const action = $('#roundAction', root);
    const roundsDone = state.days[state.today]?.rounds?.length || 0;
    const canRepeat = !running && state.selected === state.today && store.isSessionClosed() && roundsDone < MAX_SESSIONS - 1;
    action.hidden = !canRepeat;
    const complete = canRepeat && store.allDone();
    showResult(complete);
    if (complete) {
      const count = store.activeExercises().length;
      $('#resultCount', root).textContent = `${count}/${count}`;
      wTime.textContent = fmtKo(total);
    }
    again.disabled = !state.ready;
    const linked = complete ? openRoutine() : null;
    const link = $('#wRoutine', root);
    link.hidden = !linked;
    if (linked) {
      link.dataset.id = linked.id;
      link.innerHTML = `${icon('check', 18)}<span>하루 탭 ‘${esc(linked.title)}’도 완료</span>`;
    }
    if (canRepeat) {
      brandState.hidden = true; // 아래 '○회차를 마쳤어요' 줄이 같은 말을 하므로 머리말 알약은 숨김
      $('#roundSummary', root).textContent = `${roundsDone + 1}회차를 ${store.allDone() ? '마쳤어요' : '종료했어요'}`;
      btn.hidden = true;
    }
    // 오늘 운동을 모두 마쳤는데 시간을 재는 중이면 종료 버튼을 강조해 기록하도록 안내
    const finished = running && state.selected === state.today && store.allDone();
    btn.classList.toggle('ready', finished);
    btn.setAttribute('aria-label', finished ? '운동을 모두 마쳤어요. 눌러서 운동을 끝내고 총 운동시간 기록' : running ? '운동 종료하고 총 운동시간 기록' : '운동 시작 (시간이 흐릅니다)');
    // 재는 동안에만 중지·초기화가 보임. 재는 중에는 날짜 대신 시간을 크게 보여 줌
    pauseBtn.hidden = !running;
    cancelBtn.hidden = !running;
    pauseBtn.textContent = paused ? '계속' : '일시정지';
    pauseBtn.classList.toggle('resume', paused); // 멈춰 있으면 '재개'를 눈에 띄게
    pauseBtn.setAttribute('aria-label', paused ? '운동 시간 이어서 재기' : '운동 시간 잠시 멈추기');
    root.querySelector('.headline').classList.toggle('working', running);
    setScreenAwake(wakeOwner, running && !paused);
  }
  function ticking(on) {
    clearInterval(workTick);
    workTick = on ? setInterval(renderWork, 1000) : 0;
  }
  function finishWork({ sound = true } = {}) {
    if (!session.running) return;
    ticking(false);
    const done = session.stop(); // 멈춘 시각을 먼저 확정해 중복 저장 방지
    emit(EV.ended); // 명시적 운동 종료 시 휴식 타이머도 즉시 중지
    if (done) {
      actions.addWorkSec(done.date, done.sec, { s: done.s, e: done.e });
      actions.closeSession(done.date);
    }
    if (sound) playSound('stop');
    renderWork();
  }
  $('#wBtn', root).addEventListener('click', () => {
    haptic();
    if (session.running) finishWork();
    else {
      startWork();
      playSound('start');
      renderWork();
    }
  });
  // 마지막 세트 완료 시 운동시간도 자동 종료하고 기록합니다.
  // 완료 팡파르와 종료 효과음이 겹치지 않도록 별도 종료음은 내지 않습니다.
  on(EV.allDone, () => {
    if (!store.state.ready || store.state.selected !== store.state.today || !store.allDone()) return;
    finishWork({ sound: false });
    actions.closeSession();
  });
  $('#wAgain', root).addEventListener('click', () => {
    if (session.running || !actions.startAnotherSession()) return;
    startWork();
    playSound('start');
    renderWork();
  });

  $('#wRoutine', root).addEventListener('click', (ev) => {
    haptic();
    actions.toggleRoutine(ev.currentTarget.dataset.id);
    renderWork();
  });

  function startWork() {
    dismissUndo();
    session.start(store.state.today);
    ticking(true);
  }
  // 지금 회차의 첫 세트를 마치면 '운동 시작'을 대신 눌러 줌 (이미 재는 중이거나, 종료한 회차이거나, 지난 날을 고치는 중이면 그대로)
  // fresh: 이 체크 전 지금 회차에 체크한 것이 하나도 없었는지. 오늘 앞서 운동 시간을 기록했어도 새로 시작하는 회차면 자동으로 시작합니다.
  function autoStart(before, after, { fresh = false } = {}) {
    const state = store.state;
    const day = state.days[state.today];
    const recorded = !!(day && (day.workSec || (day.sessions && day.sessions.length)));
    // 회차 도중(이미 체크한 것이 있음)에 시간을 기록·취소한 뒤라면 일부러 멈춘 것이므로 다시 켜지 않음
    if (fresh && state.selected === state.today) cancelledMidRound = false;
    else if (recorded || cancelledMidRound) return;
    if (after.setsDone <= before.setsDone || session.running || store.isSessionClosed() || state.selected !== state.today || !state.ready) return;
    startWork();
    renderWork();
  }
  // 중지: 시간이 멈추고(기록은 안 함), 재개하면 이어서 흐름
  $('#wPause', root).addEventListener('click', () => {
    haptic();
    if (session.paused) {
      session.resume();
      ticking(true);
    } else {
      session.pause();
      ticking(false);
    }
    renderWork();
  });
  // 초기화: 지금 재는 시간만 기록하지 않고 버림. 이미 기록된 운동시간(앞 회차 등)은 건드리지 않음
  $('#wCancel', root).addEventListener('click', () => {
    haptic();
    ticking(false);
    const st = store.state;
    const saved = session.snapshot();
    const wasCancelled = cancelledMidRound;
    cancelledMidRound = st.selected === st.today && store.hasProgress(st.today, { current: true });
    session.cancel();
    renderWork();
    // ‘종료’ 바로 옆이라 잘못 누를 수 있음: 5초 동안 되돌릴 수 있게
    showUndo('운동 시간을 초기화했어요', () => {
      if (!session.restore(saved)) return;
      cancelledMidRound = wasCancelled;
      ticking(!session.paused);
      renderWork();
    });
  });
  // 화면을 다시 켰을 때 흐른 시간을 바로 보여 줌
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) renderWork();
  });
  if (session.running && !session.paused) ticking(true); // 새로고침·재실행 뒤에도 이어서 잼 (중지해 둔 것은 멈춘 채로)

  return { render: renderWork, autoStart };
}

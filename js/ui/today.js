// 머리말(날짜·진행)과 오늘의 운동 체크 행

import { LEVEL_ORDER, LEVELS } from '../config.js';
import { addDays, dowName, labelMD, diffDays, mondayOf, parse, DOW } from '../dates.js';
import { isRecoveryWeek, weekIndex } from '../progression.js';
import { currentStreak, isComplete } from '../stats.js';
import { $, esc, haptic } from './dom.js';
import { icon } from './icon.js';
import { mountLoginNote } from './login-note.js';
import { mountSoundButton, soundFor } from './sound-ui.js';
import { mountWorkbar } from './workbar.js';
import { createRow, paintRow } from './exercise-row.js';
import { openSwap } from './swap.js';
import { mountRunbar } from './runbar.js';
import { enableRowDrag } from './row-drag.js';
import { EV, emit } from '../events.js';
import { readJson, writeJson } from '../local-store.js';
import { fmtRunTime, isTreadPlace, kmFrom, lastPlace, RUN_PLACES, RUN_DEFAULT_MIN, RUN_MIN_PRESETS, RUN_MORE_MAX, RUN_MORE_PRESETS, RUN_SPEED_PRESETS, runLine, runTotal, zone2 } from '../run.js';
import { applyProgram, MINI_RUN_MIN, planFor, planOn, RECOVER_STRETCH_MIN, RECOVER_WALK_MIN, recoveredOn, weekHabit } from '../program.js';
import { ONBOARD_KEY, onboardOpen, openOnboard } from './onboard.js';


// 스트레칭 버튼 앞의 체크 표시(했으면 채워진 동그라미 안의 ✓)
const PROGRAM_NOTE_KEY = 'workout-check:program-note';
const ROUTINE_NOTE_KEY = 'workout-check:routine-note'; // ‘내 루틴’ 안내를 닫았는지
const REVIEW_KEY = 'workout-check:review'; // 월요일 ‘지난주 돌아보기’를 확인한 주(월요일 날짜)
const STRETCH_ICON = `<span class="stretch-mark material-stack">${icon('circle', 22)}${icon('check', 15, 'tick')}</span>`;

export function mountToday(root, store) {
  const { actions } = store;
  let rowsKey = '';
  let rows = new Map();
  let picked = null; // 직접 고른 지금 할 종목 { date, id }: 마치면 풀려 다시 마치지 않은 첫 종목으로

  root.innerHTML = `
    <div class="topbar">
      <div class="brandline">
        <img class="brand-symbol" src="icons/icon-192.png" width="32" height="32" alt="">
        <svg class="brand-name" role="img" aria-label="Repday"><use href="#wordmark"/></svg>
        <span class="brand-state" id="brandState" hidden>운동 준비</span>
        <h1 class="brand-date" id="dateLabel" tabindex="-1"></h1>
      </div>
      <div class="subhead" id="subhead">
        <button type="button" class="sub-back" id="subBack">${icon('back', 22)}<span>오늘</span></button>
        <h2 class="sub-title" id="subTitle" tabindex="-1"></h2>
        <span class="sub-stat" id="subStat"></span>
      </div>
      <button type="button" class="snd quick" id="sndQuick" aria-pressed="true"></button>
    </div>
    <header class="head">
      <div class="headline">
        <div class="hdate">
          <p class="eyebrow" id="weekLabel"></p>
          <p class="status" id="status" role="status" aria-live="polite" hidden></p>
          <span class="wtime" id="wTime" aria-live="off"></span>
        </div>
        <div class="work">
          <button type="button" class="wsec" id="wPause" hidden>중지</button>
          <button type="button" class="wbtn" id="wBtn">${icon('play', 18)}운동 시작</button>

          <button type="button" class="wsec wcancel" id="wCancel" hidden aria-label="지금 재는 시간만 기록하지 않고 초기화">초기화</button>
        </div>
      </div>
      <div class="round-action" id="roundAction" hidden>
        <span class="round-summary" id="roundSummary"></span>
        <button type="button" class="round-repeat" id="wAgain">운동 한 번 더 하기 ${icon('repeat', 18)}</button>
      </div>
      <div class="prog">
        <div class="levels" id="levels" role="group" aria-label="오늘 난이도">
          ${LEVEL_ORDER.map((k) => `<button type="button" data-level="${k}" aria-pressed="false">${LEVELS[k].label}</button>`).join('')}
        </div>
        <div class="segs" id="segs" role="progressbar" aria-label="오늘 운동 종목 완료" aria-valuemin="0" aria-valuemax="0" aria-valuenow="0"></div>
        <span class="progtext" id="progText"></span>
      </div>
      <p class="note warn" id="recNote" hidden></p>
      <div class="back login-note" id="loginNote" hidden>
        <span>이 기기에만 저장돼 있어요. 로그인하면 안전해요</span>
        <span>
          <button type="button" class="link" id="loginGo">로그인</button>
          <button type="button" class="link" id="loginLater">나중에</button>
        </span>
      </div>
      <div class="back program-note" id="programNote" hidden>
        <span>프로그램을 고르면 할 일이 정리돼요</span>
        <span>
          <button type="button" class="link" id="programGo">고르기</button>
          <button type="button" class="link" id="programLater">나중에</button>
        </span>
      </div>
      <div class="back program-note" id="routineNote" hidden>
        <span>내 루틴: 월~토 근력·Zone 2, 일요일은 회복</span>
        <span>
          <button type="button" class="link" id="routineGo">맞추기</button>
          <button type="button" class="link" id="routineLater">닫기</button>
        </span>
      </div>
      <div class="back" id="back" hidden>
        <span id="backText"></span>
        <button type="button" class="link" id="backBtn">오늘로 돌아가기</button>
      </div>
    </header>
    <section class="home" id="home" aria-label="오늘 할 일">
      <div class="home-review" id="homeReview" hidden><p id="reviewText"></p><button type="button" class="link" id="reviewOk">확인</button></div>
      <p class="home-done" id="homeDone" hidden>${icon('check', 22)}<span id="homeDoneText"></span></p>
      <p class="home-rest" id="homeRest" hidden>오늘은 쉬는 날이에요. 가볍게 걷거나 스트레칭하면 내일이 더 가벼워요.</p>
      <section class="hrec" id="homeRec" aria-labelledby="recTitle" hidden>
        <p class="hc-top"><span class="hc-title" id="recTitle">회복</span><span class="hc-stat" id="recStat"></span></p>
        <button type="button" class="rec-item" data-rec="walk" aria-pressed="false">${STRETCH_ICON}<span>경사 걷기 ${RECOVER_WALK_MIN}분<small>대화할 수 있는 속도로</small></span></button>
        <button type="button" class="rec-item" data-rec="stretch" aria-pressed="false">${STRETCH_ICON}<span>스트레칭 ${RECOVER_STRETCH_MIN}분<small>천천히 숨 쉬며</small></span></button>
      </section>
      <div class="hcards" id="hcards"></div>
      <p class="todo-nudge" id="todoNudge" hidden></p>
      <p class="todo-mini" id="todoMini" hidden><span id="miniText"></span><button type="button" class="link" id="miniBtn"></button></p>
      <ol class="hweek" id="hweek" aria-label="이번 주"></ol>
    </section>
    <p class="sub-note" id="strRest" hidden>오늘은 근력 쉬는 날이에요. 해도 괜찮지만 쉬는 것도 계획이에요.</p>
    <button type="button" class="stretch" id="stretchPre" data-kind="pre" aria-pressed="false">${STRETCH_ICON}<span>운동 전 스트레칭</span></button>
    <section aria-label="운동 체크" class="rows" id="rows"></section>
    <button type="button" class="stretch" id="stretchPost" data-kind="post" aria-pressed="false">${STRETCH_ICON}<span>운동 후 스트레칭</span></button>
    <button type="button" class="finish" id="strFinish" hidden>${icon('check', 20)}<span>근력 끝 · 오늘 화면으로</span></button>
    <section class="runbox" id="runBox" aria-label="달리기">
      <div class="run-body" id="runBody">
        <div class="run-head">
          <span class="run-title">달리기<small>Zone 2</small></span>
          <span class="run-sum" id="runSum"></span>
          <button type="button" class="undo" id="runUndo" hidden aria-label="달리기 기록 지우기">${icon('undo', 18)}</button>
        </div>
        <div class="chips places" id="runPlaces" role="group" aria-label="달린 곳">${Object.entries(RUN_PLACES).map(([k, v]) => `<button type="button" class="chip" data-place="${k}" aria-pressed="false">${v}</button>`).join('')}</div>
        <div class="run-timer" id="runTimer">
          <span class="run-clock" id="runClock" aria-live="off" hidden></span>
          <button type="button" class="run-go" id="runGo"></button>
          <div class="run-ctrl" id="runCtrl" hidden>
            <button type="button" class="wsec" id="runPause">중지</button>
            <button type="button" class="wsec wcancel" id="runDrop" aria-label="지금 재는 달리기를 기록하지 않고 취소">취소</button>
          </div>
          <p class="run-note" id="runNote" role="status" hidden></p>
        </div>
        <button type="button" class="run-done" id="runBtn" aria-pressed="false"></button>
        <div class="chips" id="runMinChips" role="group" aria-label="달린 시간 고르기">${RUN_MIN_PRESETS.map((m) => `<button type="button" class="chip" data-min="${m}" aria-pressed="false">${m}분</button>`).join('')}</div>
        <div class="chips" id="runSpeedChips" role="group" aria-label="러닝머신 속도 고르기" hidden>${RUN_SPEED_PRESETS.map((v) => `<button type="button" class="chip" data-speed="${v}" aria-pressed="false">${v}km/h</button>`).join('')}</div>
        <div class="run-detail" id="runDetail" hidden>
          <span class="run-field"><span>시간</span><input id="runMin" type="number" inputmode="numeric" min="0" max="1439" placeholder="0" aria-label="달린 시간(분)">분<input id="runSec" type="number" inputmode="numeric" min="0" max="59" placeholder="0" aria-label="달린 시간(초)">초</span>
          <span class="run-field"><span>거리</span><input id="runKm" type="number" inputmode="decimal" min="0" max="500" step="0.01" placeholder="0" aria-label="달린 거리(km)">km</span>
          <span class="run-field" id="runTread"><span>속도</span><input id="runSpeed" type="number" inputmode="decimal" min="0" max="25" step="0.1" placeholder="0" aria-label="러닝머신 속도(km/h)">km/h<span class="gap">경사</span><input id="runIncline" type="number" inputmode="decimal" min="0" max="15" step="0.5" placeholder="0" aria-label="러닝머신 경사(%)">%</span>
        </div>
        <div class="run-more" id="runMore" hidden>
          <p class="run-more-h"><span>한 번 더 달렸나요?</span><span class="run-more-total" id="runMoreTotal"></span></p>
          <div class="chips" id="runMoreChips" role="group" aria-label="한 번 더 달린 시간 더하기">${RUN_MORE_PRESETS.map((m) => `<button type="button" class="chip" data-more="${m}">+${m}분</button>`).join('')}</div>
          <ul class="run-more-list" id="runMoreList"></ul>
        </div>
        <p class="run-hint" id="runHint">숨이 조금 차도 대화할 수 있는 편한 속도로 달려요.</p>
      </div>
    </section>
    <button type="button" class="finish run" id="runFinish" hidden>${icon('check', 20)}<span>달리기 끝 · 오늘 화면으로</span></button>
    <span class="sr" id="nextNote" role="status"></span>`;

  mountSoundButton($('#sndQuick', root)); // 효과음 켜기/끄기: 운동 중에 설정 탭에 가지 않고 바로
  $('#backBtn', root).addEventListener('click', () => actions.goToday());
  // 프로그램을 아직 안 골랐으면 한 줄 안내(‘나중에’는 14일 숨김, 이 브라우저에만 기억)
  // 고르기: 기구·수준 두 질문으로 프로그램과 운동을 맞추는 시작 설정을 엶
  $('#programGo', root).addEventListener('click', () => openOnboard(store, { fresh: !Object.keys(store.state.days).length }));
  $('#programLater', root).addEventListener('click', () => {
    writeJson(PROGRAM_NOTE_KEY, { snoozeUntil: addDays(store.state.today, 14) });
    render(store.state);
  });

  // 내 루틴 안내: ‘맞추기’는 쉬는 요일·달리기 계획을 내 루틴으로 바꿔 저장(운동 목록은 그대로), ‘닫기’는 다시 띄우지 않음
  $('#routineGo', root).addEventListener('click', () => {
    if (!store.state.ready) return;
    writeJson(ROUTINE_NOTE_KEY, { done: true });
    actions.saveConfig(applyProgram(store.state.config, 'mine')).catch(() => {});
    haptic();
  });
  $('#routineLater', root).addEventListener('click', () => {
    writeJson(ROUTINE_NOTE_KEY, { done: true });
    render(store.state);
  });
  // 회복 날: 경사 걷기·스트레칭을 눌러 했다고 표시하고, 다시 누르면 취소
  $('#homeRec', root).addEventListener('click', (ev) => {
    const b = ev.target.closest('[data-rec]');
    if (!b || !store.state.ready) return;
    const { selected, days } = store.state;
    const on = !days[selected]?.recover?.[b.dataset.rec];
    if (actions.setRecover(selected, b.dataset.rec, on) && on) haptic();
  });

  // 스트레칭 버튼: 눌러 했다고 표시하고, 다시 누르면 취소(그날 기록에 남음)
  for (const b of root.querySelectorAll('.stretch[data-kind]')) {
    b.addEventListener('click', () => {
      if (!store.state.ready) return;
      const { selected } = store.state;
      const on = !(store.state.days[selected]?.stretch || {})[b.dataset.kind];
      if (actions.setStretch(selected, b.dataset.kind, on) && on) haptic();
    });
  }

  // 달리기 완료: 기본 30분으로 기록. 명시적으로 바쁜 날을 선택했으면 그 단축 목표로 기록.
  let pending = { date: '', place: '' }; // 달리기 전에 고른 곳(그날 완료할 때 함께 기록)
  // 달린 곳: 그날 직접 고른 곳 → 프로그램이 그 요일에 정해 둔 곳(내 루틴: 평일 회사·토요일 아파트 짐) → 지난번에 달린 곳
  const placeNow = () => (pending.date === store.state.selected && pending.place) || planOn(store.state.config, store.state.selected).place || lastPlace(store.state.days, store.state.selected);
  const defaultRunMin = (state) => {
    const day = state.days[state.selected];
    return day?.mini ? planFor(state.config, state.selected, day).runMin || RUN_DEFAULT_MIN : RUN_DEFAULT_MIN;
  };
  $('#runBtn', root).addEventListener('click', () => {
    if (!store.state.ready) return;
    const { selected } = store.state;
    if (store.state.days[selected]?.run?.done) return;
    const place = placeNow();
    if (actions.setRun(selected, { done: true, sec: defaultRunMin(store.state) * 60, ...(place ? { place } : {}) })) haptic();
  });
  $('#runUndo', root).addEventListener('click', () => {
    if (store.state.ready) actions.setRun(store.state.selected, { done: false });
  });
  $('#runMoreList', root).addEventListener('click', (ev) => {
    const b = ev.target.closest('button[data-i]');
    if (!b || !store.state.ready) return;
    const { selected } = store.state;
    const more = (store.state.days[selected]?.run?.more || []).filter((_, i) => i !== +b.dataset.i);
    actions.setRun(selected, { more });
  });
  $('#reviewOk', root).addEventListener('click', () => {
    writeJson(REVIEW_KEY, { seen: mondayOf(store.state.today) });
    render(store.state);
  });
  const num = (el) => {
    const v = parseFloat(el.value);
    return Number.isFinite(v) && v > 0 ? v : 0;
  };
  // 러닝머신 속도를 넣은 날은 시간을 바꾸면 거리도 속도 × 시간으로 다시 채움
  const curRun = () => store.state.days[store.state.selected]?.run || {};
  const withKm = (patch) => {
    const run = { ...curRun(), ...patch };
    return run.speed && ('speed' in patch || 'sec' in patch) ? { ...patch, km: kmFrom(run.speed, run.sec) || run.km || 0 } : patch;
  };
  const saveRunTime = () => actions.setRun(store.state.selected, withKm({ sec: Math.round(num($('#runMin', root)) * 60 + Math.min(59, num($('#runSec', root)))) }));
  $('#runSpeed', root).addEventListener('input', (ev) => actions.setRun(store.state.selected, withKm({ speed: num(ev.target) })));
  $('#runIncline', root).addEventListener('input', (ev) => actions.setRun(store.state.selected, { incline: num(ev.target) }));
  $('#runMin', root).addEventListener('input', saveRunTime);
  $('#runSec', root).addEventListener('input', saveRunTime);
  $('#runKm', root).addEventListener('input', (ev) => actions.setRun(store.state.selected, { km: num(ev.target) }));
  // 프리셋: 누르면 달렸다고 표시하면서 그 값을 넣음. 다시 눌러도 지우지 않음(실수로 값이 사라지지 않게, 지우기는 ↶)
  root.querySelector('#runBox').addEventListener('click', (ev) => {
    const chip = ev.target.closest('.chip');
    if (!chip || !store.state.ready) return;
    // 달린 곳: 누르면 그곳으로(달리기 전이면 고른 곳만 기억했다가 완료할 때 함께 기록)
    if (chip.dataset.place) {
      const { selected, days } = store.state;
      if (days[selected]?.run?.done) actions.setRun(selected, { place: chip.dataset.place });
      else {
        pending = { date: selected, place: chip.dataset.place };
        render(store.state);
      }
      return;
    }
    // 한 번 더 달리기: 누를 때마다 그 시간으로 달리기 한 번을 더함(지우기는 목록의 ✕)
    if (chip.dataset.more) {
      const { selected } = store.state;
      const more = store.state.days[selected]?.run?.more || [];
      if (more.length < RUN_MORE_MAX && actions.setRun(selected, { more: [...more, { sec: chip.dataset.more * 60 }] })) haptic();
      return;
    }
    const { selected } = store.state;
    const run = store.state.days[selected]?.run || {};
    const first = !run.done;
    if (!chip.dataset.min && !chip.dataset.speed) return;
    const patch = chip.dataset.min
      ? withKm({ sec: chip.dataset.min * 60 })
      : withKm({ speed: Number(chip.dataset.speed) });
    const place = first && placeNow();
    if (actions.setRun(selected, place ? { ...patch, place } : patch) && first) haptic();
  });

  // 화면 모드: 홈(근력·달리기 카드 두 장) → 카드를 누르면 그 운동만 하는 화면. 끝나면 홈으로
  let mode = 'home';
  function setMode(m) {
    const from = mode;
    mode = m;
    render(store.state);
    root.closest('.today-scroll')?.scrollTo?.(0, 0);
    // 포커스를 보이는 곳으로: 운동 화면은 제목, 홈으로 돌아오면 방금 나온 운동의 카드(숨는 버튼에 포커스가 남지 않게)
    if (m !== 'home') $('#subTitle', root).focus({ preventScroll: true });
    else $(`.hcard[data-go="${from}"]`, root)?.focus({ preventScroll: true });
  }
  $('#hcards', root).addEventListener('click', (ev) => {
    const b = ev.target.closest('[data-go]');
    if (b) setMode(b.dataset.go);
  });
  for (const id of ['#subBack', '#strFinish', '#runFinish']) $(id, root).addEventListener('click', () => setMode('home'));

  $('#miniBtn', root).addEventListener('click', () => {
    const { selected, days } = store.state;
    if (actions.setMini(selected, !days[selected]?.mini)) haptic();
  });

  $('#levels', root).addEventListener('click', (ev) => {
    const b = ev.target.closest('button[data-level]');
    if (b && !b.disabled) actions.setLevel(b.dataset.level);
  });

  const workbar = mountWorkbar(root, store);
  const runbar = mountRunbar(root, store, { place: () => placeNow(), onChange: () => render(store.state) });
  const renderLoginNote = mountLoginNote(root, store);

  /**
   * 홈: 근력·달리기 카드 두 장. 그날 하는지(계획), 얼마나 했는지, 끝났는지(✓)만 크게.
   * 계획한 것을 모두 마치면 위에 ‘오늘 할 일을 모두 마쳤어요’. 어제를 놓쳤으면 ‘두 번 연속 쉬지 않기’, 바쁜 날 한 줄
   */
  function renderHome(state, plan, run, done, total) {
    const { config, selected, today, days } = state;
    const program = !!config.program;
    const started = Object.values(days[selected]?.entries || {}).some((e) => e.done || e.setsDone > 0);
    const recPlanned = !!plan.recover;
    const strPlanned = (!program || plan.strength) && !recPlanned;
    const runPlanned = !!plan.runMin;
    // 근력 완료는 회차를 합쳐 봄: ‘한 번 더 하기’로 2회차를 시작해도 홈에서는 이미 끝낸 것으로 남음
    const res = store.resolver();
    const exs = store.activeExercises();
    const aggDone = exs.filter((e) => store.view(selected, e, res, { aggregate: true }).done).length;
    const strDone = total > 0 && (aggDone === total || days[selected]?.full === true);
    const round = days[selected]?.rounds?.length || 0;
    const roundOpen = selected === today && round > 0 && !store.isSessionClosed();
    const tread = !config.equipment || config.equipment.includes('tread');
    const tot = runTotal(run);
    // 지난번에 달린 곳을 카드에 보여 줌(어디서 달릴지 정해 두면 시작이 쉬움)
    // 내 루틴처럼 요일마다 곳·시각을 정해 둔 프로그램이면 그것을(‘11:30 회사 러닝머신’)
    const lp = plan.place || lastPlace(days, selected);
    const where = `${plan.time ? `${plan.time} ` : ''}${lp ? `${RUN_PLACES[lp]}${isTreadPlace(lp) ? ' 러닝머신' : ''}` : tread ? '러닝머신' : ''}`;
    const names = store.activeExercises().map((e) => e.name).join(' · ');
    const strStat = strDone ? `${icon('check', 18)}완료` : !strPlanned && !started ? (recPlanned ? '회복 날' : '쉬는 날') : `<b>${done}</b>/${total}`;
    const runStat = run ? `${icon('check', 18)}완료` : runPlanned ? `<b>${plan.runMin}</b>분` : '자유';
    const strSub = roundOpen ? `${round + 1}회차 하는 중 · ${done}/${total}` : strPlanned || started ? names || '운동을 설정에서 넣어 주세요' : recPlanned ? '오늘은 회복하는 날이에요' : '오늘은 쉬어도 좋아요';
    const runSub = runbar.running ? '달리는 중' : tot.count > 1 ? `${tot.count}회 · 합계 ${fmtRunTime(tot.sec)}${tot.km ? ` · ${Math.round(tot.km * 100) / 100}km` : ''}` : run ? runLine(run) || '달렸어요' : runPlanned ? `${where ? `${where} · ` : ''}대화할 수 있는 편한 속도` : recPlanned ? '회복 날 · 달리지 않아도 좋아요' : '계획 없는 날 · 달려도 좋아요';
    const pct = total ? Math.round(((strDone ? total : done) / total) * 100) : 0;
    const again = selected === today ? '<span class="hc-again">＋ 한 번 더</span>' : '';
    const card = (kind, title, stat, sub, isDone, off, extra = '') => // 끝난 카드에는 ‘＋ 한 번 더’(누르면 그 화면에서 이어서)
      `<button type="button" class="hcard ${kind}${isDone ? ' done' : ''}${off ? ' off' : ''}" data-go="${kind}" aria-label="${title} ${isDone ? '완료' : off ? '쉬는 날' : ''}, 누르면 ${title} 화면">` +
      `<span class="hc-top"><span class="hc-title">${title}</span><span class="hc-stat">${stat}</span></span>` +
      `<span class="hc-sub">${esc(sub)}</span>${extra}${isDone ? again : ''}<span class="hc-go" aria-hidden="true">${icon('next', 20)}</span></button>`;
    const strCard = card('str', '근력', strStat, strSub, strDone, !strPlanned && !started && !strDone, strPlanned || started ? `<span class="hc-bar" aria-hidden="true"><i style="width:${pct}%"></i></span>` : '');
    const runCard = card('run', '달리기', runStat, runSub, !!run, !runPlanned && !run);
    // 달리기만 하는 날은 달리기 카드를 위로
    $('#hcards', root).innerHTML = runPlanned && !strPlanned ? runCard + strCard : strCard + runCard;
    // 회복 날: 경사 걷기·스트레칭 두 가지를 카드 하나로(근력·달리기 카드는 아래에 흐리게 남겨 더 하고 싶은 날도 쉽게)
    const rec = days[selected]?.recover || {};
    const recDone = recoveredOn(days[selected]);
    $('#homeRec', root).hidden = !recPlanned;
    $('#homeRec', root).classList.toggle('done', recDone);
    $('#recStat', root).innerHTML = recDone ? `${icon('check', 18)}완료` : `<b>${(rec.walk ? 1 : 0) + (rec.stretch ? 1 : 0)}</b>/2`;
    for (const b of root.querySelectorAll('#homeRec [data-rec]')) {
      b.setAttribute('aria-pressed', String(!!rec[b.dataset.rec]));
      b.disabled = !state.ready;
    }
    const planned = strPlanned || runPlanned || recPlanned;
    const allDone = planned && (!strPlanned || strDone) && (!runPlanned || !!run) && (!recPlanned || recDone);
    $('#homeDone', root).hidden = !allDone;
    const streak = allDone && selected === today && !recPlanned ? currentStreak(days, today, exs, new Set(config.restDays || [])) : 0;
    $('#homeDoneText', root).textContent = `${selected === today ? '오늘 할 일을 모두 마쳤어요' : '그날 할 일을 모두 마쳤어요'}${streak > 1 ? ` · 연속 ${streak}일` : ''}`;
    // 계획이 하나도 없는 날(프로그램의 온전한 쉬는 날): 쉬는 것도 계획이라고 알림
    $('#homeRest', root).hidden = planned || started || !!run;
    renderWeek(state, exs);
    renderReview(state, exs);
    // 두 번 연속 놓치지 않기: 어제 계획이 있었는데 하나도 못 했고, 오늘 아직 아무것도 안 했을 때만(프로그램을 쓸 때)
    const y = addDays(today, -1);
    const yp = planOn(config, y);
    const yDay = days[y];
    const yMissed = program && y >= config.startDate && (yp.strength || yp.runMin) && !isComplete(yDay, store.activeExercises(), y) && !yDay?.run?.done && !yp.recover;
    const nudge = $('#todoNudge', root);
    nudge.hidden = !(selected === today && planned && !recPlanned && yMissed && !started && !run);
    nudge.textContent = '어제는 쉬었어요. 두 번 연속 쉬지 않도록 오늘은 짧게라도 해 봐요.';
    // 바쁜 날(2분 규칙): 근력은 종목마다 1세트, 달리기는 10분이면 그날 할 일을 한 것으로. 다 했으면 숨김
    const mini = !!days[selected]?.mini;
    const short = [strPlanned && '1세트', runPlanned && `${MINI_RUN_MIN}분`].filter(Boolean).join('·');
    const miniBox = $('#todoMini', root);
    miniBox.hidden = !(selected === today && planned && !recPlanned && (mini || !allDone));
    miniBox.classList.toggle('on', mini);
    $('#miniText', root).textContent = mini
      ? `바쁜 날 · ${[strPlanned && '근력 1세트', runPlanned && `달리기 ${MINI_RUN_MIN}분`].filter(Boolean).join(' · ')}`
      : '시간이 없는 날엔';
    $('#miniBtn', root).textContent = mini ? '되돌리기' : `${short}만 하기`;
    $('#miniBtn', root).disabled = !state.ready;
    return { strPlanned, strDone, recPlanned };
  }

  /** 홈 맨 아래 이번 주 7칸: 날마다 근력·달리기 점(했으면 채움, 계획이면 테두리). 사슬이 이어지는 게 보이게 */
  function renderWeek(state, exs) {
    const { config, today, selected, days } = state;
    const h = weekHabit(days, today, config, exs);
    const dot = (kind, did, plan) => `<i class="hw-dot ${kind}${did ? ' on' : plan ? ' plan' : ''}"></i>`;
    $('#hweek', root).innerHTML = h.days.map((d) => {
      const lbl = DOW[parse(d.date).getDay()];
      const ran = !!days[d.date]?.run?.done;
      const say = [d.strength && '근력', ran && '달리기', d.recover && '회복'].filter(Boolean).join('·') || (d.future ? '' : '쉼');
      // 회복 날은 근력·달리기 점 대신 회복 점 하나(했으면 채움)
      const dots = d.plan.recover && !d.strength && !ran ? dot('rec', d.recover, true) : `${dot('str', d.strength, d.plan.strength && config.program)}${dot('run', ran, d.plan.runMin)}`;
      return `<li class="${d.date === today ? 'today' : ''}${d.date === selected ? ' sel' : ''}${d.future ? ' future' : ''}" aria-label="${lbl}요일 ${say}"><span>${lbl}</span><span class="hw-dots">${dots}</span></li>`;
    }).join('');
  }

  /** 월~수요일 홈 맨 위: 지난주 돌아보기 한 줄(프로그램을 쓸 때, 확인하면 그 주에는 숨김) */
  function renderReview(state, exs) {
    const { config, today, days } = state;
    const box = $('#homeReview', root);
    const mon = mondayOf(today);
    const lastSun = addDays(mon, -1);
    const show = !!config.program && diffDays(today, mon) <= 2 && lastSun >= config.startDate && readJson(REVIEW_KEY).seen !== mon;
    box.hidden = !show;
    if (!show) return;
    const h = weekHabit(days, lastSun, config, exs, { wholeWeek: true });
    const good = h.rate !== null && h.rate >= 80;
    $('#reviewText', root).innerHTML = `<b>지난주</b> 근력 ${h.strengthDone}/${h.strengthPlanned}회 · 달리기 ${h.runMin}/${h.runPlanMin}분${h.rate !== null ? ` · 계획의 ${h.rate}%` : ''}<br><span>${good ? '잘 지켰어요. 이번 주도 이 흐름으로 가요.' : '괜찮아요. 이번 주는 바쁜 날 버튼으로라도 이어 가요.'}</span>`;
  }

  /* ---------- 초 단위 운동 스톱워치 (한 번에 한 종목) ---------- */

  let watch = null; // { id, startAt }
  let watchTick = 0;
  const elapsed = () => (watch ? Math.max(0, Math.round((Date.now() - watch.startAt) / 1000)) : 0);

  function showWatch() {
    for (const r of rows.values()) {
      if (!r.watch) continue;
      const on = !!watch && watch.id === r.ex.id;
      r.el.classList.toggle('timing', on);
      r.watch.textContent = on ? '종료' : '시작';
      r.watch.classList.toggle('stop', on);
      r.watch.setAttribute('aria-label', `${r.ex.name} 시간 재기 ${on ? '종료' : '시작'}`);
      if (on && document.activeElement !== r.cnt) r.cnt.value = elapsed();
    }
  }
  function startWatch(id) {
    if (!store.state.ready) return;
    if (watch) stopWatch();
    watch = { id, startAt: Date.now() };
    clearInterval(watchTick);
    watchTick = setInterval(showWatch, 250);
    showWatch();
  }
  function stopWatch() {
    if (!watch) return;
    const { id } = watch;
    const sec = Math.max(1, elapsed());
    watch = null;
    clearInterval(watchTick);
    showWatch();
    haptic();
    actions.setCount(id, sec);
  }

  // 종목 줄을 길게 눌러 끌면 순서를 바꿈(운동 중에도). 펼친 종목의 ↑↓는 키보드·화면 읽기용
  enableRowDrag($('#rows', root), {
    canDrag: () => store.state.ready,
    onStart: haptic,
    onDrop: (ids) => actions.setExerciseOrder(ids),
  });

  function buildRows(exs) {
    const box = $('#rows', root);
    if (watch) stopWatch(); // 목록이 바뀌기 전에 재던 시간은 기록하고 끝냄
    box.innerHTML = '';
    rows = new Map();
    for (const ex of exs) {
      const view = () => store.view(store.state.selected, ex);
      const step = (d) => actions.setCount(ex.id, view().count + d);
      const r = createRow(ex, {
        // 초 단위 운동: 시작을 누르고 종료를 누르면 잰 초를 이 세트의 실제 기록으로 넣음
        watch: () => (watch && watch.id === ex.id ? stopWatch() : startWatch(ex.id)),
        check() {
          const v = view();
          if (v.done) return;
          haptic();
          picked = { date: store.state.selected, id: ex.id }; // 체크한 종목이 지금 할 종목이 됨
          changeProgress(view, () => actions.setProgress(ex.id, v.setsDone + 1));
        },
        // 바꾸기: 고른 운동이 그 자리에 들어오고 바로 지금 할 종목이 됨
        swap() {
          openSwap(store, r.ex, (id) => {
            picked = { date: store.state.selected, id };
            haptic();
            render(store.state);
            const next = rows.get(id);
            $('#nextNote', root).textContent = `${next.ex.name}(으)로 바꿨어요`;
            next.check.focus({ preventScroll: true });
          });
        },
        undo() {
          const v = view();
          if (v.setsDone < 1) return;
          haptic();
          changeProgress(view, () => actions.setProgress(ex.id, v.setsDone - 1));
        },
        step,
        countTo: (n) => actions.setCount(ex.id, n),
        // 세트 수를 바꿔 종목이 완료되거나 다시 진행 중이 되면 체크와 똑같이 소리·완료 처리
        setsBy: (d) => changeProgress(view, () => actions.setSets(ex.id, view().sets + d)),
        setsTo: (n) => changeProgress(view, () => actions.setSets(ex.id, n)),
        raise() {
          haptic();
          actions.raiseWeight(ex.id);
        },
        // 지금 할 종목이 아닌 남은 종목을 누르면 그 종목을 지금 할 종목으로(크게 펼침)
        pick() {
          if (view().done || r.el.classList.contains('current')) return false;
          picked = { date: store.state.selected, id: ex.id };
          haptic();
          render(store.state);
          return true;
        },
      });
      r.el.dataset.id = ex.id;
      box.appendChild(r.el);
      rows.set(ex.id, r);
    }
    if (!exs.length) box.innerHTML = '<p class="empty">사용 중인 운동이 없습니다. 아래 운동 설정에서 추가해 주세요.</p>';
  }

  function reorderRows(exs) {
    const box = $('#rows', root);
    const next = new Map();
    for (const ex of exs) {
      const r = rows.get(ex.id);
      r.ex = ex;
      box.appendChild(r.el);
      next.set(ex.id, r);
    }
    rows = next;
  }

  /** 체크·세트 수 변경 공통: 바뀐 상태에 맞는 소리, 운동시간 자동 시작, 자동 휴식, 모두 완료 알림 */
  function changeProgress(view, change) {
    const before = view();
    const wasDone = store.allDone();
    const fresh = !store.hasProgress(store.state.selected, { current: true }); // 지금 회차의 첫 체크인지
    change();
    const after = view();
    soundFor(store, before, after);
    workbar.autoStart(before, after, { fresh });
    notifyRestStart(before, after);
    notifyAllDone(wasDone);
    if (!before.done && after.done && !store.allDone()) showNext();
  }

  /** 한 종목을 다 마치면 다음 종목(마치지 않은 첫 종목)이 화면에 보이게 넘기고, 화면 읽기에 알림.
      앱에서는 다시 그리기가 다음 프레임에 일어나므로, 펼쳐진 뒤에 넘깁니다. */
  function showNext() {
    const { selected } = store.state;
    const res = store.resolver();
    const next = [...rows.values()].find((r) => !store.view(selected, r.ex, res).done);
    if (!next) return;
    $('#nextNote', root).textContent = `다음 종목: ${next.ex.name}`;
    const calm = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
    const go = () => {
      try { next.el.scrollIntoView({ block: 'nearest', behavior: calm ? 'auto' : 'smooth' }); } catch { /* 지원하지 않는 환경 */ }
    };
    if (typeof requestAnimationFrame === 'function') requestAnimationFrame(go);
    else go();
  }

  /** 새로운 세트를 마치고 운동이 남았을 때만 자동 휴식을 요청합니다. */
  function notifyRestStart(before, after) {
    if (after.setsDone > before.setsDone && !store.allDone() &&
        !store.isSessionClosed() && store.state.selected === store.state.today) {
      emit(EV.setChecked, { exerciseDone: !before.done && after.done });
    }
  }

  /** 오늘 운동을 방금 모두 마쳤으면 알림(쉬는 중이던 휴식 타이머를 멈추게) */
  function notifyAllDone(wasDone) {
    if (!wasDone && store.allDone() && store.state.selected === store.state.today) emit(EV.allDone);
  }

  function render(state) {
    const exs = store.activeExercises();
    const key = exs.map((e) => `${e.id}:${e.name}:${e.unit}:${e.kg || ''}:${e.max || ''}:${e.lib || ''}`).join('|'); // 무게·상한·도감이 바뀌면 줄을 새로 그림
    if (key !== rowsKey) {
      const sameSet = (k) => k.split('|').sort().join('|');
      // 순서만 바뀌었으면 줄을 새로 만들지 않고 옮김: 재던 시간·펼친 상태·입력 중인 값이 그대로 남음
      if (rows.size && sameSet(key) === sameSet(rowsKey)) reorderRows(exs);
      else buildRows(exs);
      rowsKey = key;
    }

    const { config, selected, today } = state;
    const res = store.resolver();
    const w = weekIndex(selected, config.startDate);
    const dayNo = diffDays(selected, config.startDate) + 1;
    const rec = isRecoveryWeek(w, config.plan);

    $('#weekLabel', root).innerHTML =
      w >= 0
        ? `<span>${w + 1}주차 · ${dayNo}일째</span>${rec ? '<span class="tag">회복주</span>' : ''}`
        : `<span>시작 ${-dayNo + 1}일 전</span>`;
    $('#dateLabel', root).textContent = `${labelMD(selected)} ${dowName(selected)}요일`;

    // 지금 할 종목: 직접 고른 종목이 아직 남아 있으면 그 종목, 아니면 마치지 않은 첫 종목
    const pr = picked && picked.date === selected ? rows.get(picked.id) : null;
    if (picked && !(pr && !store.view(selected, pr.ex, res).done)) picked = null;
    let done = 0;
    let currentSeen = !!picked;
    for (const r of rows.values()) {
      const v = store.view(selected, r.ex, res);
      if (v.done) done++;
      // 무게 올리기 제안: 오늘, 아령 종목을 상한 개수로 모두 마쳤을 때
      const canRaise = selected === state.today && r.ex.kg > 0 && r.ex.max > 0 && v.done && v.count >= r.ex.max;
      paintRow(r, v, { current: picked ? r === pr : !v.done && !currentSeen, ready: state.ready, countValue: watch && watch.id === r.ex.id ? elapsed() : null, canRaise, canSwap: selected === state.today, planSets: state.days[selected]?.mini ? 1 : r.ex.sets });
      if (!v.done) currentSeen = true;
    }

    const stretch = state.days[selected]?.stretch || {};
    for (const b of root.querySelectorAll('.stretch[data-kind]')) {
      const on = !!stretch[b.dataset.kind];
      b.setAttribute('aria-pressed', String(on));
      b.disabled = !state.ready;
    }

    const run = state.days[selected]?.run;
    const plan = planFor(config, selected, state.days[selected]);
    // 화면 모드를 페이지에 표시: CSS가 홈·근력·달리기 화면에 맞는 것만 보여 줌(휴식 타이머·마무리 칸 포함)
    root.dataset.mode = mode;
    const page = root.closest('.page');
    if (page) page.dataset.mode = mode;
    const box = $('#runBox', root);
    box.classList.toggle('planned', !!plan.runMin && !run);
    box.classList.toggle('done', !!run);
    const btn = $('#runBtn', root);
    btn.setAttribute('aria-pressed', String(!!run));
    btn.disabled = !state.ready;
    btn.innerHTML = run ? `${icon('check', 20)}<span>달리기 완료</span>` : `<span>${defaultRunMin(state)}분 달리기 완료</span>`;
    $('#runUndo', root).hidden = !run;
    $('#runSum', root).textContent = run ? runLine(run) : ''; // 목표는 화면 머리와 완료 버튼에 이미 보임
    // 러닝머신이면 속도 프리셋과 속도·경사 칸. 거리는 직접 입력하거나 속도 × 시간으로 채움.
    const place = run?.place || placeNow();
    for (const c of root.querySelectorAll('#runPlaces .chip')) {
      c.setAttribute('aria-pressed', String(c.dataset.place === place));
      c.disabled = !state.ready;
    }
    const tread = (!config.equipment || config.equipment.includes('tread')) && place !== 'out';
    $('#runSpeedChips', root).hidden = !run || !tread;
    $('#runTread', root).hidden = !tread;
    $('#runDetail', root).hidden = !run;
    $('#runHint', root).hidden = !!run;
    runbar.render();
    // 한 번 더 달리기: 달린 뒤에만, 더한 기록 목록과 오늘 합계
    const tot = runTotal(run);
    $('#runMore', root).hidden = !run;
    $('#runMoreTotal', root).textContent = tot.count > 1 ? `오늘 ${tot.count}회 · 합계 ${fmtRunTime(tot.sec)}` : '';
    $('#runMoreList', root).innerHTML = (run?.more || []).map((m, i) => `<li><span>${i + 2}회 ${fmtRunTime(m.sec)}</span><button type="button" class="icon" data-i="${i}" aria-label="${i + 2}회 달리기 지우기">✕</button></li>`).join('');
    for (const c of root.querySelectorAll('#runMoreChips .chip')) c.disabled = !state.ready || (run?.more || []).length >= RUN_MORE_MAX;
    const hr = zone2(config.age);
    $('#runHint', root).textContent = `${hr ? `심박 ${hr.lo}~${hr.hi}회/분 · ` : ''}숨이 조금 차도 대화할 수 있는 편한 속도로 달려요.`;
    for (const c of root.querySelectorAll('#runBox .chip:not([data-more]):not([data-place])')) {
      const on = c.dataset.min ? run?.sec === c.dataset.min * 60 : run?.speed === Number(c.dataset.speed);
      c.setAttribute('aria-pressed', String(!!run && on));
      c.disabled = !state.ready;
    }
    // 적는 중인 칸은 건드리지 않음(입력하는 대로 저장되며 다시 그려지므로)
    const fill = (id, v) => {
      const el = $(id, root);
      if (document.activeElement !== el) el.value = v ? String(v) : '';
    };
    fill('#runMin', run?.sec ? Math.floor(run.sec / 60) : 0);
    fill('#runSec', run?.sec ? run.sec % 60 : 0);
    fill('#runKm', run?.km || 0);
    fill('#runSpeed', run?.speed || 0);
    fill('#runIncline', run?.incline || 0);
    const home = renderHome(state, plan, run, done, rows.size);
    // 근력·달리기 화면 머리: 제목과 진행, 끝나면 ‘오늘 화면으로’ 버튼
    $('#subTitle', root).textContent = mode === 'run' ? '달리기' : '근력';
    // 근력 화면은 지금 회차 기준(2회차를 시작하면 다시 0/4부터)
    const curDone = rows.size > 0 && done === rows.size;
    $('#subStat', root).innerHTML = mode === 'run'
      ? run ? `${icon('check', 18)}완료` : plan.runMin ? `목표 ${plan.runMin}분` : ''
      : curDone ? `${icon('check', 18)}완료` : `${done}/${rows.size}`;
    $('#subStat', root).classList.toggle('done', mode === 'run' ? !!run : curDone);
    $('#strRest', root).hidden = !(config.program && !home.strPlanned);
    $('#strRest', root).textContent = `${selected === today ? '오늘은' : '이날은'} 근력 쉬는 날이에요. 해도 괜찮지만 쉬는 것도 계획이에요.`;
    $('#strFinish', root).hidden = !curDone;
    $('#runFinish', root).hidden = !run;

    const segs = $('#segs', root);
    const total = rows.size;
    segs.setAttribute("aria-valuemax", String(total));
    segs.setAttribute("aria-valuenow", String(done));
    if (segs.children.length !== total) segs.innerHTML = [...rows.keys()].map(() => '<i></i>').join('');
    [...segs.children].forEach((s, i) => s.classList.toggle('on', i < done));
    const all = total > 0 && done === total;
    const pt = $('#progText', root);
    // 모두 마치면 이어진 연속 일수를 보여 줌 (그날의 완료 처리가 반영된 값)
    const streak = all && selected === today ? currentStreak(state.days, today, exs, new Set(config.restDays || [])) : 0;
    const round = state.days[selected]?.rounds?.length ? state.days[selected].rounds.length + 1 : 1;
    const prefix = selected === today && round > 1 ? `${round}회차 · ` : '';
    pt.textContent = prefix + (all ? (streak > 1 ? `연속 ${streak}일` : '모두 완료') : `${done}/${total} 종목`);
    pt.title = all && streak > 1 ? `모두 완료 · 연속 ${streak}일` : '';
    pt.classList.toggle('all', all);

    const recNote = $('#recNote', root);
    recNote.hidden = !rec;
    // 처음 쓰는 사람(기록·프로그램 없음): 시작 설정을 한 번 띄움
    if (state.ready && !config.program && !Object.keys(state.days).length && !readJson(ONBOARD_KEY).done && !onboardOpen()) openOnboard(store, { fresh: true });
    const snooze = readJson(PROGRAM_NOTE_KEY).snoozeUntil || '';
    // 내 루틴을 아직 쓰지 않으면 한 번 권함(닫으면 다시 안 뜸, 설정의 운동 프로그램에서 언제든 고름). 이 안내가 보이면 일반 프로그램 안내는 숨김
    const routineOff = !state.ready || config.program === 'mine' || selected !== today || !!readJson(ROUTINE_NOTE_KEY).done || !$('#loginNote', root).hidden || onboardOpen();
    $('#routineNote', root).hidden = routineOff;
    $('#programNote', root).hidden = !routineOff || !state.ready || !!config.program || selected !== today || (snooze && today < snooze) || !$('#loginNote', root).hidden;
    recNote.textContent = `이번 주는 목표를 ${Math.round(config.plan.recoveryRatio * 100)}%로 줄인 회복주입니다.`;

    const off = selected !== today;
    $('#back', root).hidden = !off;
    if (off) $('#backText', root).textContent = `${labelMD(selected)} 기록을 고치는 중입니다`;

    // 오늘 난이도 3단계
    const level = (state.days[selected] && state.days[selected].level) || 'normal';
    for (const b of $('#levels', root).children) {
      b.setAttribute('aria-pressed', String(b.dataset.level === level));
      b.disabled = !state.ready;
    }

    renderLoginNote(state);
    workbar.render();
    // 저장 문구(오류 포함)가 있으면 주차 안내 자리에 보여 줌
    const st = $('#status', root);
    st.textContent = state.status.text;
    st.hidden = !state.status.text;
    $('#weekLabel', root).hidden = !!state.status.text;
    st.classList.toggle('err', state.status.error);
  }

  return render;
}

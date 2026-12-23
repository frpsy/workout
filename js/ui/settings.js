// 운동·목표 설정과 계정(로그인)

import { DEFAULT_SETS, LIMITS, UNITS } from '../config.js';
import { EQUIPMENT, libById, libFor, libraryGroups, videoForExercise, videoSearchUrl } from '../library.js';
import { DOW, dowName, labelMD, todayStr } from '../dates.js';
import { fmtKo } from '../session.js';
import { mergeConfig, newExerciseId, validateConfig } from '../model.js';
import { canPlayInSilentMode, isSilentModeOn, playSound, setSilentMode } from '../sound.js';
import { VERSION } from '../version.js';
import { $, esc } from './dom.js';
import { icon } from './icon.js';
import { mountSoundToggle } from './sound-ui.js';
import { applyProgram, PROGRAMS } from '../program.js';
import { openOnboard } from './onboard.js';
import { buildIcs, slotLabel, weekSlots } from '../ics.js';
import { ROUTINE_SETS, setFor } from '../routine.js';

const clone = (v) => JSON.parse(JSON.stringify(v));
/** 설정 운동 목록의 운동법 영상 링크(영상이 없으면 유튜브 검색) */
function exVideoLink(e) {
  const v = videoForExercise(e);
  const href = v ? `https://youtu.be/${v.id}` : videoSearchUrl(e.name || '운동');
  return `<a class="video sm" href="${esc(href)}" target="_blank" rel="noopener noreferrer" aria-label="${esc(e.name)} ${v ? '운동법 영상 보기' : '운동법 영상 찾기'}">${icon('video', 18)}<span>${v ? '운동법' : '찾기'}</span></a>`;
}

/** 무게 칸을 보일 종목: 아령 동작, 직접 만든 종목, 이미 무게가 있는 종목 */
const hasKg = (e) => e.kg !== undefined || !libFor(e) || libFor(e).equip === 'db';

/** 설정 맨 아래 판 표시: '버전 3c80ef6 · 10월 30일 14:24' (배포 전 개발 중이면 '개발판') */
export function versionLabel({ sha, builtAt } = {}) {
  const d = builtAt ? new Date(builtAt) : null;
  if (!sha || sha === 'dev' || !d || Number.isNaN(d.getTime())) return '개발판';
  const pad = (n) => String(n).padStart(2, '0');
  return `버전 ${sha} · ${d.getMonth() + 1}월 ${d.getDate()}일 ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

const WEEK = [1, 2, 3, 4, 5, 6, 0];

/** 프로그램 카드: 이름·한 줄 설명, 한 주 요일별 배치(근력·회복·쉼), 주간 합계 */
function programCard(p) {
  const days = WEEK.map((d) => {
    const s = p.strength.includes(d);
    const rec = !s && p.recover?.includes(d);
    const kind = s ? 'str' : rec ? 'rec' : 'off';
    const label = s ? '근력' : rec ? '회복' : '쉼';
    return `<span class="pd ${kind}" title="${DOW[d]} ${s ? '근력' : rec ? '회복' : '쉬는 날'}"><b>${DOW[d]}</b><i>${label}</i></span>`;
  }).join('');
  return (
    `<button type="button" class="program" role="radio" aria-checked="false" data-program="${p.id}">` +
    `<span class="program-head"><b>${p.name}</b><span>${p.desc}</span></span>` +
    `<span class="program-week" aria-hidden="true">${days}</span>` +
    `<span class="program-sum">근력 주 ${p.strength.length}회${p.recover ? ` · 회복 주 ${p.recover.length}회` : ''}</span>` +
    '</button>'
  );
}

export function mountSettings(root, store) {
  const { actions } = store;
  let draft = null;
  let base = null; // 초안을 연 때의 설정. 저장할 때 다른 탭에서 바뀐 값과 가려냄
  let dirty = false;
  let lastRev = -1;
  let confirmDelete = null; // 삭제 확인 중인 운동 id
  let confirmTimer;

  root.innerHTML = `
    <section class="sgroup" id="progBox">
      <h2 class="sgh">운동 프로그램</h2>
      <div class="programs" id="programs" role="radiogroup" aria-label="운동 프로그램">
        ${PROGRAMS.map(programCard).join('')}
      </div>
      <p class="shint">프로그램을 선택하면 운동 요일이 바로 바뀌어요. 다시 누르면 선택이 해제돼요.</p>
      <button type="button" class="btn ghost sm ob-open" id="obOpen">질문 두 개로 추천받기</button>
      <div class="ics-box" id="icsBox" hidden>
        <div class="ics-row">
          <label for="icsTime" id="icsLabel">캘린더 알림</label>
          <input id="icsTime" type="time" value="07:00">
          <button type="button" class="btn ghost sm" id="icsBtn">캘린더에 추가</button>
        </div>
        <p class="shint" id="icsNone" hidden></p>
        <p class="shint">하루 시간표의 운동 시각에 맞춰 반복 일정과 10분 전 알림이 휴대폰 캘린더에 들어가요. 시간표나 프로그램을 바꾸면 다시 받아 주세요.</p>
      </div>
    </section>

    <section class="sgroup" id="acctBox">
      <div class="slist">
        <div class="srow">
          <span id="lbSnd">효과음</span>
          <button type="button" class="snd" id="sndBtn" aria-pressed="true" aria-describedby="lbSnd"></button>
        </div>
        <label class="srow" id="silentRow" hidden>
          <span>무음 모드에서도 효과음</span>
          <span class="switch"><input type="checkbox" role="switch" id="silentMode"><i aria-hidden="true"></i></span>
        </label>
        <p class="shint" id="silentNote" hidden>켜 두면 효과음이 날 때 유튜브·음악이 멈춰요. 영상과 함께 운동할 땐 꺼 주세요.</p>
        <p class="shint" id="sndNote" hidden>이 기기에서는 효과음이 울릴 때 유튜브·음악이 멈출 수 있어요. 다른 소리를 들으며 운동할 땐 효과음을 꺼 주세요.</p>
        <div class="srow" id="acctRow">
          <span class="sval" id="acctText"></span>
          <button type="button" class="btn ghost sm" id="acctBtn" hidden></button>
        </div>
      </div>
      <p class="sub" id="acctHelp" hidden></p>
      <p class="status" id="acctStatus" role="status" aria-live="polite"></p>
    </section>

    <section class="sgroup" id="setBox">
      <h2 class="sgh">목표</h2>
      <div class="slist">
        <label class="srow">
          <span>시작일</span>
          <input id="startDate" type="date">
        </label>
        <div class="srow col" role="group" aria-labelledby="lbMode">
          <span id="lbMode">늘리는 방식</span>
          <div class="modes">
            <label class="seg"><input type="radio" name="mode" value="linear" id="modeLinear"><span>매주</span></label>
            <label class="seg"><input type="radio" name="mode" value="adaptive" id="modeAdaptive"><span>해낸 주만</span></label>
          </div>
          <div class="inline" id="passRow">
            <label for="passDays">한 주에</label>
            <select id="passDays">${[3, 4, 5, 6, 7].map((n) => `<option value="${n}">${n}일</option>`).join('')}</select>
            <span>이상 하면 늘려요</span>
          </div>
        </div>
        <div class="srow">
          <label for="recEvery">회복 주간</label>
          <span class="pair">
            <select id="recEvery">
              <option value="0">없음</option>
              ${[3, 4, 5, 6].map((n) => `<option value="${n}">${n}주마다</option>`).join('')}
            </select>
            <select id="recRatio" aria-label="회복 주간 목표 비율">
              ${[0.6, 0.7, 0.8, 0.9].map((r) => `<option value="${r}">${Math.round(r * 100)}%로</option>`).join('')}
            </select>
          </span>
        </div>
        <div class="srow col" role="group" aria-labelledby="lbRest">
          <span id="lbRest">쉬는 요일</span>
          <div class="restdays" id="restDays">
            ${[1, 2, 3, 4, 5, 6, 0].map((d) => `<label class="daychip"><input type="checkbox" value="${d}"><span>${DOW[d]}</span></label>`).join('')}
          </div>
          <span class="shint">쉬는 날은 기록이 없어도 연속이 이어져요</span>
        </div>
      </div>
    </section>

    <section class="sgroup">
      <h2 class="sgh">운동</h2>
      <p class="sub">하루 ${LIMITS.maxActive}종목까지 · 목표 = 세트당 개수 × 세트 수 · 매주 +0.5는 2주마다 1개</p>
      <div id="exList" class="exlist"></div>
      <div class="srow col equiprow" role="group" aria-labelledby="lbEquip">
        <span id="lbEquip">내 기구</span>
        <div class="restdays equip" id="equip">
          ${EQUIPMENT.map((q) => `<label class="daychip"><input type="checkbox" value="${q.id}"><span>${q.name}</span></label>`).join('')}
        </div>
        <span class="shint">맨몸 동작은 늘 보이고, 고른 기구로 할 수 있는 동작이 아래에 더해져요</span>
      </div>
      <details class="libbox" id="libBox">
        <summary>운동 도감에서 추가</summary>
        <div class="libgroups" id="presets"></div>
      </details>
      <div class="presets"><button type="button" class="chip" id="addCustom" data-preset="new">+ 직접 추가</button></div>
      <p class="errors" id="setErr" role="alert" hidden></p>
    </section>

    <!-- 저장 줄은 섹션 안이 아니라 설정 화면 바로 아래에 둠: 붙박이(sticky)는 부모 상자 안에서만 붙어, 섹션 안에 있으면 위쪽(목표)을 고칠 때 저장 줄이 안 보였음 -->
    <div class="btnrow savebar" id="saveBar">
      <button type="button" class="btn" id="saveCfg">저장</button>
      <button type="button" class="btn ghost" id="resetCfg">되돌리기</button>
      <span class="dirty-note" id="dirtyNote" hidden>저장하지 않은 변경이 있어요</span>
    </div>
    <p class="status" id="configStatus" role="status" aria-live="polite"></p>

    <section class="sgroup" id="timeBox">
      <h2 class="sgh">운동 시간 기록</h2>
      <p class="sub">잘못 기록된 운동 시간은 분 단위로 수정하거나 삭제할 수 있어요. 빠뜨린 날은 아래에서 추가하세요. 이미 시간이 있는 날에 추가하면 더해지고, 세트 체크는 그대로예요.</p>
      <ul class="timelist" id="timeList"></ul>
      <button type="button" class="btn ghost sm timemore" id="timeMore" hidden></button>
      <form class="timeadd" id="timeAdd">
        <label class="sr" for="addDate">날짜</label>
        <input id="addDate" type="date" required>
        <label class="sr" for="addMin">운동 시간(분)</label>
        <input id="addMin" type="number" aria-label="운동 시간(분)" inputmode="numeric" min="1" max="1440" step="1" placeholder="분" required>
        <button type="submit" class="btn ghost" id="addTime" aria-label="운동 시간 추가">추가</button>
      </form>
    </section>

    <p class="app-version" id="appVersion">${esc(versionLabel(VERSION))}</p>`;

  const el = (id) => $('#' + id, root);

  /* ---------- 효과음: 이 기기에만 저장, 바꾸면 바로 적용 ---------- */
  mountSoundToggle(root);
  const silentOk = canPlayInSilentMode();
  el('silentRow').hidden = !silentOk; // 지원하지 않는 브라우저에서는 보이지 않음
  el('sndNote').hidden = silentOk; // 다른 앱 소리 위에 섞는 기능이 없으면, 효과음이 그 소리를 멈출 수 있다고 알림
  el('silentMode').checked = silentOk && isSilentModeOn();
  // 켜져 있을 때만: 무음 모드 효과음(playback)은 다른 앱 소리를 멈춘다는 점을 알림
  const showSilentNote = () => { el('silentNote').hidden = !el('silentMode').checked; };
  showSilentNote();
  el('silentMode').addEventListener('change', (e) => {
    setSilentMode(e.target.checked);
    showSilentNote();
    playSound('set'); // 바로 들어 보기 (효과음이 꺼져 있으면 조용)
  });

  /* ---------- 설정 초안 ---------- */

  /** 바꾼 뒤 저장하지 않았으면 저장 버튼 줄을 화면 아래에 붙여 두고 안내 문구를 보여 줌 */
  function setDirty(v) {
    dirty = v;
    el('saveBar').classList.toggle('dirty', v);
    el('dirtyNote').hidden = !v;
  }

  function loadDraft() {
    draft = clone(store.state.config);
    base = clone(draft);
    setDirty(false);
    renderDraft();
  }

  function markDirty() {
    setDirty(true);
    el('setErr').hidden = true;
  }

  function renderDraft() {
    el('startDate').value = draft.startDate;
    el('modeLinear').checked = draft.plan.mode === 'linear';
    el('modeAdaptive').checked = draft.plan.mode === 'adaptive';
    el('passDays').value = String(draft.plan.passDays);
    el('passRow').hidden = draft.plan.mode !== 'adaptive';
    el('recEvery').value = String(draft.plan.recoveryEvery);
    el('recRatio').value = String(draft.plan.recoveryRatio);
    el('recRatio').disabled = draft.plan.recoveryEvery === 0;
    for (const box of root.querySelectorAll('#restDays input')) box.checked = (draft.restDays || []).includes(+box.value);
    for (const box of root.querySelectorAll('#equip input')) box.checked = !draft.equipment || draft.equipment.includes(box.value);
    for (const b of root.querySelectorAll('.program')) b.setAttribute('aria-checked', String(b.dataset.program === draft.program));
    renderList();
  }

  /** 캘린더 줄: 초안이 아니라 저장된 설정을 보여 주므로 설정을 고치는 중에도 다시 그림 */
  function renderIcs({ config, today }) {
    el('icsBox').hidden = !config.program; // 저장된 프로그램이 있을 때만
    if (!config.program) return;
    const slots = weekSlots(config, today);
    const label = slotLabel(slots);
    // 시간표에 운동이 없는 요일이 있을 때만 시각을 고르게 함
    const none = ROUTINE_SETS.filter(({ id }) => slots.some((s) => !s.time && setFor(s.date) === id)).map((v) => v.label);
    el('icsTime').hidden = !none.length;
    el('icsNone').hidden = !none.length;
    el('icsNone').textContent = none.length ? `${none.join('·')} 시간표에는 운동이 없어서 위에서 고른 시각으로 넣어요.` : '';
    el('icsLabel').textContent = label ? `캘린더 알림 · ${label}` : '캘린더 알림';
  }

  function renderList() {
    const n = draft.exercises.length;
    el('exList').innerHTML = draft.exercises
      .map(
        (e, i) => `
      <div class="exitem${e.active ? '' : ' off'}" data-id="${e.id}">
        <div class="exrow1">
          <input class="exname" data-k="name" value="${esc(e.name)}" maxlength="${LIMITS.nameLength}" aria-label="운동 이름" id="nm-${e.id}">
          <select data-k="unit" aria-label="단위" id="un-${e.id}">
            ${Object.entries(UNITS).map(([k, u]) => `<option value="${k}"${e.unit === k ? ' selected' : ''}>${u.label}</option>`).join('')}
          </select>
        </div>
        <div class="exrow2${hasKg(e) ? ' with-kg' : ''}">
          <label>시작 <input data-k="base" type="number" inputmode="numeric" min="1" max="9999" value="${e.base}" id="bs-${e.id}"></label>
          <label>매주 + <input data-k="step" type="number" inputmode="decimal" min="0" max="500" step="0.5" value="${e.step}" id="st-${e.id}"></label>
          <label>최대 <input data-k="max" type="number" inputmode="numeric" min="0" max="9999" value="${e.max || ''}" placeholder="없음" aria-label="세트당 목표 최대(비우면 제한 없음)" id="mx-${e.id}"></label>
          <label>세트 <input data-k="sets" type="number" inputmode="numeric" min="${LIMITS.sets[0]}" max="${LIMITS.sets[1]}" value="${e.sets}" id="se-${e.id}"></label>
          ${hasKg(e) ? `<label>kg <input data-k="kg" type="number" inputmode="decimal" min="${LIMITS.kg[0]}" max="${LIMITS.kg[1]}" step="0.5" placeholder="맨몸" aria-label="${esc(e.name)} 아령 무게(kg, 비우면 맨몸)" id="kg-${e.id}"></label>` : ''}
        </div>
        <div class="exrow3">
          <label class="usechk"><span class="switch sm"><input type="checkbox" role="switch" data-k="active"${e.active ? ' checked' : ''} id="ac-${e.id}"><i aria-hidden="true"></i></span> 사용</label>
          ${exVideoLink(e)}
          <span class="spacer"></span>
          <button type="button" class="icon" data-act="up"${i === 0 ? ' disabled' : ''} aria-label="${esc(e.name)} 위로">${icon('up', 18)}</button>
          <button type="button" class="icon" data-act="down"${i === n - 1 ? ' disabled' : ''} aria-label="${esc(e.name)} 아래로">${icon('moveDown', 18)}</button>
          <button type="button" class="icon danger" data-act="del">${confirmDelete === e.id ? '삭제 확인' : '삭제'}</button>
        </div>
      </div>`
      )
      .join('');
    // 값은 속성(value="…")이 아니라 직접 넣음: 사파리(WebKit)는 같은 칸을 다시 그릴 때 속성 대신 방금 입력하던 값을 되살려,
    // '되돌리기'를 눌러도 입력창에 고치던 글자가 그대로 남았음
    for (const item of el('exList').children) {
      const e = draft.exercises.find((x) => x.id === item.dataset.id);
      if (!e) continue;
      const f = (k) => item.querySelector(`[data-k="${k}"]`);
      f('name').value = e.name;
      f('unit').value = e.unit;
      f('base').value = e.base;
      f('step').value = e.step;
      f('max').value = e.max || '';
      f('sets').value = e.sets;
      f('active').checked = !!e.active;
      if (f('kg')) f('kg').value = e.kg ?? '';
    }

    // 운동 도감: 움직임 묶음별로 내 기구로 할 수 있고 아직 없는 동작만
    const full = draft.exercises.length >= LIMITS.maxExercises;
    const dis = full ? ' disabled' : '';
    el('presets').innerHTML =
      libraryGroups(draft.equipment, draft.exercises)
        .map((g) => `<div class="libgroup"><span class="libh">${esc(g.name)}</span><div class="presets">${g.items
          .map((x) => `<button type="button" class="chip" data-preset="${x.id}"${dis}>+ ${esc(x.name)}</button>`)
          .join('')}</div></div>`)
        .join('');
    el('addCustom').disabled = full;
  }

  // 입력 → 초안 반영 (다시 그리지 않아 포커스 유지)
  el('exList').addEventListener('input', (ev) => {
    const item = ev.target.closest('.exitem');
    const k = ev.target.dataset.k;
    if (!item || !k) return;
    const ex = draft.exercises.find((e) => e.id === item.dataset.id);
    if (k === 'name') ex.name = ev.target.value;
    else if (k === 'unit') ex.unit = ev.target.value;
    else if (k === 'base') ex.base = parseFloat(ev.target.value);
    else if (k === 'step') ex.step = parseFloat(ev.target.value);
    else if (k === 'max') {
      const m = parseInt(ev.target.value, 10);
      if (m > 0 || ev.target.value !== '') ex.max = Number.isFinite(m) ? m : 0;
      else delete ex.max; // 비우면 제한 없음
    } else if (k === 'kg') {
      const v = parseFloat(ev.target.value);
      if (ev.target.value === '') delete ex.kg; // 비우면 맨몸
      else ex.kg = Number.isFinite(v) ? v : NaN;
    } else if (k === 'sets') ex.sets = parseInt(ev.target.value, 10);
    else if (k === 'active') {
      // 하루 세 종목까지: 이미 세 개를 쓰고 있으면 켜지 않고 알림
      if (ev.target.checked && draft.exercises.filter((e) => e.active && e !== ex).length >= LIMITS.maxActive) {
        ev.target.checked = false;
        el('setErr').textContent = `하루에 ${LIMITS.maxActive}종목까지 쓸 수 있어요. 다른 운동을 먼저 꺼 주세요.`;
        el('setErr').hidden = false;
        return;
      }
      ex.active = ev.target.checked;
      item.classList.toggle('off', !ex.active);
    }
    markDirty();
  });
  el('exList').addEventListener('change', (ev) => {
    if (ev.target.dataset.k === 'unit' || ev.target.dataset.k === 'active') ev.target.dispatchEvent(new Event('input', { bubbles: true }));
  });

  el('exList').addEventListener('click', (ev) => {
    const btn = ev.target.closest('button[data-act]');
    if (!btn) return;
    const id = btn.closest('.exitem').dataset.id;
    const i = draft.exercises.findIndex((e) => e.id === id);
    const act = btn.dataset.act;
    if (act === 'up' || act === 'down') {
      const j = act === 'up' ? i - 1 : i + 1;
      [draft.exercises[i], draft.exercises[j]] = [draft.exercises[j], draft.exercises[i]];
      markDirty();
      renderList();
      const again = el('exList').querySelector(`[data-id="${id}"] [data-act="${act}"]`);
      if (again && !again.disabled) again.focus();
    } else if (act === 'del') {
      clearTimeout(confirmTimer);
      if (confirmDelete === id) {
        draft.exercises.splice(i, 1);
        confirmDelete = null;
        markDirty();
      } else {
        confirmDelete = id;
        confirmTimer = setTimeout(() => {
          confirmDelete = null;
          renderList();
        }, 3000);
      }
      renderList();
    }
  });

  const addPreset = (ev) => {
    const b = ev.target.closest('button[data-preset]');
    if (!b) return;
    const p = b.dataset.preset === 'new' ? { name: '', unit: 'reps', base: 10, step: 1 } : libById(b.dataset.preset);
    if (!p) return;
    const id = newExerciseId(new Set(draft.exercises.map((e) => e.id)));
    // 이미 세 종목을 쓰고 있으면 ‘사용 안 함’으로 넣음(바꾸고 싶은 운동의 사용을 끄고 켜면 됨)
    const fullActive = draft.exercises.filter((e) => e.active).length >= LIMITS.maxActive;
    draft.exercises.push({
      id, name: p.name, unit: p.unit, base: p.base, step: p.step, ...(p.max ? { max: p.max } : {}),
      sets: DEFAULT_SETS, active: !fullActive, since: todayStr(), ...(p.id ? { lib: p.id } : {}),
    });
    markDirty();
    renderList();
    if (fullActive) {
      el('setErr').textContent = `하루 ${LIMITS.maxActive}종목을 이미 쓰고 있어서 꺼 둔 채로 추가했어요. 쓰려면 다른 운동을 먼저 꺼 주세요.`;
      el('setErr').hidden = false;
    }
    const input = el('exList').querySelector(`[data-id="${id}"] .exname`);
    if (input && !p.name) input.focus();
  };
  el('presets').addEventListener('click', addPreset);
  el('addCustom').addEventListener('click', addPreset);

  // 내 기구: 바꾸면 아래 동작 목록이 바로 바뀜(저장해야 남음)
  el('equip').addEventListener('change', () => {
    draft.equipment = [...root.querySelectorAll('#equip input:checked')].map((b) => b.value);
    markDirty();
    renderList();
  });

  // 캘린더 일정: 저장된 프로그램 요일로 .ics 파일을 만들어 내려받음(휴대폰이 캘린더에 넣을지 물음)
  el('icsBtn').addEventListener('click', () => {
    const text = buildIcs(store.state.config, { time: el('icsTime').value || '07:00', today: store.state.today, seq: Math.floor(Date.now() / 60000) });
    if (!text || typeof URL.createObjectURL !== 'function') return;
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type: 'text/calendar;charset=utf-8' }));
    a.download = 'dayflow-운동일정.ics';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  });
  el('obOpen').addEventListener('click', () => openOnboard(store, { fresh: !Object.keys(store.state.days).length }));
  el('startDate').addEventListener('input', (e) => {
    draft.startDate = e.target.value;
    markDirty();
  });
  for (const id of ['modeLinear', 'modeAdaptive']) {
    el(id).addEventListener('change', (e) => {
      draft.plan.mode = e.target.value;
      el('passRow').hidden = draft.plan.mode !== 'adaptive';
      markDirty();
    });
  }
  el('passDays').addEventListener('change', (e) => {
    draft.plan.passDays = +e.target.value;
    markDirty();
  });
  el('recEvery').addEventListener('change', (e) => {
    draft.plan.recoveryEvery = +e.target.value;
    el('recRatio').disabled = draft.plan.recoveryEvery === 0;
    markDirty();
  });
  el('recRatio').addEventListener('change', (e) => {
    draft.plan.recoveryRatio = +e.target.value;
    markDirty();
  });

  el('restDays').addEventListener('change', () => {
    draft.restDays = [...root.querySelectorAll('#restDays input:checked')].map((b) => +b.value).sort((a, b) => a - b);
    delete draft.program; // 직접 고치면 프로그램 표시는 풀림
    for (const b of root.querySelectorAll('.program')) b.setAttribute('aria-checked', 'false');
    markDirty();
  });

  // 프로그램은 누르는 즉시 적용(쉬는 요일을 바꾸고 저장). 고른 프로그램을 다시 누르면 해제
  el('programs').addEventListener('click', (ev) => {
    const b = ev.target.closest('.program');
    if (!b || !store.state.ready) return;
    draft = applyProgram(draft, draft.program === b.dataset.program ? null : b.dataset.program);
    renderDraft();
    el('saveCfg').click();
  });

  el('saveCfg').addEventListener('click', async () => {
    draft.exercises.forEach((e) => (e.name = e.name.trim()));
    const errors = validateConfig(draft);
    const box = el('setErr');
    if (errors.length) {
      box.innerHTML = errors.map(esc).join('<br>');
      box.hidden = false;
      return;
    }
    box.hidden = true;
    try {
      const merged = mergeConfig(base, draft, store.state.config);
      const saving = actions.saveConfig(clone(merged));
      base = clone(merged);
      if (JSON.stringify(merged) !== JSON.stringify(draft)) {
        draft = merged;
        renderDraft();
      }
      const sent = JSON.stringify(draft);
      await saving;
      if (JSON.stringify(draft) === sent) setDirty(false); // 저장을 기다리는 사이 더 고친 것은 남겨 둠
    } catch {
      /* 상태 줄에 표시됨 */
    }
  });
  el('resetCfg').addEventListener('click', () => {
    confirmDelete = null;
    loadDraft();
    el('setErr').hidden = true;
  });

  /* ---------- 계정(Firebase 로그인) ---------- */

  const acctStatus = (t, err = false) => {
    el('acctStatus').textContent = t;
    el('acctStatus').classList.toggle('err', err);
  };

  el('acctBtn').addEventListener('click', async () => {
    const account = store.state.adapter.account;
    if (!account) return;
    el('acctBtn').disabled = true;
    const out = !!account.signOut;
    try {
      if (out) await account.signOut();
      else await account.signIn();
    } catch {
      // 로그아웃이 실패했을 때 로그인 안내(팝업 차단)가 뜨지 않게 문구를 나눔
      acctStatus(out ? '로그아웃하지 못했어요. 연결을 확인하고 다시 시도해 주세요.' : '로그인하지 못했어요. 팝업 차단을 풀고 다시 시도해 주세요.', true);
    }
    el('acctBtn').disabled = false;
  });

  /* ---------- 운동 시간 기록 지우기: 날짜별로, 팝업 없이 같은 버튼을 3초 안에 한 번 더 눌러야 지움 ---------- */
  let confirmTime = null; // 지우기 확인 중인 날짜
  let confirmTimeTimer;
  let editTime = null; // 분을 직접 고치는 중인 날짜
  let showAllTimes = false; // 처음엔 최근 14일만, ‘더 보기’로 전부
  const TIME_FIRST = 14;
  const minutesOf = (sec) => Math.max(1, Math.round(sec / 60));
  function renderTimes(state, { force = false } = {}) {
    // 고치는 중에 저장소가 바뀌어도(다른 기기 동기화 등) 입력 중인 칸을 다시 그려 지우지 않음
    if (!force && editTime && el('timeList').contains(document.activeElement)) return;
    const all = Object.keys(state.days)
      .filter((d) => state.days[d] && state.days[d].workSec > 0)
      .sort()
      .reverse();
    const days = showAllTimes ? all : all.slice(0, TIME_FIRST);
    const more = el('timeMore');
    more.hidden = all.length <= TIME_FIRST;
    more.textContent = showAllTimes ? '최근 14일만 보기' : `전체 보기 (${all.length}일)`;
    more.setAttribute('aria-expanded', String(showAllTimes));
    el('timeList').innerHTML = days.length
      ? days
          .map((d) => {
            const day = state.days[d];
            const n = day.sessions ? day.sessions.length : 0;
            const sure = confirmTime === d;
            const label = `${labelMD(d)} (${dowName(d)})`;
            if (editTime === d) {
              return `<li class="timeitem editing"><span class="tdate">${label}</span><input class="tmin" type="number" inputmode="numeric" min="1" max="1440" step="1" value="${minutesOf(day.workSec)}" aria-label="${label} 운동 시간(분)"><span class="tunit">분</span><button type="button" class="icon" data-act="save" data-date="${d}" aria-label="${label} 시간 저장">저장</button><button type="button" class="icon" data-act="cancel" data-date="${d}" aria-label="수정 취소">취소</button></li>`;
            }
            return `<li class="timeitem"><span class="tdate">${label}</span><span class="tval">${fmtKo(day.workSec)}${n > 1 ? ` · ${n}회` : ''}</span><button type="button" class="icon" data-act="edit" data-date="${d}" aria-label="${label} 운동 시간 수정">수정</button><button type="button" class="icon danger${sure ? ' armed' : ''}" data-act="del" data-date="${d}" aria-label="${label} 운동 시간 삭제${sure ? ' (한 번 더 누르면 삭제)' : ''}">${sure ? '삭제 확인' : '삭제'}</button></li>`;
          })
          .join('')
      : '<li class="empty">기록된 운동 시간이 없어요.</li>';
  }
  function saveEdit(d) {
    const input = el('timeList').querySelector('.tmin');
    const min = Math.round(Number(input && input.value));
    if (!Number.isFinite(min) || min < 1 || min > 1440) {
      if (input) input.focus();
      return;
    }
    editTime = null;
    actions.setWorkSec(d, min * 60);
    renderTimes(store.state, { force: true });
  }
  el('timeList').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-date]');
    if (!b) return;
    const d = b.dataset.date;
    const act = b.dataset.act;
    clearTimeout(confirmTimeTimer);
    if (act === 'edit') {
      confirmTime = null;
      editTime = d;
      renderTimes(store.state, { force: true });
      const input = el('timeList').querySelector('.tmin');
      if (input) {
        input.focus();
        input.select();
      }
      return;
    }
    if (act === 'cancel') {
      editTime = null;
    } else if (act === 'save') {
      return saveEdit(d);
    } else if (confirmTime !== d) {
      confirmTime = d;
      editTime = null;
      confirmTimeTimer = setTimeout(() => {
        confirmTime = null;
        renderTimes(store.state, { force: true });
      }, 3000);
    } else {
      confirmTime = null;
      actions.clearWorkSec(d);
    }
    renderTimes(store.state, { force: true });
  });
  el('timeList').addEventListener('keydown', (e) => {
    const input = e.target.closest('.tmin');
    if (!input) return;
    if (e.key === 'Enter') {
      e.preventDefault();
      saveEdit(editTime);
    } else if (e.key === 'Escape') {
      editTime = null;
      renderTimes(store.state, { force: true });
    }
  });

  el('timeMore').addEventListener('click', () => {
    showAllTimes = !showAllTimes;
    renderTimes(store.state, { force: true });
  });

  // 빠뜨린 날의 운동 시간을 직접 넣음(이미 시간이 있는 날은 그 위에 더해짐). 오늘까지만
  // 앱을 켜 둔 채 자정이 지나면 고를 수 있는 마지막 날과(오늘을 골라 두었으면) 고른 날도 새 오늘로 옮김
  let addToday = null;
  function syncAddDate(today) {
    if (today === addToday) return;
    const input = el('addDate');
    if (!input.value || input.value === addToday || input.value > today) input.value = today;
    input.max = today;
    addToday = today;
  }
  syncAddDate(store.state.today || todayStr());
  el('timeAdd').addEventListener('submit', (e) => {
    e.preventDefault();
    const d = el('addDate').value;
    const min = Math.round(Number(el('addMin').value));
    if (!d || d > store.state.today || !Number.isFinite(min) || min < 1 || min > 1440) {
      el('addMin').focus();
      return;
    }
    actions.addWorkSec(d, min * 60);
    el('addMin').value = '';
    // 오래된 날에 넣었으면 목록에서 바로 보이게 펼침
    const recent = Object.keys(store.state.days).filter((x) => store.state.days[x]?.workSec > 0).sort().reverse().slice(0, TIME_FIRST);
    if (!recent.includes(d)) showAllTimes = true;
    renderTimes(store.state, { force: true });
  });

  return function render(state) {
    syncAddDate(state.today);
    renderTimes(state);
    const account = state.adapter.account;
    const kind = state.adapter.kind;
    // 한 줄로: 어디에 저장되는지 + 로그인/로그아웃
    el('acctText').textContent = account && account.signOut && kind === 'firebase' ? account.email || '로그인됨' : kind === 'local' ? '이 기기에만 저장 중' : '계정에 저장 중';
    el('acctBtn').hidden = !account;
    el('acctHelp').hidden = !(account && (account.signOut ? kind === 'local' : true));
    if (account) {
      el('acctBtn').textContent = account.signOut ? '로그아웃' : 'Google 로그인';
      el('acctBtn').classList.toggle('ghost', !!account.signOut);
      // 로그인 전에는 한 줄 안내, 읽기가 막혀 이 기기에만 저장하는 중이면 그 이유(어댑터가 알려 줌)
      el('acctHelp').textContent = account.signOut ? state.adapter.label : '로그인하면 이 기기의 기록이 계정으로 옮겨져요';
    }
    el('saveCfg').disabled = !state.ready;
    el('configStatus').textContent = state.status.text;
    el('configStatus').classList.toggle('err', state.status.error);
    // 저장소에서 설정이 바뀌었고 편집 중이 아니면 초안 갱신
    if (!draft || (!dirty && lastRev !== state.rev && !root.contains(document.activeElement))) {
      lastRev = state.rev;
      loadDraft();
    }
    renderIcs(state);
  };
}

// 앱 상태와 동작. 화면은 subscribe로 상태를 받아 그리기만 합니다.

import { LEVELS, LIMITS } from './config.js';
import { libById } from './library.js';
import { entryView, hasChecks, markDone, markProgress, markSets, markUndone, mergeRounds, plannedTarget } from './day.js';
import { isDateStr, todayStr } from './dates.js';
import { normalizeBodyKg } from './body.js';
import { normalizeRoutine, normalizeRoutineChecks, normalizeRoutineMini, normalizeRoutineSet, normalizeWrap, setFor } from './routine.js';
import { MAX_SESSIONS, NOTE_MAX, newExerciseId, normalizeConfig, normalizeDay, serializeConfig, serializeDay } from './model.js';
import { createTargetResolver } from './progression.js';
import { kgStep, setSetCount, syncSets } from './setlog.js';
import { START_KG } from './onboard.js';
import { isComplete } from './stats.js';

const SAVE_DELAY = 350;

export function createStore(adapter) {
  const today = todayStr();
  const state = {
    adapter,
    today,
    selected: today,
    config: normalizeConfig(null, today),
    configSaved: false, // 저장소에 설정 문서가 있는지
    days: {},
    loaded: { config: false, days: false },
    ready: false,
    status: { text: '불러오는 중…', error: false },
    rev: 0,
    // 화면 조각이 다시 그릴지 판단하는 값: 기록(days)·설정(config)이 실제로 바뀔 때만 올라감
    daysRev: 0,
    configRev: 0,
  };

  const listeners = new Set();
  const timers = new Map(); // date -> timeout (아직 저장 안 된 변경)
  const dirtyDays = new Map(); // 전송 중·실패한 변경도 서버 확인까지 보호
  const inFlight = new Map();
  let dayRevision = 0;
  let configWrite = null;
  let configDirty = false;
  let configRevision = 0;
  let statusTimer;
  // 예전 달리기 기록이 남은 저장본: 다 불러온 뒤 한 번 다시 저장해 저장소에서도 지움(달리기는 애플워치로 기록)
  const legacyDays = new Set();
  let legacyConfig = false;

  function emit() {
    state.rev++;
    state.ready = state.loaded.config && state.loaded.days;
    listeners.forEach((fn) => fn(state));
  }

  function setStatus(text, error = false) {
    clearTimeout(statusTimer);
    state.status = { text, error };
    if (text && !error) {
      statusTimer = setTimeout(() => {
        state.status = { text: '', error: false };
        emit();
      }, 2200);
    }
    emit();
  }

  function saveFailed(err) {
    const code = err && err.code;
    if (code === 'quota_exceeded') setStatus('저장 공간이 가득 찼어요. 오래된 기록을 정리해 주세요.', true);
    else if (code === 'storage_unavailable') setStatus('이 브라우저는 저장을 막고 있어요. 새로고침하면 기록이 사라져요.', true);
    else setStatus('저장하지 못했어요. 연결과 저장 권한을 확인해 주세요. 화면을 다시 열면 다시 시도해요.', true);
  }

  /* ---------- 저장소에서 들어오는 값 ---------- */

  adapter.subscribe({
    onConfig(raw, { unsure = false } = {}) {
      if (configWrite || configDirty) return;
      state.config = normalizeConfig(raw, state.config.startDate);
      if (raw && (raw.runPlan !== undefined || raw.age !== undefined || raw.program === 'endurance' || raw.equipment?.includes?.('tread'))) legacyConfig = true;
      state.configRev++;
      state.configSaved = !!raw || unsure; // 오프라인이라 모를 때는 기본 설정이 계정의 설정을 덮지 않게, 있는 것으로 봄
      state.loaded.config = true;
      if (state.loaded.days && state.status.text === '불러오는 중…') state.status = { text: '', error: false };
      emit();
      dropLegacy();
    },
    onDays(rawMap) {
      const next = {};
      for (const [date, raw] of Object.entries(rawMap)) {
        if (!isDateStr(date)) continue;
        next[date] = normalizeDay(raw);
        if (raw && raw.run !== undefined) legacyDays.add(date);
      }
      // 저장 대기 중인 날은 화면의 값을 유지
      for (const date of dirtyDays.keys()) if (state.days[date]) next[date] = state.days[date];
      state.days = next;
      state.daysRev++;
      state.loaded.days = true;
      if (state.loaded.config && state.status.text === '불러오는 중…') state.status = { text: '', error: false };
      emit();
      dropLegacy();
    },
    onError(err) {
      setStatus(err && err.code === 'migration_failed'
        ? '계정으로 기록을 옮기지 못했어요. 이 브라우저의 원본은 그대로 남아 있어요. 연결을 확인하고 새로고침해 주세요.'
        : '기록을 불러오지 못했어요. 새로고침해 주세요.', true);
    },
  });

  /** 설정과 기록을 모두 불러온 뒤에만(빈 기본 설정으로 덮어쓰지 않게) 예전 달리기 필드가 있던 문서를 지금 형식으로 다시 저장 */
  function dropLegacy() {
    if (!state.loaded.config || !state.loaded.days) return;
    if (legacyConfig && state.configSaved && !configWrite) {
      legacyConfig = false;
      configRevision++;
      persistConfig().catch(saveFailed);
    }
    for (const date of legacyDays) {
      legacyDays.delete(date);
      if (!dirtyDays.has(date)) scheduleSave(date);
    }
  }

  /* ---------- 저장 ---------- */

  function persistConfig(force = false) {
    if (configWrite && !force) return configWrite;
    const revision = configRevision;
    const doc = serializeConfig(state.config);
    configDirty = true;
    const write = Promise.resolve().then(() => adapter.saveConfig(doc)).then(() => {
      if (revision === configRevision) {
        state.configSaved = true;
        configDirty = false;
      }
    }).finally(() => { if (configWrite === write) configWrite = null; });
    configWrite = write;
    return configWrite;
  }

  function flushDay(date) {
    timers.delete(date);
    const revision = dirtyDays.get(date);
    if (revision === undefined || inFlight.get(date) === revision) return;
    inFlight.set(date, revision);
    const doc = serializeDay(date, state.days[date] || { entries: {} });
    // 첫 설정의 서버 응답을 기다리지 않고 날짜 기록도 오프라인 큐에 보냄.
    const pending = adapter.synced ? setTimeout(() => {
      if (dirtyDays.has(date) && !state.status.error) {
        state.status = { text: '서버 동기화를 기다리는 중이에요. 연결되면 자동으로 저장돼요.', error: false };
        emit();
      }
    }, 4000) : null;
    Promise.resolve()
      .then(() => Promise.all([state.configSaved ? null : persistConfig(), adapter.saveDay(date, doc)]))
      .then(() => {
        if (dirtyDays.get(date) === revision) dirtyDays.delete(date);
        if (!dirtyDays.size) setStatus(''); // 정상 저장은 아무 문구도 남기지 않음(느린 저장·실패만 보임)
      })
      .catch(saveFailed)
      .finally(() => {
        clearTimeout(pending);
        if (inFlight.get(date) === revision) inFlight.delete(date);
      });
  }

  function scheduleSave(date) {
    clearTimeout(statusTimer);
    clearTimeout(timers.get(date));
    dirtyDays.set(date, ++dayRevision);
    timers.set(date, setTimeout(() => flushDay(date), SAVE_DELAY));
    if (!state.status.error) state.status = { text: '', error: false };
  }

  // 페이지를 닫기 직전 대기 중인 저장을 바로 보냄
  function flushAll() {
    if (configDirty && !configWrite) persistConfig().then(() => {
      if (!dirtyDays.size) setStatus('');
    }).catch(saveFailed);
    for (const date of dirtyDays.keys()) {
      clearTimeout(timers.get(date));
      flushDay(date);
    }
  }

  /* ---------- 계산 도우미 ---------- */

  function resolver() {
    return createTargetResolver(state.config, state.days, state.today);
  }

  function activeExercises() {
    return state.config.exercises.filter((e) => e.active);
  }

  /** 선택한 날의 종목 상태 (완료했으면 그때 목표를 그대로 보여줌) */
  function view(date, ex, res = resolver(), { aggregate = false } = {}) {
    const day = state.days[date];
    const entries = !aggregate && date === state.today && date === state.selected && day?.rounds?.length
      ? day.activeEntries || {} : day?.entries || {};
    const level = (day && day.level) || 'normal';
    // 바쁜 날(최소 버전)은 종목마다 1세트만 하면 완료
    const exNow = day?.mini ? { ...ex, sets: 1 } : ex;
    return entryView(entries[ex.id], exNow, plannedTarget(res.targetForDate(ex, date), level, ex.unit), level);
  }

  const findExercise = (id) => state.config.exercises.find((e) => e.id === id);

  function ensureDay(date) {
    if (!state.days[date]) state.days[date] = { entries: {} };
    return state.days[date];
  }

  function ensureEntry(date, id) {
    const day = ensureDay(date);
    const box = day.rounds?.length && date === state.today ? day.activeEntries : day.entries;
    if (!box[id]) box[id] = { done: false };
    return box[id];
  }

  /** 사용 중인 종목을 모두 마쳤는지 (휴식·완료 효과음·종료 버튼 강조의 기준) */
  function allDone(date = state.selected) {
    const res = resolver();
    const exs = activeExercises();
    return exs.length > 0 && exs.every((e) => view(date, e, res).done);
  }

  /** 회차 종료 여부는 목표 완료와 별개로 관리합니다. 예전 전체 완료 기록도 종료로 간주합니다. */
  function isSessionClosed(date = state.selected) {
    return !!state.days[date]?.sessionClosed || allDone(date);
  }

  /** 그날 체크한 세트·완료가 하나라도 있는지 */
  function hasProgress(date, { current = false } = {}) {
    const day = state.days[date];
    if (!day) return false;
    return hasChecks(current && date === state.today && day.rounds?.length ? day.activeEntries : day.entries);
  }

  /** 세션별 운동을 하루 기록으로 합산: 달성·연속·목표 집계는 기존과 동일하게 일 단위로 계산합니다. */
  function updateAggregate(date) {
    const day = state.days[date];
    if (!day?.rounds?.length || date !== state.today) return;
    day.entries = mergeRounds(day);
  }

  /** 세트 기록을 남길 회차: 오늘은 지금 회차, 회차가 나뉜 지난 날은 어느 회차인지 알 수 없어 남기지 않음(null) */
  function roundOf(date) {
    const n = state.days[date]?.rounds?.length || 0;
    if (!n) return 0;
    return date === state.today ? n : null;
  }

  /** 체크 상태가 바뀐 종목의 세트 기록을 맞춤: 마친 세트 수만큼, 새 세트는 지금 세트당 개수로 */
  function logSets(date, id) {
    const r = roundOf(date);
    const ex = findExercise(id);
    if (r === null || !ex) return;
    const v = view(date, ex);
    const day = ensureDay(date);
    const log = syncSets(day.log, id, r, v.done ? v.sets : v.setsDone, v.count, Date.now(), ex.kg || 0);
    if (log.length) day.log = log;
    else delete day.log;
  }

  /** 체크를 고치면 운동을 바꿀 때 남긴 판정(full)은 지우고 다시 계산. 오늘 앞 회차의 판정은 남김 */
  function dropFull(date) {
    const day = state.days[date];
    if (day && (date !== state.today || !day.rounds?.length)) delete day.full;
  }

  /** 운동 목록이 바뀌어도 지난 날의 완료 판정(연속·달성률)이 그대로이게, 달라지는 날에만 지금 판정을 남김 */
  function keepResults(before, after) {
    for (const [date, day] of Object.entries(state.days)) {
      const was = isComplete(day, before, date);
      if (was === isComplete(day, after, date) || (date === state.today && !was)) continue;
      day.full = was;
      scheduleSave(date);
      state.daysRev++;
    }
  }

  /** 그날 기록을 바꾼 뒤: 저장 예약 + 화면 갱신 */
  function commitDay(date) {
    updateAggregate(date);
    scheduleSave(date);
    state.daysRev++;
    emit();
  }

  /* ---------- 동작 ---------- */

  const actions = {
    /** 운동시간 종료 또는 전체 종목 완료 시 현 회차 종료. 세트 기록은 변경하지 않습니다. */
    closeSession(date = state.selected) {
      if (!state.ready || date !== state.today || isSessionClosed(date)) return false;
      ensureDay(date).sessionClosed = true;
      commitDay(date);
      return true;
    },

    /** 오늘 운동을 한 차례 더 시작: 이전 회차는 보존하고 새 세트 체크만 비웁니다. */
    startAnotherSession() {
      if (!state.ready || state.selected !== state.today || !isSessionClosed()) return false;
      const day = ensureDay(state.today);
      if ((day.rounds?.length || 0) >= MAX_SESSIONS - 1) return false;
      const snapshot = day.rounds?.length ? day.activeEntries || {} : day.entries;
      day.rounds = [...(day.rounds || []), { entries: JSON.parse(JSON.stringify(snapshot)) }];
      day.activeEntries = {};
      delete day.sessionClosed;
      commitDay(state.today);
      return true;
    },

    toggle(id) {
      if (!state.ready) return;
      const ex = findExercise(id);
      if (!ex) return;
      const date = state.selected;
      const v = view(date, ex);
      const entry = ensureEntry(date, id);
      dropFull(date);
      if (v.done) markUndone(entry, v, ex);
      else markDone(entry, v);
      logSets(date, id);
      commitDay(date);
    },

    /** 세트를 n개까지 마쳤다고 체크(0~세트 수). 모두 마치면 종목 완료, 아니면 진행 중 */
    setProgress(id, n) {
      if (!state.ready || !Number.isFinite(n)) return;
      const ex = findExercise(id);
      if (!ex) return;
      const date = state.selected;
      const v = view(date, ex);
      const k = Math.max(0, Math.min(v.sets, Math.round(n)));
      markProgress(ensureEntry(date, id), v, k);
      dropFull(date);
      logSets(date, id);
      commitDay(date);
    },

    setCount(id, n) {
      if (!state.ready) return;
      const ex = findExercise(id);
      if (!ex || !Number.isFinite(n)) return emit();
      const date = state.selected;
      const entry = ensureEntry(date, id);
      entry.count = Math.max(LIMITS.count[0], Math.min(LIMITS.count[1], Math.round(n)));
      // 마친 종목의 개수를 고치면 그 회차 세트 기록도 같이 고침(진행 중이면 다음 세트부터 새 개수)
      const r = roundOf(date);
      const day = state.days[date];
      if (entry.done && r !== null && day.log) day.log = setSetCount(day.log, id, r, entry.count);
      commitDay(date);
    },

    /** 그날 난이도(easy/normal/hard). 아직 완료하지 않은 종목의 목표가 바뀜 */
    setLevel(level) {
      if (!state.ready || !LEVELS[level]) return;
      const date = state.selected;
      const day = ensureDay(date);
      if ((day.level || 'normal') === level) return;
      if (level === 'normal') delete day.level;
      else day.level = level;
      // 아직 마치지 않은 종목은 고쳐 둔 개수를 지우고 새 목표를 따라가게 함
      for (const e of Object.values(date === state.today && day.rounds?.length ? day.activeEntries : day.entries)) if (!e.done) delete e.count;
      commitDay(date);
    },

    /** 운동 스톱워치를 끝냈을 때: 그날 총 운동시간(초)에 더하고, 시작·종료 시각(ms)이 있으면 운동 구간으로 남김 */
    addWorkSec(date, sec, span = null) {
      if (!state.ready || !isDateStr(date) || !Number.isFinite(sec) || sec <= 0) return;
      const day = ensureDay(date);
      day.workSec = Math.min(86400, (day.workSec || 0) + Math.round(sec));
      if (span && Number.isFinite(span.s) && Number.isFinite(span.e) && span.e >= span.s) {
        day.sessions = [...(day.sessions || []), { s: span.s, e: span.e, sec: Math.round(sec) }].slice(-MAX_SESSIONS);
      }
      commitDay(date);
    },

    /** 운동을 마친 뒤 남기는 소감(feel)과 감사한 일(thanks). 입력하는 대로 저장(잠깐 모아서) */
    setNote(date, { feel = '', thanks = '' } = {}) {
      if (!state.ready || !isDateStr(date) || date > state.today) return;
      const day = ensureDay(date);
      const cut = (v) => String(v).slice(0, NOTE_MAX);
      if (String(feel).trim() || String(thanks).trim()) day.note = { feel: cut(feel), thanks: cut(thanks) };
      else delete day.note;
      commitDay(date);
    },

    /** 운동 전(pre)·후(post) 스트레칭을 했는지 켜고 끔. 운동 완료·연속 일수·진행률에는 영향 없음 */
    /** 바쁜 날(최소 버전) 켜기·끄기: 근력은 종목마다 1세트면 그날 할 일을 한 것으로 봄 */
    setMini(date, on) {
      if (!state.ready || !isDateStr(date) || date > state.today) return false;
      const day = ensureDay(date);
      if (on) day.mini = true;
      else delete day.mini;
      commitDay(date);
      return true;
    },

    setStretch(date, kind, on) {
      if (!state.ready || !isDateStr(date) || date > state.today || (kind !== 'pre' && kind !== 'post')) return false;
      const day = ensureDay(date);
      const stretch = { ...(day.stretch || {}) };
      if (on) stretch[kind] = true;
      else delete stretch[kind];
      if (stretch.pre || stretch.post) day.stretch = stretch;
      else delete day.stretch;
      commitDay(date);
      return true;
    },

    /** 회복 날: 경사 걷기(walk)·스트레칭(stretch)을 했는지 켜고 끔 */
    setRecover(date, kind, on) {
      if (!state.ready || !isDateStr(date) || date > state.today || (kind !== 'walk' && kind !== 'stretch')) return false;
      const day = ensureDay(date);
      const rec = { ...(day.recover || {}) };
      if (on) rec[kind] = true;
      else delete rec[kind];
      if (rec.walk || rec.stretch) day.recover = rec;
      else delete day.recover;
      commitDay(date);
      return true;
    },

    /** 몸무게(kg): 0.1 단위로 그날 기록에 남김. null·빈 값이면 지움. 범위 밖이면 그대로 두고 false */
    setBodyKg(date, kg) {
      if (!state.ready || !isDateStr(date) || date > state.today) return false;
      const day = ensureDay(date);
      if (kg === null || kg === '' || kg === undefined) delete day.bodyKg;
      else {
        const v = normalizeBodyKg(kg);
        if (v === null) return false;
        day.bodyKg = v;
      }
      commitDay(date);
      return true;
    },

    /** 하루 루틴 항목 하나를 했다·안 했다로 바꿈(오늘과 지난날만). 운동 완료·연속에는 영향 없음 */
    toggleRoutine(id, date = state.today) {
      if (!state.ready || !isDateStr(date) || date > state.today || typeof id !== 'string') return false;
      const day = ensureDay(date);
      const list = normalizeRoutineChecks(day.routine);
      const next = list.includes(id) ? list.filter((v) => v !== id) : [...list, id];
      if (next.length) day.routine = next;
      else delete day.routine;
      // 풀거나 다시 체크하면 2분 버전 표시도 지움(제대로 한 것으로)
      const mini = normalizeRoutineMini(day.routineMini, next).filter((v) => v !== id);
      if (mini.length) day.routineMini = mini;
      else delete day.routineMini;
      commitDay(date);
      return next.includes(id);
    },

    /** 2분 버전으로 했다고 체크(쉽게 만들기): 그날 할 일을 한 것으로 똑같이 셈 */
    checkRoutineMini(id, date = state.today) {
      if (!state.ready || !isDateStr(date) || date > state.today || typeof id !== 'string') return false;
      const day = ensureDay(date);
      const list = normalizeRoutineChecks(day.routine);
      if (!list.includes(id)) list.push(id);
      day.routine = list;
      day.routineMini = [...new Set([...normalizeRoutineMini(day.routineMini, list), id])];
      commitDay(date);
      return true;
    },

    /** 하루 마무리(밤 카드)에서 고른 값을 그날 기록에 남김. null이면 지움(다시 고르기). 루틴 체크는 건드리지 않음 */
    setWrap(choice, date = state.today) {
      if (!state.ready || !isDateStr(date) || date > state.today) return false;
      if (choice !== null && !normalizeWrap(choice)) return false;
      const day = ensureDay(date);
      if (choice === null) delete day.wrap;
      else day.wrap = choice;
      commitDay(date);
      return true;
    },

    /** 그날만 다른 시간표를 씀(공휴일·휴가). 요일대로면 남기지 않음. 반복 시간표와 이미 한 체크는 그대로 */
    setRoutineSet(set, date = state.today) {
      if (!state.ready || !isDateStr(date) || date > state.today || !normalizeRoutineSet(set)) return false;
      const day = ensureDay(date);
      if (set === setFor(date)) delete day.routineSet;
      else day.routineSet = set;
      commitDay(date);
      return true;
    },

    /** 하루 루틴 시간표 저장. null이면 기본 루틴으로 되돌림 */
    saveRoutine(routine) {
      const rest = { ...state.config };
      delete rest.routine;
      const v = routine === null ? null : normalizeRoutine(routine);
      return actions.saveConfig(v ? { ...rest, routine: v } : rest);
    },

    /** 몸무게 목표(kg). null이면 지움 */
    setBodyGoal(kg) {
      const v = kg === null || kg === '' ? null : normalizeBodyKg(kg);
      if (v === null && kg !== null && kg !== '') return false;
      const rest = { ...state.config };
      delete rest.bodyGoal;
      actions.saveConfig(v === null ? rest : { ...rest, bodyGoal: v }).catch(() => {});
      return true;
    },

    /** 그날 총 운동시간을 직접 정함(초). 실제로 잰 시작·종료 시각(구간)은 그대로 둠(멈춘 시간이 빠지므로 원래도 합계와 꼭 같지 않음). 0 이하면 지움 */
    setWorkSec(date, sec) {
      if (!state.ready || !isDateStr(date) || date > state.today || !Number.isFinite(sec)) return;
      if (sec <= 0) return this.clearWorkSec(date);
      const day = ensureDay(date);
      day.workSec = Math.min(86400, Math.round(sec));
      commitDay(date);
    },

    /** 그날 기록된 총 운동시간을 지움 */
    clearWorkSec(date) {
      const day = state.days[date];
      if (!state.ready || !day || !day.workSec) return;
      delete day.workSec;
      delete day.sessions;
      commitDay(date);
    },

    /** 그날 한 세트 수를 직접 고침 */
    setSets(id, n) {
      if (!state.ready) return;
      const ex = findExercise(id);
      if (!ex || !Number.isFinite(n)) return emit();
      const date = state.selected;
      const v = view(date, ex);
      const k = Math.max(LIMITS.sets[0], Math.min(LIMITS.sets[1], Math.round(n)));
      markSets(ensureEntry(date, id), v, k);
      dropFull(date);
      logSets(date, id);
      commitDay(date);
    },

    select(date) {
      if (!isDateStr(date) || date > state.today) return;
      state.selected = date;
      emit();
    },

    goToday() {
      state.selected = state.today;
      emit();
    },

    /** 자정이 지났거나 오래 열어 둔 경우 날짜 갱신 */
    refreshToday() {
      const t = todayStr();
      if (t === state.today) return;
      state.today = t;
      state.daysRev++;
      state.selected = t; // 지난날을 고치던 채 날이 바뀌어도 새 오늘로: 다음 날 첫 체크가 지난날에 섞이지 않게
      emit();
    },

    /** 아령 무게 올리기(상한 개수에 닿았을 때): 무게를 한 눈금 올리고, 이번 주부터 목표 개수를 시작 개수로 되돌림 */
    raiseWeight(id) {
      const ex = findExercise(id);
      if (!ex || !(ex.kg > 0)) return false;
      const exs = state.config.exercises.map((e) => (e.id === id ? { ...e, kg: e.kg + kgStep(e.kg), from: state.today } : e));
      actions.saveConfig({ ...state.config, exercises: exs }).catch(() => {});
      return true;
    },

    /**
     * 오늘 화면의 ‘바꾸기’: 사용 중인 종목(id)을 쉬고 있는 내 운동(next.id)이나 도감 동작(next.lib)으로 그 자리에서 바꿈.
     * 빠진 종목은 지우지 않고 ‘사용 안 함’으로 남음. 새 종목의 id를 돌려주고, 바꾸지 못하면 null
     */
    swapExercise(id, next = {}) {
      if (!state.ready || state.selected !== state.today) return null;
      const list = state.config.exercises.slice();
      const from = list.findIndex((e) => e.id === id && e.active);
      if (from < 0) return null;
      let to = list.findIndex((e) => e.id === next.id && !e.active);
      if (to < 0) {
        const x = libById(next.lib);
        if (!x || list.length >= LIMITS.maxExercises) return null;
        to = list.push({
          id: newExerciseId(new Set(list.map((e) => e.id))), name: x.name, unit: x.unit, base: x.base, step: x.step,
          ...(x.max ? { max: x.max } : {}), sets: list[from].sets, active: false, since: state.today, lib: x.id,
          ...(x.equip === 'db' ? { kg: START_KG } : {}),
        }) - 1;
      }
      const old = list[from];
      const picked = list[to];
      list[from] = { ...picked, active: true };
      list[to] = { ...old, active: false };
      keepResults(activeExercises(), list.filter((e) => e.active));
      actions.saveConfig({ ...state.config, exercises: list }).catch(() => {}); // 실패는 saveConfig가 상태 문구로 알림
      return picked.id;
    },

    /** 사용 중인 종목을 ids 순서로 다시 놓음(끌어서 옮기기). 쓰지 않는 종목은 제자리. 바뀐 게 없거나 목록이 맞지 않으면 false */
    setExerciseOrder(ids) {
      const act = activeExercises();
      const byId = new Map(act.map((e) => [e.id, e]));
      if (ids.length !== act.length || new Set(ids).size !== ids.length || !ids.every((id) => byId.has(id))) return false;
      if (ids.every((id, i) => act[i].id === id)) return false;
      let k = 0;
      const exs = state.config.exercises.map((e) => (e.active ? byId.get(ids[k++]) : e));
      actions.saveConfig({ ...state.config, exercises: exs }).catch(() => {}); // 실패는 saveConfig가 상태 문구로 알림
      return true;
    },

    async saveConfig(cfg) {
      const revision = ++configRevision;
      state.config = normalizeConfig(cfg, state.config.startDate);
      state.configSaved = false;
      configDirty = true;
      state.configRev++;
      clearTimeout(statusTimer);
      state.status = { text: '', error: false };
      emit();
      const pending = adapter.synced ? setTimeout(() => {
        if (!state.status.error && revision === configRevision) {
          state.status = { text: '서버 동기화를 기다리는 중이에요. 연결되면 자동으로 저장돼요.', error: false };
          emit();
        }
      }, 4000) : null;
      try {
        await persistConfig(true);
        if (revision === configRevision) setStatus('');
      } catch (e) {
        saveFailed(e);
        throw e;
      } finally {
        clearTimeout(pending);
      }
    },

    flushAll,
  };

  return {
    state,
    actions,
    view,
    allDone,
    isSessionClosed,
    hasProgress,
    resolver,
    activeExercises,
    subscribe(fn) {
      listeners.add(fn);
      fn(state);
      return () => listeners.delete(fn);
    },
  };
}

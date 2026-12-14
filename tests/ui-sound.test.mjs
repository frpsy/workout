// 효과음 테스트 (가짜 DOM 환경은 helpers/ui-env.mjs)
import { mock, test } from 'node:test';
import assert from 'node:assert/strict';
import { adapter, createStore, mountSettings, mountTimer, mountToday, setup, today, complete, setTo } from './helpers/ui-env.mjs';

// 효과음 테스트용 가짜 오디오: 소리 모듈이 만든 오디오를 계속 쓰므로 한 곳에 기록함
const played = [];
class FakeAudio {
  constructor() {
    this.currentTime = 0;
    this.state = 'running';
    this.destination = {};
  }
  resume() {}
  createGain() {
    return { gain: { setValueAtTime() {}, exponentialRampToValueAtTime() {} }, connect: () => ({ connect() {} }) };
  }
  createOscillator() {
    const o = { frequency: {}, connect: (g) => g, start() { played.push(o.frequency.value); }, stop() {} };
    return o;
  }
}

test('효과음: 세트 체크·종목 완료·모두 완료·되돌림·운동 시작/종료에 소리가 나고, 끄면 조용함', () => {
  localStorage.removeItem('workout-check:sound');
  globalThis.AudioContext = FakeAudio;
  try {
    const { store, root } = setup(today);
    const row = root.querySelector('.row');
    const sroot = document.getElementById('settings');
    store.subscribe(mountSettings(sroot, store)); // 효과음 버튼은 설정 탭에
    assert.equal(root.querySelector('#sndBtn'), null, '오늘 화면에는 없음');
    const snd = sroot.querySelector('#sndBtn');
    assert.equal(snd.getAttribute('aria-pressed'), 'true', '기본은 켜짐');

    played.length = 0;
    setTo(row, 1);
    assert.equal(played.length, 1, '세트 체크: 짧은 소리 한 번');
    const first = played[0];
    setTo(row, 2);
    assert.ok(played[1] > first, '다음 세트는 음이 올라감');

    played.length = 0;
    setTo(row, 3); // 종목 완료
    assert.equal(played.length, 3, '종목 완료: 세 음');
    played.length = 0;
    setTo(row, 2); // 되돌림
    assert.equal(played.length, 1, '되돌림: 낮은 소리 한 번');

    played.length = 0;
    const rows = [...root.querySelectorAll('.row')];
    complete(row);
    for (const r of rows.slice(1, -1)) complete(r);
    setTo(rows.at(-1), 2);
    played.length = 0;
    complete(rows.at(-1)); // 마지막 종목 → 모두 완료
    assert.equal(played.length, 4, '모두 완료: 네 음 팡파르');

    played.length = 0;
    root.querySelector('#wBtn').click();
    assert.equal(played.length, 2, '운동 시작음');
    root.querySelector('#wBtn').click();
    assert.equal(played.length, 4, '운동 종료음');

    snd.click(); // 끄기
    assert.equal(snd.getAttribute('aria-pressed'), 'false');
    assert.equal(localStorage.getItem('workout-check:sound'), 'off', '이 브라우저에 기억');
    played.length = 0;
    setTo(row, 1);
    assert.equal(played.length, 0, '끄면 소리가 나지 않음');
    store.actions.flushAll();
  } finally {
    delete globalThis.AudioContext;
    localStorage.removeItem('workout-check:sound');
  }
});

test('효과음: 앱을 내렸다 올려 오디오가 interrupted로 멈춰 있어도 다시 깨워 소리를 냄', async () => {
  const { playSound, setSilentMode } = await import('../js/sound.js');
  localStorage.removeItem('workout-check:sound');
  let resumed = 0;
  globalThis.AudioContext = class extends FakeAudio {
    constructor() {
      super();
      this.state = 'interrupted';
    }
    resume() {
      resumed++;
      return Promise.resolve().then(() => { this.state = 'running'; });
    }
  };
  try {
    setSilentMode(false); // 이전 테스트에서 만든 오디오를 닫고 새로 만들게 함
    played.length = 0;
    playSound('done');
    assert.equal(resumed, 1, 'interrupted도 resume');
    assert.equal(played.length, 0, 'resume() 완료 전에는 재생하지 않음');
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(played.length, 3, 'resume 완료 후에 재생');
  } finally {
    delete globalThis.AudioContext;
    localStorage.removeItem('workout-check:sound-silent');
    played.length = 0;
  }
});

test('효과음: 무음 모드에서도 소리 내기를 켜면 오디오 세션을 playback으로, 끄면 auto로 (설정 화면에서 바로 적용)', async () => {
  const { canPlayInSilentMode, isSilentModeOn, playSound, restoreSound, setSilentMode } = await import('../js/sound.js');
  const prev = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  localStorage.removeItem('workout-check:sound-silent');
  try {
    // 지원하지 않는 브라우저: 줄 자체를 보이지 않음
    Object.defineProperty(globalThis, 'navigator', { value: {}, configurable: true });
    assert.equal(canPlayInSilentMode(), false);
    let ad = adapter();
    document.body.innerHTML = '<div id="settings"></div>';
    let root = document.getElementById('settings');
    mountSettings(root, createStore(ad));
    assert.equal(root.querySelector('#silentRow').hidden, true);
    assert.equal(root.querySelector('#sndNote').hidden, false, '지원하지 않으면 유튜브가 멈출 수 있다고 알림');

    // 지원하는 브라우저
    const session = { type: 'auto' };
    Object.defineProperty(globalThis, 'navigator', { value: { audioSession: session }, configurable: true });
    globalThis.AudioContext = FakeAudio;
    ad = adapter();
    document.body.innerHTML = '<div id="settings"></div>';
    root = document.getElementById('settings');
    const store = createStore(ad);
    store.subscribe(mountSettings(root, store));
    const box = root.querySelector('#silentMode');
    assert.equal(root.querySelector('#silentRow').hidden, false, '지원하면 한 줄 스위치만 보임');
    assert.equal(root.querySelector('#silentHelp'), null, '긴 설명은 없음');
    assert.equal(root.querySelector('#sndNote').hidden, true, '지원하면 알림 없음');
    assert.equal(box.checked, false, '기본은 꺼짐');
    assert.equal(root.querySelector('#silentNote').hidden, true, '꺼져 있으면 안내 없음');
    box.checked = true;
    played.length = 0;
    box.dispatchEvent(new Event('change', { bubbles: true }));
    assert.equal(isSilentModeOn(), true, '이 기기에 기억');
    assert.equal(session.type, 'playback');
    assert.equal(played.length, 1, '바로 들어 보기');
    assert.equal(root.querySelector('#silentNote').hidden, false, '켜면 유튜브·음악이 멈춘다고 알림');
    setSilentMode(false);
    assert.equal(session.type, 'ambient', '기본은 다른 앱(유튜브·음악) 소리를 멈추지 않는 종류');
    playSound('done');
    assert.equal(session.type, 'ambient', '새 오디오를 만들 때도 설정을 따름');
    session.type = 'auto'; // 기기가 세션 종류를 되돌린 경우
    playSound('done');
    assert.equal(session.type, 'ambient', '이미 만든 오디오로 소리를 낼 때도 다시 정함');
    session.type = 'auto';
    restoreSound();
    assert.equal(session.type, 'ambient', '앱을 다시 열 때도 다시 정함');
  } finally {
    if (prev) Object.defineProperty(globalThis, 'navigator', prev);
    else delete globalThis.navigator;
    delete globalThis.AudioContext;
    localStorage.removeItem('workout-check:sound-silent');
    played.length = 0;
  }
});

test('효과음: 소리를 낼 수 없는 환경에서도 오류 없이 동작', async () => {
  delete globalThis.AudioContext;
  const { playSound } = await import('../js/sound.js');
  playSound('done');
  playSound('set', 99);
  playSound('없는소리');
});

test('효과음: 휴식 타이머 시작·중지음, 끝나기 3초 전 카운트, 끝남 알림(자동 시작은 조용)', (t) => {
  mock.timers.enable({ apis: ['setTimeout', 'setInterval', 'Date'] });
  t.after(() => mock.timers.reset());
  localStorage.removeItem('workout-check:sound');
  localStorage.removeItem('workout-check:timer');
  globalThis.AudioContext = FakeAudio;
  try {
    document.body.innerHTML = '<div id="timer"></div>';
    const root = document.getElementById('timer');
    mountTimer(root);
    const go = root.querySelector('#tGo');
    go.click();
    assert.equal(played.length, 2, '시작음(두 음)');
    played.length = 0;
    mock.timers.tick(15_000); // 남은 15초
    assert.equal(played.length, 0, '중간에는 소리가 없음');
    mock.timers.tick(12_000); // 남은 3초
    assert.equal(played.length, 1, '3초 전 카운트');
    mock.timers.tick(1_000);
    mock.timers.tick(1_000);
    assert.equal(played.length, 3, '3, 2, 1');
    mock.timers.tick(1_500); // 끝남
    assert.equal(played.length, 6, '끝남 알림음 세 번');
    played.length = 0;
    root.querySelector('#tTime').click(); // 끝난 표시를 닫은 뒤
    go.click();
    go.click(); // 시작 후 바로 중지
    assert.equal(played.length, 4, '시작음 + 중지음');

    // 세트 체크로 자동 시작될 때는 시작음 없이 조용히 시작
    played.length = 0;
    document.dispatchEvent(new Event('workout:set-checked'));
    assert.equal(go.textContent, '휴식 건너뛰기');
    assert.equal(played.length, 0);
    go.click();
  } finally {
    delete globalThis.AudioContext;
    localStorage.removeItem('workout-check:sound');
  }
});

test('효과음: 재개 실패 후 다음 탭에서 새 컨텍스트로 복구', async () => {
  const { playSound, setSilentMode } = await import('../js/sound.js');
  localStorage.removeItem('workout-check:sound');
  let created = 0;
  globalThis.AudioContext = class extends FakeAudio {
    constructor() {
      super();
      created++;
      this.state = created === 1 ? 'interrupted' : 'running';
    }
    resume() { return Promise.reject(new Error('audio interrupted')); }
    close() { this.state = 'closed'; return Promise.resolve(); }
  };
  try {
    setSilentMode(false);
    played.length = 0;
    playSound('set');
    await Promise.resolve();
    await Promise.resolve();
    assert.equal(played.length, 0, '재개 실패한 오디오에서는 소리를 만들지 않음');
    playSound('set');
    assert.equal(created, 2, '다음 동작에서 새 컨텍스트를 생성');
    assert.equal(played.length, 1, '다음 동작의 효과음은 정상');
  } finally {
    delete globalThis.AudioContext;
    localStorage.removeItem('workout-check:sound-silent');
    played.length = 0;
  }
});

test('효과음: 재개 중 설정을 끄면 뒤늦게 효과음이 나오지 않음', async () => {
  const { playSound, setSilentMode, setSoundOn } = await import('../js/sound.js');
  let finish;
  globalThis.AudioContext = class extends FakeAudio {
    constructor() { super(); this.state = 'suspended'; }
    resume() {
      return new Promise((resolve) => {
        finish = () => { this.state = 'running'; resolve(); };
      });
    }
    close() { return Promise.resolve(); }
  };
  try {
    setSilentMode(false);
    setSoundOn(true);
    played.length = 0;
    playSound('done');
    assert.equal(played.length, 0);
    setSoundOn(false);
    finish();
    await Promise.resolve();
    await Promise.resolve();
    assert.equal(played.length, 0, '끄기 이전에 예약된 소리도 재생하지 않음');
  } finally {
    setSoundOn(true);
    delete globalThis.AudioContext;
    localStorage.removeItem('workout-check:sound-silent');
    localStorage.removeItem('workout-check:sound');
    played.length = 0;
  }
});

test('효과음: resume()이 끝났는데도 멈춰 있으면 오디오를 버리고, 누르는 순간에는 새로 만들어 바로 소리를 냄', async () => {
  const { playSound, setSilentMode, restoreSound } = await import('../js/sound.js');
  localStorage.removeItem('workout-check:sound');
  const prev = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  const activation = { isActive: false };
  Object.defineProperty(globalThis, 'navigator', { value: { userActivation: activation }, configurable: true });
  let created = 0;
  let stuck = true;
  globalThis.AudioContext = class extends FakeAudio {
    constructor() {
      super();
      created++;
      this.state = stuck ? 'interrupted' : 'running';
    }
    resume() { return Promise.resolve(); } // iOS: 끝났다고 하지만 그대로 멈춤
    close() { this.state = 'closed'; }
  };
  try {
    setSilentMode(false);
    played.length = 0;
    playSound('done');
    await new Promise((r) => setImmediate(r));
    assert.equal(played.length, 0, '멈춘 오디오로는 가짜로 재생하지 않음');
    stuck = false;
    playSound('done'); // 막힌 오디오는 버렸으니 새로 만듦
    assert.equal(created, 2);
    assert.equal(played.length, 3);

    // 앱을 내렸다 올린 뒤: 'running'이라도 다음 탭에서 새 오디오로 바꿈
    await new Promise((r) => setTimeout(r, 1100));
    restoreSound();
    activation.isActive = true;
    played.length = 0;
    playSound('set', 1);
    assert.equal(created, 3, '돌아온 뒤 첫 탭에서 새로 만듦');
    assert.equal(played.length, 1);
    playSound('set', 2);
    assert.equal(created, 3, '그다음부터는 그대로 씀');
  } finally {
    if (prev) Object.defineProperty(globalThis, 'navigator', prev);
    else delete globalThis.navigator;
    delete globalThis.AudioContext;
    played.length = 0;
  }
});

test('효과음: 앱이 사라질 때 오디오를 닫고, 돌아와도 누르기 전에는 되살리지 않음(앱 전환만으로 다른 앱 소리가 멈추지 않게)', async () => {
  const { playSound, setSilentMode, releaseSound, restoreSound } = await import('../js/sound.js');
  localStorage.removeItem('workout-check:sound');
  let created = 0;
  let resumed = 0;
  let closed = 0;
  globalThis.AudioContext = class extends FakeAudio {
    constructor() { super(); created++; }
    resume() { resumed++; return Promise.resolve(); }
    close() { closed++; this.state = 'closed'; }
  };
  try {
    setSilentMode(false);
    played.length = 0;
    playSound('done');
    assert.equal(created, 1);
    const before = closed;
    releaseSound();
    assert.equal(closed, before + 1, '사라질 때 오디오를 닫음');
    const r = resumed;
    restoreSound();
    assert.equal(created, 1, '돌아와도 새로 만들지 않음');
    assert.equal(resumed, r, '돌아와도 resume()으로 되살리지 않음');
    playSound('done');
    assert.equal(created, 2, '다음에 소리를 낼 때 새로 엶');
    releaseSound();
    releaseSound(); // 열린 오디오가 없어도 문제없음
  } finally {
    delete globalThis.AudioContext;
    played.length = 0;
  }
});

test('효과음: 꺼져 있으면 오디오를 만들지도 세션 종류를 바꾸지도 않음(휴식 타이머 시작 때도)', async () => {
  const { unlockSound, playSound, setSoundOn, releaseSound } = await import('../js/sound.js');
  const prev = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  const session = { type: 'auto' };
  Object.defineProperty(globalThis, 'navigator', { value: { audioSession: session }, configurable: true });
  let created = 0;
  globalThis.AudioContext = class extends FakeAudio { constructor() { super(); created++; } };
  try {
    releaseSound();
    setSoundOn(false);
    assert.equal(unlockSound(), null);
    playSound('done');
    assert.equal(created, 0, '오디오를 만들지 않음');
    assert.equal(session.type, 'auto', '세션 종류도 그대로');
    setSoundOn(true);
    playSound('done');
    assert.equal(created, 1, '켜면 소리를 낼 때 만듦');
    assert.equal(session.type, 'ambient', '만들기 전에 정함');
  } finally {
    setSoundOn(true);
    releaseSound();
    if (prev) Object.defineProperty(globalThis, 'navigator', prev);
    else delete globalThis.navigator;
    delete globalThis.AudioContext;
    localStorage.removeItem('workout-check:sound');
    played.length = 0;
  }
});

test('효과음: 오늘 화면의 스피커 버튼으로 켜고 끄며, 설정 탭의 버튼과 같이 바뀜', () => {
  localStorage.removeItem('workout-check:sound');
  document.body.innerHTML = '<div id="today"></div><div id="settings"></div>';
  const store = createStore(adapter());
  mountToday(document.getElementById('today'), store);
  store.subscribe(mountSettings(document.getElementById('settings'), store));
  const quick = document.querySelector('#sndQuick');
  const main = document.querySelector('#sndBtn');
  try {
    assert.equal(quick.getAttribute('aria-pressed'), 'true', '기본은 켜짐');
    assert.match(quick.getAttribute('aria-label'), /켜짐/);
    quick.click();
    assert.equal(localStorage.getItem('workout-check:sound'), 'off');
    assert.equal(quick.getAttribute('aria-pressed'), 'false');
    assert.equal(main.getAttribute('aria-pressed'), 'false', '설정 탭 버튼도 같이 바뀜');
    main.click();
    assert.equal(quick.getAttribute('aria-pressed'), 'true', '반대로도 같이 바뀜');
  } finally {
    localStorage.removeItem('workout-check:sound');
    played.length = 0;
  }
});

test('효과음: 소리가 끝나고 조용해지면 오디오를 잠재워 다른 앱 소리를 붙잡지 않고, 다음 소리에 깨움', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { playSound, releaseSound } = await import('../js/sound.js');
  localStorage.removeItem('workout-check:sound');
  const calls = [];
  class SleepyAudio extends FakeAudio {
    suspend() { calls.push('suspend'); this.state = 'suspended'; return Promise.resolve(); }
    resume() { calls.push('resume'); this.state = 'running'; return Promise.resolve(); }
  }
  globalThis.AudioContext = SleepyAudio;
  try {
    releaseSound();
    played.length = 0;
    playSound('done');
    assert.equal(played.length, 3);
    t.mock.timers.tick(1000);
    assert.deepEqual(calls, [], '소리가 나는 동안·직후에는 잠재우지 않음');
    t.mock.timers.tick(1000);
    assert.deepEqual(calls, ['suspend'], '조용해지면 잠재움');
    playSound('set');
    assert.deepEqual(calls, ['suspend', 'resume'], '다음 소리에 같은 오디오를 깨움(누르지 않아도: 휴식 끝 알림)');
    await Promise.resolve();
    await Promise.resolve();
    assert.equal(played.length, 4, '깨운 뒤 소리가 남');
  } finally {
    releaseSound();
    delete globalThis.AudioContext;
    played.length = 0;
  }
});

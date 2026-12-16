import { mock, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { JSDOM } from 'jsdom';
import { mountTabs, tabFromHash } from '../js/ui/tabs.js';
import { value } from './helpers/css.mjs';

const W = 400; // 화면 폭

/** jsdom에는 화면 배치가 없어 넘기는 틀의 폭·가로 스크롤 위치를 흉내 냄 */
function setup(url = 'http://localhost/', { reduce = false } = {}) {
  const dom = new JSDOM(
    `<!doctype html><body>
      <main id="pager">
        <div class="page" data-tab="today"><div id="a"></div></div>
        <div class="page" data-tab="record"><div id="b"><details id="d"></details></div></div>
        <div class="page" data-tab="routine"><div id="r"></div></div>
        <div class="page" data-tab="quotes"><div id="q"></div></div>
        <div class="page" data-tab="settings"><div id="c"></div></div>
      </main>
      <nav id="nav"><button data-tab="today"></button><button data-tab="record"></button><button data-tab="routine"></button><button data-tab="quotes"></button><button data-tab="settings"></button></nav>
    </body>`,
    { url },
  );
  const w = dom.window;
  const doc = w.document;
  const el = (id) => doc.getElementById(id);
  if (reduce) w.matchMedia = (q) => ({ matches: q.includes('reduce') });
  const pager = el('pager');
  let left = 0;
  const scrolls = [];
  Object.defineProperty(pager, 'clientWidth', { value: W });
  Object.defineProperty(pager, 'scrollLeft', { get: () => left, set: (v) => { left = v; } });
  pager.scrollTo = (opts) => {
    scrolls.push(opts);
    left = opts.left;
  };
  const tabs = mountTabs(el('nav'), pager, { win: w, doc });
  const page = (name) => doc.querySelector(`.page[data-tab="${name}"]`);
  const btn = (name) => doc.querySelector(`button[data-tab="${name}"]`);
  /** 손으로 밀어 가로 위치가 바뀐 것처럼 scroll 이벤트를 보냄 */
  const drag = (x) => {
    left = x;
    pager.dispatchEvent(new w.Event('scroll'));
  };
  return { w, doc, el, tabs, pager, page, btn, drag, scrolls, get left() { return left; } };
}

test('탭 이름은 주소 뒤 #이름에서 읽고, 모르는 값은 첫 화면(하루)으로', () => {
  assert.equal(tabFromHash(''), 'routine');
  assert.equal(tabFromHash('#today'), 'today', '예전 오늘 탭 주소는 운동 탭');
  assert.equal(tabFromHash('#workout'), 'today');
  assert.equal(tabFromHash('#record'), 'record');
  assert.equal(tabFromHash('#settings'), 'settings');
  assert.equal(tabFromHash('#quotes'), 'quotes');
  assert.equal(tabFromHash('#quote'), 'quotes');
  assert.equal(tabFromHash('#stats'), 'record', '기록·통계를 합치기 전 주소도 기록 탭으로');
  assert.equal(tabFromHash('#log'), 'record');
  assert.equal(tabFromHash('#엉뚱'), 'routine');
});

test('탭: 처음엔 하루 화면, 다른 화면은 inert(탭 키·화면 읽기에서 건너뜀)', () => {
  const { tabs, page, btn, doc } = setup();
  assert.equal(tabs.current, 'routine');
  assert.equal(page('routine').hasAttribute('inert'), false);
  assert.equal(page('today').hasAttribute('inert'), true);
  assert.equal(page('record').hasAttribute('inert'), true);
  assert.equal(page('settings').getAttribute('aria-hidden'), 'true');
  assert.equal(btn('routine').getAttribute('aria-current'), 'page');
  assert.equal(doc.documentElement.dataset.tab, 'routine');
});

test('탭: 버튼을 누르면 그 화면으로 바로 전환하고(미끄러지지 않음) 주소에 남김, 접힌 항목은 펼침', () => {
  const s = setup();
  s.btn('record').click();
  assert.deepEqual(s.scrolls.at(-1), { left: W, behavior: 'auto' });
  assert.equal(s.tabs.current, 'record');
  assert.equal(s.w.location.hash, '#record');
  assert.equal(s.btn('record').getAttribute('aria-current'), 'page');
  assert.equal(s.btn('record').getAttribute('aria-current'), 'page');
  assert.equal(s.btn('today').getAttribute('aria-current'), null);
  assert.equal(s.page('record').hasAttribute('inert'), false);
  assert.equal(s.page('today').hasAttribute('inert'), true);
  assert.equal(s.el('d').open, true, '기록·설정 탭 안의 접힌 항목은 펼쳐 줌');
  s.btn('today').click();
  assert.equal(s.left, 0);
  assert.equal(s.w.location.hash, '#today');
  s.btn('routine').click();
  assert.equal(s.left, 2 * W);
  assert.equal(s.w.location.hash, '');
});

test('탭: 주소의 #settings로 열면 설정 화면에서 시작(움직임 없이), 이벤트로도 이동', () => {
  const s = setup('http://localhost/#settings');
  assert.equal(s.tabs.current, 'settings');
  assert.deepEqual(s.scrolls[0], { left: 4 * W, behavior: 'auto' });
  s.doc.dispatchEvent(new s.w.CustomEvent('workout:goto-tab', { detail: 'today' }));
  assert.equal(s.tabs.current, 'today');
  assert.equal(s.left, 0);
});

test('손으로 넘기기: 미는 동안 가까운 화면을 따라 탭 표시가 바뀌고, 멈추면 주소에 남음', (t) => {
  mock.timers.enable({ apis: ['setTimeout'] });
  t.after(() => mock.timers.reset());
  const s = setup();
  s.drag(2 * W + 150);
  assert.equal(s.tabs.current, 'routine', '반이 안 넘었으면 그대로');
  s.drag(2 * W + 260);
  assert.equal(s.tabs.current, 'quotes', '반을 넘기면 탭 표시가 바로 바뀜');
  assert.equal(s.w.location.hash, '', '아직 멈추지 않았으면 주소는 그대로');
  s.drag(3 * W);
  mock.timers.tick(120);
  assert.equal(s.w.location.hash, '#quotes', '멈추면 주소에 남김');
  s.drag(4 * W);
  s.pager.dispatchEvent(new s.w.Event('scrollend')); // scrollend가 있는 브라우저는 바로
  assert.equal(s.w.location.hash, '#settings');
  assert.equal(s.btn('settings').getAttribute('aria-current'), 'page');
});

test('뒤로 가기(popstate)는 주소의 탭으로 넘기되 주소를 새로 쌓지 않음', () => {
  const s = setup();
  s.btn('record').click();
  const before = s.w.history.length;
  s.w.history.replaceState(null, '', '/');
  s.w.dispatchEvent(new s.w.PopStateEvent('popstate'));
  assert.equal(s.tabs.current, 'routine');
  assert.equal(s.left, 2 * W);
  assert.equal(s.w.history.length, before);
});

test('다른 화면에서 옮겨 달라는 이벤트(goto-tab)는 부드럽게, 움직임 줄이기 설정이면 바로', () => {
  const s = setup();
  s.doc.dispatchEvent(new s.w.CustomEvent('workout:goto-tab', { detail: 'settings' }));
  assert.deepEqual(s.scrolls.at(-1), { left: 4 * W, behavior: 'smooth' });
  const r = setup(undefined, { reduce: true });
  r.doc.dispatchEvent(new r.w.CustomEvent('workout:goto-tab', { detail: 'settings' }));
  assert.deepEqual(r.scrolls.at(-1), { left: 4 * W, behavior: 'auto' });
});

test('탭 전환이 "불러오는 중…" 문구를 다시 띄우지 않음(탭 대상에서 제외)', () => {
  const main = readFileSync(new URL('../js/main.js', import.meta.url), 'utf8');
  const call = main.slice(main.indexOf('mountTabs('), main.indexOf(';', main.indexOf('mountTabs(')));
  assert.ok(!call.includes('boot-status'));
});

test('화면 구성: 다섯 탭 화면이 가로로 나란히 붙고 한 화면씩 넘어감', () => {
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  for (const tab of ['routine', 'today', 'record', 'quotes', 'settings']) assert.match(html, new RegExp(`<div class="page" data-tab="${tab}">`));
  assert.equal(value('.pager', 'scroll-snap-type'), 'x mandatory');
  assert.equal(value('.pager', 'overscroll-behavior-x'), 'contain');
  assert.equal(value('.page', 'scroll-snap-align'), 'start');
  assert.equal(value('.page', 'scroll-snap-stop'), 'always');
  assert.equal(value('.page', 'overflow-y'), 'auto', '화면마다 세로 스크롤 따로');
});

test('홈 화면 앱: 화면을 끝까지 쓰고(viewport-fit=cover) 위·아래 안전 영역만큼 여백을 직접 둠', () => {
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  assert.ok(html.includes('viewport-fit=cover'));
  assert.equal(value('.standalone .wrap', 'padding-top'), 'calc(env(safe-area-inset-top, 0px) + 14px)');
  // 탭 막대(M3 navigation bar)는 화면 아래 끝에 붙고 홈 표시줄 영역만큼 늘어남. 탭 막대에 붙는 것들은 모두 --tabbar-h로 맞춤
  assert.equal(value('.tabbar', 'bottom'), '0');
  assert.equal(value('.tabbar', 'height'), 'calc(80px + env(safe-area-inset-bottom, 0px))');
  assert.equal(value('.tabbar', 'padding-bottom', { raw: true }), undefined);
  assert.match(value('.tabbar', 'padding', { raw: true }), /var\(--tabbar-pad\)/, '버튼은 홈 표시줄 위에 놓임');
  assert.equal(value('.tab-ind', 'width'), '64px', 'M3 active indicator 64×32');
  assert.equal(value('.tab-ind', 'height'), '32px');
  assert.equal(value('.wrap', 'padding-bottom', { raw: true }), 'calc(var(--tabbar-h) + 8px)');
  assert.equal(value('.page[data-tab="today"]', 'padding-bottom', { raw: true }), 'calc(var(--tabbar-h) + 8px)');
  assert.equal(value('.savebar.dirty', 'bottom', { raw: true }), 'calc(var(--tabbar-h) + 8px)');
});

test('탭 위 짧은 막대: 화면을 미는 만큼 옆 탭 버튼 쪽으로 따라 움직임', () => {
  const dom = new JSDOM(
    `<!doctype html><body><main id="pager">
      <div class="page" data-tab="today"></div><div class="page" data-tab="record"></div><div class="page" data-tab="routine"></div><div class="page" data-tab="quotes"></div><div class="page" data-tab="settings"></div>
    </main><nav id="nav"><i class="tab-ind"></i><button data-tab="today"></button><button data-tab="record"></button><button data-tab="routine"></button><button data-tab="quotes"></button><button data-tab="settings"></button></nav></body>`,
    { url: 'http://localhost/' },
  );
  const w = dom.window;
  const doc = w.document;
  const pager = doc.getElementById('pager');
  let left = 0;
  Object.defineProperty(pager, 'clientWidth', { value: W });
  Object.defineProperty(pager, 'scrollLeft', { get: () => left, set: (v) => { left = v; } });
  pager.scrollTo = (o) => { left = o.left; };
  // 버튼 다섯 개가 130px씩 나란히(가운데 65 · 195 · 325 · 455 · 585), 막대 폭 28px
  doc.querySelectorAll('nav button').forEach((b, i) => {
    Object.defineProperty(b, 'offsetLeft', { value: i * 130 });
    Object.defineProperty(b, 'offsetWidth', { value: 130 });
  });
  const ind = doc.querySelector('.tab-ind');
  Object.defineProperty(ind, 'offsetWidth', { value: 28 });
  mountTabs(doc.getElementById('nav'), pager, { win: w, doc });
  assert.equal(ind.style.transform, 'translate3d(311.0px, 0, 0)', '처음엔 하루 버튼 가운데(325 − 14)');
  left = W / 4; // 운동 → 기록 사이 1/4
  pager.dispatchEvent(new w.Event('scroll'));
  assert.equal(ind.style.transform, 'translate3d(83.5px, 0, 0)', '65 + 130 × 0.25 − 14');
  left = 3 * W;
  pager.dispatchEvent(new w.Event('scroll'));
  assert.equal(ind.style.transform, 'translate3d(441.0px, 0, 0)', '명언 버튼 가운데(455 − 14)');
  left = 4 * W;
  pager.dispatchEvent(new w.Event('scroll'));
  assert.equal(ind.style.transform, 'translate3d(571.0px, 0, 0)', '설정 버튼 가운데(585 − 14)');
});

test('탭 표시 막대는 하나만 두고 tabs.js가 위치를 정함', () => {
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  assert.match(html, /<nav class="tabbar"[^>]*>\s*<i class="tab-ind" aria-hidden="true"><\/i>/);
  assert.equal(value('.tab-ind', 'position'), 'absolute');
});

test('미는 도중에는 아래 탭 표시만 바꾸고, 화면 쪽 무거운 표시(inert)는 멈춘 뒤에 바꿈(막대가 끊기지 않게)', (t) => {
  mock.timers.enable({ apis: ['setTimeout'] });
  t.after(() => mock.timers.reset());
  const s = setup();
  s.drag(2 * W + 260);
  assert.equal(s.btn('quotes').getAttribute('aria-current'), 'page', '탭 표시는 바로');
  assert.equal(s.page('quotes').hasAttribute('inert'), true, '화면 쪽은 아직 그대로');
  assert.equal(s.doc.documentElement.dataset.tab, 'routine');
  s.drag(3 * W);
  mock.timers.tick(120);
  assert.equal(s.page('quotes').hasAttribute('inert'), false, '멈추면 바꿈');
  assert.equal(s.page('routine').hasAttribute('inert'), true);
  assert.equal(s.doc.documentElement.dataset.tab, 'quotes');
});

test('스크롤 연동 애니메이션을 지원하면 막대는 CSS가 움직이고, tabs.js는 버튼 위치(--ind-0~4)만 넣음', () => {
  const dom = new JSDOM(
    `<!doctype html><body><main id="pager"><div class="page" data-tab="today"></div><div class="page" data-tab="record"></div><div class="page" data-tab="routine"></div><div class="page" data-tab="quotes"></div><div class="page" data-tab="settings"></div></main>
    <nav id="nav"><i class="tab-ind"></i><button data-tab="today"></button><button data-tab="record"></button><button data-tab="routine"></button><button data-tab="quotes"></button><button data-tab="settings"></button></nav></body>`,
    { url: 'http://localhost/' },
  );
  const w = dom.window;
  const doc = w.document;
  w.CSS = { supports: () => true };
  const pager = doc.getElementById('pager');
  let left = 0;
  Object.defineProperty(pager, 'clientWidth', { value: W });
  Object.defineProperty(pager, 'scrollLeft', { get: () => left, set: (v) => { left = v; } });
  pager.scrollTo = (o) => { left = o.left; };
  doc.querySelectorAll('nav button').forEach((b, i) => {
    Object.defineProperty(b, 'offsetLeft', { value: i * 130 });
    Object.defineProperty(b, 'offsetWidth', { value: 130 });
  });
  const ind = doc.querySelector('.tab-ind');
  Object.defineProperty(ind, 'offsetWidth', { value: 28 });
  mountTabs(doc.getElementById('nav'), pager, { win: w, doc });
  assert.equal(ind.classList.contains('linked'), true);
  assert.equal(ind.style.getPropertyValue('--ind-0'), '51.0px');
  assert.equal(ind.style.getPropertyValue('--ind-3'), '441.0px');
  assert.equal(ind.style.getPropertyValue('--ind-4'), '571.0px');
  left = W;
  pager.dispatchEvent(new w.Event('scroll'));
  assert.equal(ind.style.transform, '', '직접 옮기지 않음');
  assert.match(readFileSync(new URL('../style.css', import.meta.url), 'utf8'), /@supports \(animation-timeline: --a\) and \(timeline-scope: --a\) \{[\s\S]*?\.tab-ind\.linked \{ animation: tab-ind linear both; animation-timeline: --pager; \}/);
});

test('탭: 보고 있는 탭을 다시 누르면 그 화면 맨 위로 올라가고, 화면은 그대로', () => {
  const { tabs, page, btn, scrolls } = setup();
  const p = page('routine');
  const tops = [];
  p.scrollTo = (opts) => tops.push(opts);
  const before = scrolls.length;
  btn('routine').click();
  assert.deepEqual(tops, [{ top: 0, behavior: 'smooth' }]);
  assert.equal(scrolls.length, before, '가로 화면은 움직이지 않음');
  assert.equal(tabs.current, 'routine');
});

// 아래 탭(하루 / 운동 / 기록 / 명언 / 설정): 다섯 화면을 가로로 나란히 두고 한 화면씩 넘기는 구성.
// 화면을 옆으로 밀면 옆 화면이 함께 따라오고, 손을 떼면 가까운 화면에 붙습니다(브라우저 기본 가로 스크롤·스냅이라 휴대폰 관성 그대로).
// 화면마다 세로 스크롤 위치를 따로 기억하고, 주소 뒤 #record 처럼 현재 탭을 남겨 새로고침·뒤로 가기에도 같은 탭이 열립니다.

import { EV } from '../events.js';

// 첫 화면은 하루 루틴(routine). 운동 탭의 이름은 예전 주소(#today)를 지키려고 today 그대로 둠
export const TABS = ['today', 'record', 'routine', 'quotes', 'settings'];
const DEFAULT_TAB = 'routine';
const ALIAS = { '': 'routine', quote: 'quotes', workout: 'today', log: 'record', stats: 'record' }; // 기록·통계를 하나로 합친 뒤의 이름(#log·#stats)도 기록 탭으로

export const tabFromHash = (hash) => {
  const name = String(hash || '').replace(/^#/, '');
  return TABS.includes(name) ? name : (ALIAS[name] ?? DEFAULT_TAB);
};

const SETTLE_MS = 120; // 스크롤이 멈춘 뒤 이만큼 지나면 넘김이 끝난 것으로 봄(scrollend가 없는 브라우저용)

/**
 * nav: 탭 버튼이 든 요소(button[data-tab]), pager: 가로로 넘기는 틀(안에 .page[data-tab] 다섯 개).
 * 다른 화면에서 'workout:goto-tab' 이벤트(detail: 탭 이름)로도 탭을 바꿀 수 있음.
 */
export function mountTabs(nav, pager, { win = window, doc = document } = {}) {
  const pages = TABS.map((name) => pager.querySelector(`.page[data-tab="${name}"]`));
  const reduced = () => typeof win.matchMedia === 'function' && win.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const width = () => pager.clientWidth || win.innerWidth || 1;
  const nearest = () => TABS[Math.min(TABS.length - 1, Math.max(0, Math.round(pager.scrollLeft / width())))];
  let current = null;
  let committed = null; // 주소에 남긴 탭

  // 탭 위 짧은 막대: 가로 스크롤 위치(0 = 하루 … 4 = 설정)에 맞춰 버튼 가운데 사이를 미끄러짐
  const ind = nav.querySelector('.tab-ind');
  const buttons = TABS.map((name) => nav.querySelector(`button[data-tab="${name}"]`));
  // 버튼 가운데 위치는 미리 재 둠: 미는 동안 매 프레임 다시 재면(강제 레이아웃) 막대가 뚝뚝 끊김
  let centers = null;
  let half = 0;
  // 스크롤 연동 애니메이션(style.css의 .tab-ind.linked)을 쓸 수 있으면 막대는 브라우저가 움직이고, 여기서는 위치만 알려 줌
  const linked = !!ind && typeof win.CSS !== 'undefined' && typeof win.CSS.supports === 'function'
    && win.CSS.supports('animation-timeline: --a') && win.CSS.supports('timeline-scope: --a');
  if (linked) ind.classList.add('linked');
  function measure() {
    if (!ind || buttons.some((b) => !b)) return;
    centers = buttons.map((b) => b.offsetLeft + b.offsetWidth / 2);
    half = ind.offsetWidth / 2;
    if (linked) centers.forEach((c, i) => ind.style.setProperty(`--ind-${i}`, `${(c - half).toFixed(1)}px`));
  }
  function placeIndicator() {
    if (!centers || linked) return;
    const pos = Math.min(TABS.length - 1, Math.max(0, pager.scrollLeft / width()));
    const i = Math.min(Math.floor(pos), TABS.length - 2);
    const x = centers[i] + (centers[i + 1] - centers[i]) * (pos - i) - half;
    ind.style.transform = `translate3d(${x.toFixed(1)}px, 0, 0)`;
  }

  /** 아래 탭 표시만 바꿈(가벼움). 넘기는 도중에도 가까운 화면을 따라 바로 바뀜 */
  function select(name) {
    if (name === current) return;
    current = name;
    for (const b of buttons) {
      if (!b) continue;
      const on = b.dataset.tab === name;
      if (on) b.setAttribute('aria-current', 'page');
      else b.removeAttribute('aria-current');
    }
  }

  /** 화면 쪽 표시까지 바꿈(모든 화면에 영향을 줘 무거움): 넘김이 멈췄을 때·버튼으로 옮길 때만 */
  let shown = null;
  function mark(name) {
    select(name);
    if (name === shown) return;
    shown = name;
    doc.documentElement.dataset.tab = name;
    TABS.forEach((tab, i) => {
      const page = pages[i];
      if (!page) return;
      // 보이지 않는 화면은 탭 키·화면 읽기 프로그램이 건너뛰게
      if (tab === name) page.removeAttribute('inert');
      else page.setAttribute('inert', '');
      page.setAttribute('aria-hidden', String(tab !== name));
    });
    // 기록의 상세 항목과 운동 도감은 사용자가 선택한 펼침 상태를 유지합니다.
    const page = pages[TABS.indexOf(name)];
    if ((name === 'record' || name === 'settings') && page) page.querySelectorAll('details:not(.libbox):not(.record-fold):not(.wt-goalbox):not(#planBox):not(.round-details)').forEach((d) => (d.open = true)); // 운동 도감은 길어서 접어 둠
  }

  /** 넘김이 끝났을 때 주소에 남김 */
  function commit(name, { push = true } = {}) {
    mark(name);
    if (name === committed) return;
    committed = name;
    if (!push) return;
    try {
      win.history.pushState(null, '', name === DEFAULT_TAB ? win.location.pathname + win.location.search : `#${name}`);
    } catch {
      /* 주소 기록을 못 남겨도 탭은 바뀜 */
    }
  }

  /** 그 탭 화면으로 넘김 (smooth: 부드럽게, 움직임 줄이기 설정이면 바로) */
  function go(name, { push = true, smooth = true } = {}) {
    if (!TABS.includes(name)) name = DEFAULT_TAB;
    const left = TABS.indexOf(name) * width();
    if (typeof pager.scrollTo === 'function') pager.scrollTo({ left, behavior: smooth && !reduced() ? 'smooth' : 'auto' });
    else pager.scrollLeft = left;
    commit(name, { push });
  }

  nav.addEventListener('click', (ev) => {
    const b = ev.target.closest('button[data-tab]');
    if (!b) return;
    if (b.dataset.tab === current) { // 이미 보는 탭을 다시 누르면 맨 위로
      const page = pages[TABS.indexOf(current)];
      const scroller = page?.querySelector('.today-scroll') || page;
      if (scroller && typeof scroller.scrollTo === 'function') scroller.scrollTo({ top: 0, behavior: reduced() ? 'auto' : 'smooth' });
      else if (scroller) scroller.scrollTop = 0;
      return;
    }
    go(b.dataset.tab, { smooth: false }); // 탭 버튼은 미끄러지지 않고 바로 전환
  });

  // 손으로 넘길 때: 가까운 화면을 따라 탭 표시를 바로 바꾸고, 멈추면 주소에 남김
  let settleTimer = 0;
  const settled = () => {
    clearTimeout(settleTimer);
    settleTimer = 0;
    commit(nearest());
  };
  // scroll 이벤트는 브라우저가 이미 프레임마다 한 번 보내므로 그 자리에서 바로 옮김
  // (requestAnimationFrame으로 미루면 한 프레임 늦게 따라와 오히려 어긋남)
  pager.addEventListener('scroll', () => {
    placeIndicator();
    select(nearest());
    clearTimeout(settleTimer);
    settleTimer = setTimeout(settled, SETTLE_MS);
  }, { passive: true });
  pager.addEventListener('scrollend', settled);

  // 화면 크기가 바뀌면(돌리기 등) 보던 화면에 다시 맞춤
  win.addEventListener('resize', () => {
    if (current) pager.scrollLeft = TABS.indexOf(current) * width();
    measure();
    placeIndicator();
  });
  win.addEventListener('popstate', () => go(tabFromHash(win.location.hash), { push: false }));
  doc.addEventListener(EV.gotoTab, (ev) => go(ev.detail));

  // 주소의 #settings 같은 조각은 같은 id(#settings)를 가진 요소로 화면을 내려 버리므로, 주소에서 열 때는 그 탭 화면을 맨 위로 맞춤.
  // 뒤로 가기에서는 브라우저가 스크롤 위치를 건드리지 않게 함(화면마다 위치를 따로 기억)
  try {
    win.history.scrollRestoration = 'manual';
  } catch {
    /* 지원하지 않으면 그대로 */
  }
  const fromAddress = () => {
    go(tabFromHash(win.location.hash), { push: false, smooth: false });
    const page = pages[TABS.indexOf(current)];
    const scroller = page?.querySelector('.today-scroll') || page;
    if (scroller) scroller.scrollTop = 0;
    pager.scrollTop = 0; // #today 주소로 열면 틀 자체도 내려가 탭 제목이 덮개 뒤로 숨음
  };
  fromAddress();
  measure();
  placeIndicator();
  win.addEventListener('load', () => {
    fromAddress();
    measure(); // 글꼴이 늦게 와 버튼 폭이 바뀌어도 맞춤
    placeIndicator();
  }, { once: true });
  committed = current;
  return { show: go, get current() { return current; } };
}

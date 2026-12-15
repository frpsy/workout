// 명언: 하루 탭 위쪽의 ‘오늘의 문장’ 카드와, 명언 전부를 찾고 고르고 저장하며 보는 명언 탭.
// 오늘의 문장은 평소 두 줄로 두고, 누르면 세 줄까지 보입니다(다시 누르면 두 줄). 오른쪽 끝 화살표는 카드 위에 겹쳐 펼쳐 아래 루틴을 밀어내지 않습니다.
// 명언 탭은 위에 한 장씩 넘겨 보는 카드(카드를 누르면 다음 문장), 그 아래 찾기·출처 고르기·저장한 문장, 출처마다 묶은 목록입니다.

import { EV, emit, on } from '../events.js';
import { citeOf, favIds, matchQuote, pickQuote, QUOTES, shareText, SOURCES, toggleFav } from '../quotes.js';
import { $, esc, haptic } from './dom.js';

const HEART = '<svg class="qt-heart" viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M12 20.3 10.6 19C5.4 14.3 2 11.2 2 7.5 2 4.4 4.4 2 7.5 2c1.7 0 3.4.8 4.5 2.1C13.1 2.8 14.8 2 16.5 2 19.6 2 22 4.4 22 7.5c0 3.7-3.4 6.8-8.6 11.5Z"/></svg>';
const COPY = '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M8 7V4.5A1.5 1.5 0 0 1 9.5 3h10A1.5 1.5 0 0 1 21 4.5v10a1.5 1.5 0 0 1-1.5 1.5H17M4.5 8h10A1.5 1.5 0 0 1 16 9.5v10a1.5 1.5 0 0 1-1.5 1.5h-10A1.5 1.5 0 0 1 3 19.5v-10A1.5 1.5 0 0 1 4.5 8Z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/></svg>';
const CHEV = '<svg class="qt-chev" viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="m6 9 6 6 6-6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';

const byId = new Map(QUOTES.map((v) => [v.id, v]));

/** 저장 단추의 모양과 읽어 주는 말 */
function setFavButton(btn, isOn) {
  btn.setAttribute('aria-pressed', String(isOn));
  btn.setAttribute('aria-label', isOn ? '저장 취소' : '저장');
  btn.title = isOn ? '저장 취소' : '저장';
}

/** 문장과 출처를 복사. 클립보드를 못 쓰는 브라우저는 숨은 입력칸으로 */
async function copyQuote(quote) {
  const text = shareText(quote);
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.cssText = 'position:fixed;opacity:0;pointer-events:none';
      document.body.append(ta);
      ta.select();
      const ok = document.execCommand?.('copy') ?? false;
      ta.remove();
      return ok;
    } catch {
      return false;
    }
  }
}

/** 하루 탭의 오늘의 문장 카드. el: 카드를 채울 빈 요소 */
export function mountDailyQuote(el, { random = Math.random } = {}) {
  if (!el) return null;
  el.innerHTML = `
    <div class="qt-row">
      <button type="button" class="qt-peek" id="qtPeek" aria-label="문장 더 보기" aria-expanded="false">
        <span class="qt-linebox"><span class="qt-line" id="qtLine"></span></span>
      </button>
      <button type="button" class="qt-open" id="qtOpen" aria-expanded="false" aria-controls="qtPop" aria-label="오늘의 문장 펼치기">${CHEV}</button>
    </div>
    <div class="qt-pop" id="qtPop" role="group" aria-label="오늘의 문장 전체" tabindex="-1" hidden>
      <button type="button" class="qt-pop-head" id="qtFold" aria-label="오늘의 문장 접기"><span class="qt-k">오늘의 문장</span>${CHEV}</button>
      <blockquote class="qt-text" id="qtText"></blockquote>
      <p class="qt-cite" id="qtCite"></p>
      <div class="qt-acts">
        <button type="button" class="link" id="qtAll">명언 모두 보기</button>
        <button type="button" class="link qt-savebtn" id="qtFav" aria-pressed="false">${HEART}<span>저장</span></button>
        <button type="button" class="link" id="qtNext">다른 문장</button>
      </div>
    </div>
  `;
  const peek = $('#qtPeek', el);
  const opener = $('#qtOpen', el);
  const pop = $('#qtPop', el);
  const fav = $('#qtFav', el);
  let current = null;
  const show = (quote) => {
    current = quote;
    more(false);
    $('#qtLine', el).textContent = quote.text;
    $('#qtText', el).textContent = quote.text;
    $('#qtCite', el).textContent = citeOf(quote);
    const saved = favIds().has(quote.id);
    fav.setAttribute('aria-pressed', String(saved)); // 보이는 글자 ‘저장’에 눌림 상태로 알림
    $('span', fav).textContent = saved ? '저장됨' : '저장';
    el.dataset.quote = String(quote.id);
  };
  const isOpen = () => !pop.hidden;
  function more(on) {
    el.classList.toggle('qt-more', on); // 전역 .more(종목 줄 ⌄ 버튼, 26px)와 겹치지 않게 qt- 이름
    peek.setAttribute('aria-expanded', String(on));
  }
  const outside = (ev) => { if (!el.contains(ev.target)) close(false); };
  function open() {
    pop.hidden = false;
    el.classList.add('open');
    opener.setAttribute('aria-expanded', 'true');
    document.addEventListener('pointerdown', outside, true);
    pop.focus({ preventScroll: true });
  }
  function close(returnFocus = true) {
    if (!isOpen()) return;
    pop.hidden = true;
    el.classList.remove('open');
    opener.setAttribute('aria-expanded', 'false');
    document.removeEventListener('pointerdown', outside, true);
    if (returnFocus) opener.focus({ preventScroll: true });
  }
  show(pickQuote({ random }));
  const next = () => {
    haptic();
    show(pickQuote({ random, avoid: current.id }));
  };
  peek.addEventListener('click', next); // 문장을 누르면 다른 문장
  opener.addEventListener('click', () => (isOpen() ? close() : open())); // 오른쪽 끝 화살표로 펼침(오른손 엄지 자리)
  $('#qtFold', el).addEventListener('click', () => close());
  $('#qtText', el).addEventListener('click', next); // 펼친 문장을 눌러도 다른 문장
  el.addEventListener('keydown', (ev) => { if (ev.key === 'Escape' && isOpen()) { ev.stopPropagation(); close(); } });
  pop.addEventListener('focusout', (ev) => { if (isOpen() && ev.relatedTarget && !el.contains(ev.relatedTarget)) close(false); });
  $('#qtNext', el).addEventListener('click', next);
  fav.addEventListener('click', () => {
    haptic();
    const isOn = toggleFav(current.id);
    show(current);
    emit(EV.quoteFav, { id: current.id, on: isOn });
  });
  on(EV.quoteFav, (ev) => { if (ev.detail?.id === current?.id) show(current); });
  $('#qtAll', el).addEventListener('click', () => {
    close(false);
    emit(EV.gotoTab, 'quotes');
  });
  return { get current() { return current; }, get open() { return isOpen(); }, close };
}

/** 명언 탭: 한 장씩 넘겨 보기, 찾기, 출처·저장 고르기, 출처마다 묶은 목록. 앱 상태와 상관없어 한 번만 그림 */
export function mountQuotes(root, { random = Math.random } = {}) {
  const count = (src) => QUOTES.filter((v) => v.src === src).length;
  const shortNames = { marcus: '마르쿠스', eckhart: '에크하르트', kempis: '켐피스' };
  const filters = [
    { id: 'all', label: '전체', n: QUOTES.length },
    { id: 'fav', label: '저장', n: favIds().size, fav: true },
    ...SOURCES.map((s) => ({ id: s.id, label: s.name, n: count(s.id) })),
  ];
  root.innerHTML = `
    <div class="qt-tools-bar">
      <div class="qt-query">
        <input type="search" class="qt-search" id="qtQ" placeholder="문장, 출처, 장 번호로 찾기" aria-label="명언 찾기" enterkeyhint="search" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false">
        <button type="button" class="link" id="qtDone">완료</button>
      </div>
      <div class="qt-filter" role="group" aria-label="출처 고르기">
        ${filters.map((f) => `<button type="button" class="chip${f.fav ? ' qt-favchip' : ''}" data-src="${f.id}"${shortNames[f.id] ? ` aria-label="${esc(f.label)} ${f.n}개"` : ''} aria-pressed="${f.id === 'all'}">${f.fav ? HEART : ''}<span>${esc(shortNames[f.id] || f.label)}</span> <span class="qt-n">${f.n}</span></button>`).join('')}
      </div>
    </div>
    <section class="qt-deck" aria-label="한 장씩 넘겨 보기">
      <p class="qt-k" id="qdKind">한 장씩 넘겨 보기</p>
      <blockquote class="qt-deck-text" id="qdText" aria-live="polite"></blockquote>
      <p class="qt-cite" id="qdCite"></p>
      <div class="qt-deck-acts">
        <button type="button" class="btn ghost" id="qdPrev" disabled>이전</button>
        <button type="button" class="btn" id="qdNext">다음 문장</button>
        <span class="qt-deck-tools">
          <button type="button" class="qt-tool qt-fav" id="qdFav" aria-pressed="false">${HEART}</button>
          <button type="button" class="qt-tool" id="qdCopy" aria-label="문장 복사" title="복사">${COPY}</button>
        </span>
      </div>
    </section>
    <p class="qt-count" id="qtCount" aria-live="polite"></p>
    <p class="qt-empty" id="qtEmpty" hidden></p>
    ${SOURCES.map((s) => `
      <section class="qt-src" data-src="${s.id}" aria-labelledby="qs-${s.id}">
        <h2 class="qt-src-h" id="qs-${s.id}">${esc(s.name)} <span class="qt-book">${esc(s.book)}</span></h2>
        <p class="qt-about">${esc(s.about)}<br><span class="qt-who">${esc(s.who)}</span></p>
        <ol class="qt-list">
          ${QUOTES.filter((v) => v.src === s.id).map((v) => `
            <li class="qt-item" data-id="${v.id}">
              <p>${esc(v.text)}</p>
              <div class="qt-row"><small>${esc(v.ref)}</small><span class="qt-itools">
                <button type="button" class="qt-tool qt-fav" data-act="fav" aria-pressed="false">${HEART}</button>
                <button type="button" class="qt-tool" data-act="copy" aria-label="복사" title="복사">${COPY}</button>
              </span></div>
            </li>`).join('')}
        </ol>
      </section>`).join('')}
    <p class="qt-toast" id="qtToast" role="status" aria-live="polite"></p>
  `;
  const state = { src: 'all', q: '' };
  const filterEl = $('.qt-filter', root);
  const search = $('#qtQ', root);
  const card = $('.qt-deck', root);
  const items = [...root.querySelectorAll('.qt-item')];
  const toastEl = $('#qtToast', root);
  let toastTimer = 0;
  const toast = (msg) => {
    toastEl.textContent = msg;
    toastEl.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.remove('show'), 1800);
  };

  /** 지금 고른 출처·저장·검색에 맞는 명언들 */
  const pool = () => {
    const favs = favIds();
    return QUOTES.filter((v) => (state.src === 'all' || (state.src === 'fav' ? favs.has(v.id) : v.src === state.src)) && matchQuote(v, state.q));
  };

  // 한 장씩 넘겨 보기: 지금 보이는 범위에서 무작위로, 이전은 지나온 순서대로
  const deck = { history: [], at: -1 };
  const deckShow = () => {
    const v = byId.get(deck.history[deck.at]);
    $('#qdText', root).textContent = v ? v.text : '보여 줄 문장이 없어요.';
    $('#qdCite', root).textContent = v ? citeOf(v) : '';
    $('#qdPrev', root).disabled = deck.at <= 0;
    const fb = $('#qdFav', root);
    fb.disabled = !v;
    $('#qdCopy', root).disabled = !v;
    if (v) setFavButton(fb, favIds().has(v.id));
    root.dataset.deck = v ? String(v.id) : '';
  };
  const deckNext = () => {
    if (deck.at < deck.history.length - 1) { deck.at += 1; return deckShow(); }
    const list = pool();
    const cur = deck.history[deck.at];
    const choices = list.length > 1 ? list.filter((v) => v.id !== cur) : list;
    if (!choices.length) return deckShow();
    const v = choices[Math.min(choices.length - 1, Math.floor(random() * choices.length))];
    deck.history = deck.history.slice(0, deck.at + 1).concat(v.id).slice(-50);
    deck.at = deck.history.length - 1;
    deckShow();
  };

  const syncFavs = () => {
    const favs = favIds();
    for (const li of items) setFavButton($('.qt-fav', li), favs.has(Number(li.dataset.id)));
    $('.qt-favchip .qt-n', root).textContent = String(favs.size);
    deckShow();
  };

  const apply = () => {
    const keep = new Set(pool().map((v) => v.id));
    for (const li of items) li.hidden = !keep.has(Number(li.dataset.id));
    root.querySelectorAll('.qt-src').forEach((sec) => { sec.hidden = !sec.querySelector('.qt-item:not([hidden])'); });
    $('#qtCount', root).textContent = state.q || state.src !== 'all' ? `${keep.size}개` : `모두 ${keep.size}개`;
    // 검색 중에는 무작위 문장 대신 찾은 목록을 바로 보여 줍니다.
    root.classList.toggle('qt-searching', !!state.q);
    card.hidden = !!state.q || !keep.size;
    const empty = $('#qtEmpty', root);
    empty.hidden = keep.size > 0;
    empty.textContent = state.src === 'fav' && !state.q ? '마음에 드는 문장의 하트를 누르면 여기에 모여요.' : '찾는 문장이 없어요. 다른 낱말로 찾아보세요.';
  };

  filterEl.addEventListener('click', (ev) => {
    const b = ev.target.closest('button[data-src]');
    if (!b) return;
    search.blur();
    state.src = b.dataset.src;
    filterEl.querySelectorAll('button[data-src]').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
    const s = SOURCES.find((x) => x.id === state.src);
    $('#qdKind', root).textContent = s ? `${s.name}에서 한 장씩` : state.src === 'fav' ? '저장한 문장에서 한 장씩' : '한 장씩 넘겨 보기';
    apply();
    deck.history = []; deck.at = -1;
    if (!card.hidden) deckNext();
  });

  const updateSearch = () => {
    const q = search.value.trim();
    if (state.q === q) return;
    state.q = q;
    apply();
    if (!card.hidden && deck.at < 0) deckNext();
  };
  let composing = false;
  search.addEventListener('compositionstart', () => { composing = true; });
  search.addEventListener('compositionend', () => {
    composing = false;
    updateSearch();
  });
  search.addEventListener('input', (ev) => {
    if (!composing && !ev.isComposing) updateSearch();
  });
  search.addEventListener('keydown', (ev) => {
    if (ev.key !== 'Enter' || composing || ev.isComposing || ev.keyCode === 229) return;
    ev.preventDefault();
    updateSearch();
    search.blur();
  });
  const done = $('#qtDone', root);
  done.addEventListener('mousedown', (ev) => ev.preventDefault());
  done.addEventListener('click', () => {
    search.blur();
    done.blur();
  });

  // iOS에서 키보드가 화면 아래를 덮어도 마지막 검색 결과까지 스크롤할 수 있게 합니다.
  const viewport = window.visualViewport;
  function fitKeyboard() {
    const covered = Math.max(0, window.innerHeight - viewport.height - viewport.offsetTop);
    root.style.paddingBottom = covered ? `${covered}px` : '';
  }
  search.addEventListener('focus', () => {
    if (!viewport) return;
    fitKeyboard();
    viewport.addEventListener('resize', fitKeyboard);
    viewport.addEventListener('scroll', fitKeyboard);
  });
  search.addEventListener('blur', () => {
    composing = false;
    updateSearch();
    viewport?.removeEventListener('resize', fitKeyboard);
    viewport?.removeEventListener('scroll', fitKeyboard);
    root.style.paddingBottom = '';
  });

  const favToggle = (id) => {
    haptic();
    const isOn = toggleFav(id);
    toast(isOn ? '저장했어요' : '저장을 뺐어요');
    emit(EV.quoteFav, { id, on: isOn });
  };
  const copy = async (id) => toast((await copyQuote(byId.get(id))) ? '복사했어요' : '복사하지 못했어요');

  root.addEventListener('click', (ev) => {
    const b = ev.target.closest('.qt-item [data-act]');
    if (!b) return;
    const id = Number(b.closest('.qt-item').dataset.id);
    if (b.dataset.act === 'fav') favToggle(id);
    else copy(id);
  });
  $('#qdNext', root).addEventListener('click', () => { haptic(); deckNext(); });
  // 카드(문장·출처·여백)를 눌러도 다음 문장. 단추 줄과 글자를 끌어 고른 경우는 빼서 이전·하트·복사와 겹치지 않게
  $('.qt-deck', root).addEventListener('click', (ev) => {
    if (ev.target.closest('.qt-deck-acts, button, a')) return;
    if (String(window.getSelection?.() ?? '')) return;
    haptic();
    deckNext();
  });
  $('#qdPrev', root).addEventListener('click', () => { if (deck.at > 0) { deck.at -= 1; deckShow(); } });
  $('#qdFav', root).addEventListener('click', () => { const id = deck.history[deck.at]; if (id) favToggle(id); });
  $('#qdCopy', root).addEventListener('click', () => { const id = deck.history[deck.at]; if (id) copy(id); });
  on(EV.quoteFav, () => {
    syncFavs();
    if (state.src !== 'fav') return;
    apply();
    if (!favIds().has(deck.history[deck.at])) {
      deck.history = []; deck.at = -1;
      if (!card.hidden) deckNext();
    }
  }); // 하루 탭에서 저장해도 맞춰 둠

  syncFavs();
  apply();
  deckNext();
  return () => {}; // 앱 상태가 바뀌어도 다시 그릴 것 없음
}

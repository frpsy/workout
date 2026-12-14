// 명언: 하루 탭 위쪽의 ‘오늘의 문장’ 카드와, 100개 전부를 출처별로 보는 명언 탭.
// 오늘의 문장은 앱을 열 때마다 하나를 무작위로 고르고(바로 전에 본 문장은 피함), ‘다른 문장’으로 바로 바꿀 수 있습니다.

import { EV, emit } from '../events.js';
import { citeOf, pickQuote, QUOTES, SOURCES } from '../quotes.js';
import { $, esc, haptic } from './dom.js';

/** 하루 탭의 오늘의 문장 카드. el: 카드를 채울 빈 요소 */
export function mountDailyQuote(el, { random = Math.random } = {}) {
  if (!el) return null;
  el.innerHTML = `
    <p class="qt-k">오늘의 문장</p>
    <blockquote class="qt-text" id="qtText"></blockquote>
    <p class="qt-cite" id="qtCite"></p>
    <div class="qt-acts">
      <button type="button" class="link" id="qtNext">다른 문장</button>
      <button type="button" class="link" id="qtAll">명언 모두 보기</button>
    </div>
  `;
  let current = null;
  const show = (quote) => {
    current = quote;
    $('#qtText', el).textContent = quote.text;
    $('#qtCite', el).textContent = citeOf(quote);
    el.dataset.quote = String(quote.id);
  };
  show(pickQuote({ random }));
  $('#qtNext', el).addEventListener('click', () => {
    haptic();
    show(pickQuote({ random, avoid: current.id }));
  });
  $('#qtAll', el).addEventListener('click', () => emit(EV.gotoTab, 'quotes'));
  return { get current() { return current; } };
}

/** 명언 탭: 위에는 출처 고르기, 아래에는 출처마다 묶은 목록. 앱 상태와 상관없어 한 번만 그림 */
export function mountQuotes(root) {
  const count = (src) => QUOTES.filter((v) => v.src === src).length;
  const filters = [{ id: 'all', label: '전체', n: QUOTES.length }, ...SOURCES.map((s) => ({ id: s.id, label: s.name, n: count(s.id) }))];
  root.innerHTML = `
    <p class="qt-intro">여섯 스승의 문장 ${QUOTES.length}개를 모았어요. 모두 원전에서 장과 편을 확인한 문장이에요.</p>
    <div class="qt-filter" role="group" aria-label="출처 고르기">
      ${filters.map((f) => `<button type="button" class="chip" data-src="${f.id}" aria-pressed="${f.id === 'all'}">${esc(f.label)} <span class="qt-n">${f.n}</span></button>`).join('')}
    </div>
    ${SOURCES.map((s) => `
      <section class="qt-src" data-src="${s.id}" aria-labelledby="qs-${s.id}">
        <h2 class="qt-src-h" id="qs-${s.id}">${esc(s.name)} <span class="qt-book">${esc(s.book)}</span></h2>
        <p class="qt-about">${esc(s.about)}</p>
        <ol class="qt-list">
          ${QUOTES.filter((v) => v.src === s.id).map((v) => `<li class="qt-item"><p>${esc(v.text)}</p><small>${esc(v.ref)}</small></li>`).join('')}
        </ol>
      </section>`).join('')}
  `;
  const filter = $('.qt-filter', root);
  filter.addEventListener('click', (ev) => {
    const b = ev.target.closest('button[data-src]');
    if (!b) return;
    const pick = b.dataset.src;
    filter.querySelectorAll('button[data-src]').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
    root.querySelectorAll('.qt-src').forEach((sec) => { sec.hidden = pick !== 'all' && sec.dataset.src !== pick; });
  });
  return () => {}; // 상태가 바뀌어도 다시 그릴 것 없음
}

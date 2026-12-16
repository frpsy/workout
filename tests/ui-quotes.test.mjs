// 명언: 166개 명언 데이터, 하루 탭의 오늘의 문장(한 줄을 누르면 다른 문장, 화살표로 겹쳐 펼침), 찾기·저장·넘겨 보기가 있는 명언 탭
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { tick } from './helpers/ui-env.mjs';
import { citeOf, favIds, matchQuote, pickQuote, QUOTES, shareText, SOURCES, toggleFav } from '../js/quotes.js';
import { mountDailyQuote, mountQuotes } from '../js/ui/quotes.js';

test('명언 166개: 다섯 출처에 고르게(불교·세네카·켐피스 34, 마르쿠스 33, 에크하르트 31), 노자·장자는 뺌', () => {
  assert.equal(QUOTES.length, 166);
  const count = Object.fromEntries(SOURCES.map((s) => [s.id, QUOTES.filter((v) => v.src === s.id).length]));
  assert.deepEqual(count, { buddha: 34, seneca: 34, marcus: 33, eckhart: 31, kempis: 34 });
  assert.deepEqual(QUOTES.map((v) => v.id), Array.from({ length: 166 }, (_, i) => i + 69), '번호는 빠진 노자·장자(1~68) 다음 69부터 차례로, 저장한 하트가 그대로 맞게');
  assert.ok(!QUOTES.some((v) => v.src === 'laozi' || v.src === 'zhuangzi'));
  for (const s of SOURCES) assert.ok(s.who && s.about, `${s.id}: 인물 소개`);
});

test('명언마다 원전 위치가 있고, 같은 문장이 두 번 나오지 않음', () => {
  for (const v of QUOTES) {
    assert.ok(v.ref.trim(), `${v.id}: 출처 위치`);
    assert.ok(v.text.trim().length >= 8, `${v.id}: 문장`);
    assert.doesNotMatch(v.text, /확인 필요|TODO/);
  }
  assert.equal(new Set(QUOTES.map((v) => v.text)).size, QUOTES.length);
  assert.equal(citeOf(QUOTES.find((v) => v.src === 'kempis')), '토마스 아 켐피스 『그리스도를 본받아』 1권 1장');
  assert.equal(citeOf(QUOTES.find((v) => v.src === 'marcus')).startsWith('마르쿠스 아우렐리우스 『명상록』 '), true);
});

test('무작위로 고르되 바로 전에 본 명언은 피함', () => {
  const first = pickQuote({ random: () => 0 });
  assert.equal(first.id, 69);
  const again = pickQuote({ random: () => 0 });
  assert.equal(again.id, 70, '방금 본 69번은 건너뜀');
  assert.equal(pickQuote({ random: () => 0.9999 }).id, 234);
});

test('저장·찾기·복사 글: 저장은 이 브라우저에, 찾기는 띄어쓰기 무시', () => {
  assert.equal(favIds().size, 0);
  assert.equal(toggleFav(71), true);
  assert.equal(toggleFav(73), true);
  assert.deepEqual([...favIds()], [71, 73]);
  assert.equal(toggleFav(71), false);
  assert.deepEqual([...favIds()], [73]);
  localStorage.setItem('workout-check:quote-favs', JSON.stringify([3, 73]));
  assert.deepEqual([...favIds()], [73], '빠진 노자·장자 번호는 세지 않음');
  localStorage.setItem('workout-check:quote-favs', JSON.stringify([73]));
  const k = QUOTES.find((v) => v.src === 'kempis' && v.ref === '1권 21장');
  assert.ok(matchQuote(k, '습관은 습관으로'));
  assert.ok(matchQuote(k, '습관은습관으로'), '띄어쓰기 무시');
  assert.ok(matchQuote(k, '본받아'), '책 이름');
  assert.ok(matchQuote(k, '21장'), '원전 위치');
  assert.ok(!matchQuote(k, '세네카'));
  assert.equal(shareText(k), `${k.text}\n— 토마스 아 켐피스 『그리스도를 본받아』 1권 21장`);
});

test('하루 탭 오늘의 문장: 한 줄을 누르면 다른 문장, 오른쪽 화살표로 겹쳐 펼치고 바깥·Esc·다시 누르면 접힘', async () => {
  const el = document.createElement('section');
  document.body.append(el);
  const seq = [0.5, 0.1, 0.9, 0.3, 0.7];
  const card = mountDailyQuote(el, { random: () => seq.shift() ?? 0 });
  const first = card.current;
  const peek = el.querySelector('#qtPeek');
  const opener = el.querySelector('#qtOpen');
  const pop = el.querySelector('#qtPop');
  assert.equal(el.querySelector('#qtLine').textContent, first.text, '접힌 줄에도 같은 문장(넘치면 CSS가 말줄임)');
  assert.equal(pop.hidden, true);
  assert.equal(opener.getAttribute('aria-expanded'), 'false');
  assert.equal(opener.getAttribute('aria-controls'), 'qtPop');
  assert.equal(opener.previousElementSibling, peek, '펼침 화살표는 오른쪽 끝');

  peek.click();
  assert.notEqual(card.current.id, first.id, '문장을 누르면 다른 문장');
  assert.equal(pop.hidden, true, '눌러도 겹쳐 펼치지 않음');
  el.querySelector('#qtNext')?.click();
  const second = card.current;

  opener.click();
  assert.equal(pop.hidden, false);
  assert.equal(opener.getAttribute('aria-expanded'), 'true');
  assert.ok(el.classList.contains('open'));
  assert.equal(document.activeElement, pop, '펼치면 펼친 카드로 초점');
  assert.equal(el.querySelector('#qtText').textContent, second.text);
  assert.equal(el.querySelector('#qtCite').textContent, citeOf(second));
  const acts = [...el.querySelectorAll('.qt-acts button')].map((b) => b.id);
  assert.equal(acts.at(-1), 'qtNext', '다른 문장은 오른쪽 끝');

  el.querySelector('#qtNext').click();
  assert.notEqual(card.current.id, second.id);
  assert.equal(pop.hidden, false, '다른 문장을 봐도 펼친 채');
  assert.equal(el.querySelector('#qtLine').textContent, card.current.text);

  const third = card.current;
  el.querySelector('#qtText').click();
  assert.notEqual(card.current.id, third.id, '펼친 문장을 눌러도 다른 문장');
  assert.equal(pop.hidden, false);

  const fav = el.querySelector('#qtFav');
  let told = null;
  document.addEventListener('workout:quote-fav', (ev) => { told = ev.detail; }, { once: true });
  fav.click();
  assert.equal(fav.getAttribute('aria-pressed'), 'true');
  assert.equal(fav.textContent.trim(), '저장됨');
  assert.ok(favIds().has(card.current.id));
  assert.deepEqual(told, { id: card.current.id, on: true });

  el.querySelector('#qtFold').click();
  assert.equal(pop.hidden, true, '머리를 누르면 접힘');
  assert.equal(document.activeElement, opener, '접으면 초점이 화살표로');

  opener.click();
  el.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  assert.equal(pop.hidden, true, 'Esc로 접힘');

  opener.click();
  const outside = document.createElement('div');
  document.body.append(outside);
  outside.dispatchEvent(new window.Event('pointerdown', { bubbles: true }));
  assert.equal(pop.hidden, true, '바깥을 누르면 접힘');

  opener.click();
  opener.click();
  assert.equal(pop.hidden, true, '화살표를 다시 눌러도 접힘');

  opener.click();
  let asked = null;
  document.addEventListener('workout:goto-tab', (ev) => { asked = ev.detail; }, { once: true });
  el.querySelector('#qtAll').click();
  await tick();
  assert.equal(asked, 'quotes');
  assert.equal(pop.hidden, true, '명언 탭으로 가면서 접힘');
  el.remove();
  outside.remove();
});

test('명언 탭: 출처마다 묶어 166개, 출처·저장 고르기와 찾기', () => {
  const root = document.createElement('div');
  document.body.append(root);
  mountQuotes(root, { random: () => 0 });
  const visible = () => [...root.querySelectorAll('.qt-item')].filter((li) => !li.hidden);
  assert.equal(root.querySelectorAll('.qt-item').length, 166);
  assert.equal(visible().length, 166);
  assert.equal(root.querySelectorAll('.qt-src').length, 5);
  assert.equal(root.querySelector('#qtCount').textContent, '모두 166개');
  const chip = (id) => root.querySelector(`.qt-filter button[data-src="${id}"]`);
  assert.equal(chip('all').getAttribute('aria-pressed'), 'true');
  assert.equal(root.querySelectorAll('.qt-filter button').length, 7);
  assert.equal(root.querySelector('.qt-tools-bar').nextElementSibling, root.querySelector('.qt-deck'));
  assert.equal(chip('eckhart').getAttribute('aria-label'), '마이스터 에크하르트 31개');
  assert.match(chip('eckhart').textContent, /에크하르트\s*31/);
  assert.match(chip('fav').textContent, /저장\s*0/);
  assert.ok(root.querySelector('.qt-who'), '출처마다 인물 소개 한 줄');

  chip('seneca').click();
  const shown = [...root.querySelectorAll('.qt-src')].filter((s) => !s.hidden);
  assert.deepEqual(shown.map((s) => s.dataset.src), ['seneca']);
  assert.equal(visible().length, 34);
  assert.equal(chip('seneca').getAttribute('aria-pressed'), 'true');
  assert.equal(QUOTES.find((v) => v.id === Number(root.dataset.deck)).src, 'seneca', '넘겨 보기도 고른 출처에서');

  chip('all').click();
  const search = root.querySelector('#qtQ');
  search.value = '물';
  search.dispatchEvent(new window.Event('input'));
  assert.ok(visible().length > 0 && visible().length < 166);
  for (const li of visible()) assert.match(li.textContent, /물/);
  search.value = '없는낱말없는낱말';
  search.dispatchEvent(new window.Event('input'));
  assert.equal(visible().length, 0);
  assert.equal(root.querySelector('#qtEmpty').hidden, false);
  search.value = '';
  search.dispatchEvent(new window.Event('input'));

  const li = root.querySelector('.qt-item[data-id="75"]');
  li.querySelector('[data-act="fav"]').click();
  assert.equal(li.querySelector('[data-act="fav"]').getAttribute('aria-pressed'), 'true');
  assert.match(chip('fav').textContent, /저장\s*1/);
  chip('fav').click();
  assert.deepEqual(visible().map((x) => x.dataset.id), ['75']);
  assert.equal(root.dataset.deck, '75');
  li.querySelector('[data-act="fav"]').click();
  assert.equal(visible().length, 0);
  assert.match(root.querySelector('#qtEmpty').textContent, /하트/);
  root.remove();
});

test('명언 탭 넘겨 보기: 카드를 누르면 다음 문장, 단추 줄은 넘기지 않음', () => {
  const root = document.createElement('div');
  document.body.append(root);
  const seq = [0, 0.5, 0.9, 0.2];
  mountQuotes(root, { random: () => seq.shift() ?? 0.3 });
  const a = root.dataset.deck;
  root.querySelector('#qdText').click();
  const b = root.dataset.deck;
  assert.notEqual(a, b, '문장을 누르면 다른 문장');
  root.querySelector('#qdCite').click();
  const c = root.dataset.deck;
  assert.notEqual(b, c, '출처를 눌러도 다른 문장');
  root.querySelector('#qdFav').click();
  root.querySelector('#qdCopy').click();
  root.querySelector('.qt-deck-acts').click();
  assert.equal(root.dataset.deck, c, '하트·복사·단추 줄은 넘기지 않음');
  root.querySelector('#qdPrev').click();
  assert.equal(root.dataset.deck, b, '이전은 한 장만 뒤로');
  root.remove();
});

test('명언 탭 넘겨 보기: 다음은 새 문장, 이전은 지나온 문장, 하루 탭에서 저장하면 맞춰짐', () => {
  const root = document.createElement('div');
  document.body.append(root);
  const seq = [0, 0.5, 0.9];
  mountQuotes(root, { random: () => seq.shift() ?? 0.3 });
  const prev = root.querySelector('#qdPrev');
  const a = root.dataset.deck;
  assert.equal(prev.disabled, true);
  root.querySelector('#qdNext').click();
  const b = root.dataset.deck;
  assert.notEqual(a, b);
  assert.equal(prev.disabled, false);
  prev.click();
  assert.equal(root.dataset.deck, a);
  root.querySelector('#qdNext').click();
  assert.equal(root.dataset.deck, b, '되돌아간 뒤 다음은 지나온 문장으로');
  toggleFav(Number(b));
  document.dispatchEvent(new window.CustomEvent('workout:quote-fav', { detail: { id: Number(b), on: true } }));
  assert.equal(root.querySelector('#qdFav').getAttribute('aria-pressed'), 'true');
  assert.equal(root.querySelector(`.qt-item[data-id="${b}"] [data-act="fav"]`).getAttribute('aria-pressed'), 'true');
  root.remove();
});

test('화면 구성: 명언 탭은 하루와 설정 사이, 하루 탭에는 명언 카드 없음', () => {
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  assert.match(html, /<div class="page" data-tab="quotes">\s*<div class="wrap">\s*<h1 class="page-title" id="quotesTitle">명언<\/h1>/);
  const tabs = [...html.matchAll(/<button type="button" data-tab="(\w+)"/g)].map((m) => m[1]);
  assert.deepEqual(tabs, ['today', 'record', 'routine', 'quotes', 'settings']);
  const routine = readFileSync(new URL('../js/ui/routine.js', import.meta.url), 'utf8');
  assert.doesNotMatch(routine, /id="rtQuote"/);
  const main = readFileSync(new URL('../js/main.js', import.meta.url), 'utf8');
  assert.doesNotMatch(main, /mountDailyQuote/);
  assert.match(main, /mountQuotes\(document\.getElementById\('quotes'\)\)/);
});

test('명언 찾기: 한글 조합 중 Enter는 유지하고 검색 확정 후 키보드를 닫고 결과를 보존', () => {
  const root = document.createElement('div');
  document.body.append(root);
  mountQuotes(root);
  const input = root.querySelector('#qtQ');
  const card = root.querySelector('.qt-deck');
  const enter = () => input.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Enter', cancelable: true }));
  input.focus();
  input.dispatchEvent(new window.Event('compositionstart'));
  input.value = '마음';
  input.dispatchEvent(new window.Event('input'));
  assert.equal(enter(), true);
  assert.equal(document.activeElement, input);
  input.dispatchEvent(new window.Event('compositionend'));
  assert.equal(card.hidden, true);
  assert.equal(enter(), false);
  assert.notEqual(document.activeElement, input);
  assert.equal(input.value, '마음');
  const shown = [...root.querySelectorAll('.qt-item:not([hidden])')];
  assert.ok(shown.length > 0 && shown.length < QUOTES.length);
  input.focus();
  root.querySelector('#qtDone').click();
  assert.notEqual(document.activeElement, input);
  input.focus();
  root.querySelector('button[data-src="seneca"]').click();
  assert.notEqual(document.activeElement, input);
  assert.equal(input.value, '마음');
  input.value = '';
  input.dispatchEvent(new window.Event('input'));
  assert.equal(card.hidden, false);
  assert.equal(QUOTES.find((v) => v.id === Number(root.dataset.deck)).src, 'seneca');
  root.remove();
});

// 명언: 100개 명언 데이터, 하루 탭의 오늘의 문장, 출처별로 보는 명언 탭
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { tick } from './helpers/ui-env.mjs';
import { citeOf, pickQuote, QUOTES, SOURCES } from '../js/quotes.js';
import { mountDailyQuote, mountQuotes } from '../js/ui/quotes.js';

test('명언 100개: 여섯 출처에 고르게(노자·장자·불교·세네카 17, 마르쿠스·에크하르트 16)', () => {
  assert.equal(QUOTES.length, 100);
  const count = Object.fromEntries(SOURCES.map((s) => [s.id, QUOTES.filter((v) => v.src === s.id).length]));
  assert.deepEqual(count, { laozi: 17, zhuangzi: 17, buddha: 17, seneca: 17, marcus: 16, eckhart: 16 });
  assert.deepEqual(QUOTES.map((v) => v.id), Array.from({ length: 100 }, (_, i) => i + 1), '번호는 1부터 차례로');
});

test('명언마다 원전 위치가 있고, 같은 문장이 두 번 나오지 않음', () => {
  for (const v of QUOTES) {
    assert.ok(v.ref.trim(), `${v.id}: 출처 위치`);
    assert.ok(v.text.trim().length >= 8, `${v.id}: 문장`);
    assert.doesNotMatch(v.text, /확인 필요|TODO/);
  }
  assert.equal(new Set(QUOTES.map((v) => v.text)).size, QUOTES.length);
  assert.equal(citeOf(QUOTES[2]), '노자 『도덕경』 33장');
  assert.equal(citeOf(QUOTES.find((v) => v.src === 'zhuangzi')), '장자 『장자』 「소요유」');
});

test('무작위로 고르되 바로 전에 본 명언은 피함', () => {
  const first = pickQuote({ random: () => 0 });
  assert.equal(first.id, 1);
  const again = pickQuote({ random: () => 0 });
  assert.equal(again.id, 2, '방금 본 1번은 건너뜀');
  assert.equal(pickQuote({ random: () => 0.9999 }).id, 100);
});

test('하루 탭 오늘의 문장: 한 문장과 출처를 보여 주고, 다른 문장·명언 모두 보기', async () => {
  const el = document.createElement('section');
  document.body.append(el);
  const seq = [0.5, 0.1];
  const card = mountDailyQuote(el, { random: () => seq.shift() ?? 0 });
  const first = card.current;
  assert.equal(el.querySelector('#qtText').textContent, first.text);
  assert.equal(el.querySelector('#qtCite').textContent, citeOf(first));
  el.querySelector('#qtNext').click();
  assert.notEqual(card.current.id, first.id);
  let asked = null;
  document.addEventListener('workout:goto-tab', (ev) => { asked = ev.detail; }, { once: true });
  el.querySelector('#qtAll').click();
  await tick();
  assert.equal(asked, 'quotes');
  el.remove();
});

test('명언 탭: 출처마다 묶어 100개 전부, 출처를 고르면 그 출처만', () => {
  const root = document.createElement('div');
  mountQuotes(root);
  assert.equal(root.querySelectorAll('.qt-item').length, 100);
  assert.equal(root.querySelectorAll('.qt-src').length, 6);
  const chip = (id) => root.querySelector(`.qt-filter button[data-src="${id}"]`);
  assert.equal(chip('all').getAttribute('aria-pressed'), 'true');
  assert.match(chip('eckhart').textContent, /마이스터 에크하르트\s*16/);
  chip('seneca').click();
  const shown = [...root.querySelectorAll('.qt-src')].filter((s) => !s.hidden);
  assert.deepEqual(shown.map((s) => s.dataset.src), ['seneca']);
  assert.equal(chip('seneca').getAttribute('aria-pressed'), 'true');
  chip('all').click();
  assert.equal([...root.querySelectorAll('.qt-src')].filter((s) => !s.hidden).length, 6);
});

test('화면 구성: 명언 탭은 기록과 설정 사이, 하루 탭 머리 아래에 오늘의 문장 자리', () => {
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  assert.match(html, /<div class="page" data-tab="quotes">\s*<div class="wrap">\s*<h1 class="page-title" id="quotesTitle">명언<\/h1>/);
  const tabs = [...html.matchAll(/<button type="button" data-tab="(\w+)"/g)].map((m) => m[1]);
  assert.deepEqual(tabs, ['routine', 'today', 'record', 'quotes', 'settings']);
  const routine = readFileSync(new URL('../js/ui/routine.js', import.meta.url), 'utf8');
  assert.match(routine, /<\/header>\s*<section class="qt-card" id="rtQuote"/);
});

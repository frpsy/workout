// 모바일에서 깨지기 쉬운 스타일 약속을 지키는지 확인 (줄바꿈·순서 모양이 아니라 규칙의 값을 봄)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { css, rules, value } from './helpers/css.mjs';

const MH = '@media (max-height: 700px)';

test('입력 칸 글자는 16px 이상(iOS가 포커스할 때 화면을 확대하지 않음)', () => {
  for (const sel of ['input[type="date"]', 'input[type="number"]', 'input:not([type])', 'select']) assert.equal(value(sel, 'font-size'), '16px', sel);
});

test('더블탭 확대 지연을 없애고(touch-action) 작은 버튼의 눌리는 영역을 넓힘', () => {
  assert.equal(value('html', 'touch-action'), 'manipulation');
  assert.equal(value('.undo::after', 'inset'), '-9px', '되돌리기: 보이는 26px + 9px씩 = 44px');
  assert.equal(value('.check', 'width'), '88px', '세트 버튼 폭을 통일');
  assert.equal(value('.check::after', 'inset'), '-6px');
  assert.equal(value('.video::after', 'inset'), '-8px', '유튜브 아이콘: 보이는 28px + 8px씩 = 44px');
  for (const sel of ['.wbtn', '.wsec', '.timer .tgo']) assert.equal(value(sel, 'height'), '36px', sel + ': 보이는 크기는 작게');
  for (const sel of ['.stepper button', '.timer .tstep']) {
    assert.equal(value(sel, 'height'), '32px', sel + ': 가끔 쓰는 조절 버튼은 더 작게');
    assert.equal(value(sel + '::after', 'inset'), '-6px 0', sel + ': 누르는 영역은 44px');
  }
  assert.equal(value('.rows .check', 'touch-action'), 'pan-y pinch-zoom', '조작부에서 손가락이 옆으로 미끄러져도 옆 탭으로 넘어가지 않음');
  assert.equal(value('.rows', 'touch-action'), undefined, '카드의 빈 곳에서는 옆으로 밀어 탭을 넘길 수 있음');
  assert.equal(value('.page', 'overscroll-behavior-y'), 'contain');
  assert.match(css, /\.wbtn::after, \.wsec::after \{[^}]*inset: -4px 0/);
  assert.match(css, /\.timer \.tstep::after, \.timer \.tgo::after[^{]*\{[^}]*inset: -5px 0/);
  assert.equal(value('.setpips button'), undefined, '세트 표시는 누르는 버튼이 아님');
  assert.equal(value('.levels button::after', 'inset'), '-7px 0', '보이는 크기는 작게, 누르는 영역은 44px');
  assert.equal(value('.levels button::after', 'inset'), '-7px 0');
});

test('화면 보기·난이도·효과음 버튼은 손가락으로 누르기 충분한 크기', () => {
  assert.equal(value('.levels button', 'min-width'), '44px');
  assert.equal(value('.levels button', 'height'), '30px', '겉 높이 34px(30 + 틀 위아래 2)');
  assert.equal(value('.snd', 'width'), '44px');
  assert.equal(value('.snd', 'height'), '34px');
  assert.equal(value('.levels', 'overflow'), undefined, '틀이 넘침을 자르면 누르는 영역이 32px로 줄어듦');
});

test('홈 화면 앱: 상태 표시줄 뒤를 배경색으로 덮고 html 배경도 지정', () => {
  // iOS 26 이후 홈 화면 앱의 위쪽 흐림: 불투명·고정된 진짜 요소가 상태 표시줄 아래 몇 px까지 눌림 판정에 잡혀야 WebKit이 흐림을 걷음
  assert.equal(value('.standalone .topcap', 'position'), 'fixed');
  assert.equal(value('.standalone .topcap', 'top'), '0');
  assert.equal(value('.standalone .topcap', 'height', { raw: true }), 'calc(env(safe-area-inset-top, 0px) + 8px)');
  assert.equal(value('.standalone .topcap', 'background', { raw: true }), 'var(--bg)', '앱 바탕과 같은 색(띠로 구분하는 디자인은 쓰지 않음)');
  assert.equal(value('.standalone .topcap', 'border-bottom', { raw: true }), undefined);
  assert.equal(value('.standalone .topcap', 'pointer-events'), undefined, 'pointer-events: none이면 판정에 잡히지 않음');
  assert.equal(value('.standalone .wrap', 'padding-top', { raw: true }), 'calc(env(safe-area-inset-top, 0px) + 14px)', '내용은 덮개 아래에서 시작');
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  assert.match(html, /<body>\s*<div class="topcap" aria-hidden="true"><\/div>/);
  assert.match(html, /apple-mobile-web-app-status-bar-style" content="default"/, 'black-translucent이면 이 방법이 통하지 않음');
  assert.equal(value('html', 'background', { raw: true }), 'var(--bg)');
});

test('오늘 머리말: 다른 탭처럼 구분선 없이 바탕색으로 덮고, 상태는 알약 모양', () => {
  assert.match(css, /\.rt-head, \.page-title, \.topbar \{ border-bottom: 0; padding-bottom: 0; \}/);
  assert.equal(value('.topbar', 'background', { raw: true }), 'var(--bg)', '목록이 아래로 지나가도 비치지 않음');
  assert.equal(value('.brand-state', 'border-radius'), '999px');
  assert.equal(value('.brand-state.done', 'background', { raw: true }), 'var(--accent-soft)');
});

test('시작 화면: 로고는 뷰포트 가운데가 아니라 --splash-cy(화면 높이의 절반, 위 가장자리 기준)에 고정되고, 값이 없으면 50%', () => {
  assert.equal(value('.splash-brand', 'position'), 'absolute');
  assert.equal(value('.splash-brand', 'top', { raw: true }), 'calc(var(--splash-cy, 50%) - 56px)', '로고 높이 113px의 반');
  assert.equal(value('.splash-load', 'top', { raw: true }), 'calc(var(--splash-cy, 50%) + 84px)');
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  assert.match(html, /navigator\.standalone \|\| matchMedia\('\(display-mode: standalone\)'\)\.matches/, '설치형 앱에서만');
  assert.match(html, /setProperty\('--splash-cy', Math\.round\(screen\.height \/ 2\) \+ 'px'\)/);
  assert.ok(html.indexOf('--splash-cy') < html.indexOf('<link rel="stylesheet"'), '첫 그림 전에 값이 들어가야 함');
});

test('앱 이름: 페이지 제목·홈 화면 이름·설치 이름·시작 화면이 Dayflow로 통일', async () => {
  const { readFileSync } = await import('node:fs');
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  const manifest = JSON.parse(readFileSync(new URL('../manifest.webmanifest', import.meta.url), 'utf8'));
  assert.match(html, /<title>Dayflow · 나의 하루 루틴<\/title>/);
  assert.match(html, /apple-mobile-web-app-title" content="Dayflow"/);
  assert.match(html, /class="splash-word" role="img" aria-label="Dayflow"><use href="#wordmark"\/>/, '시작 화면 이름은 글꼴 없이 그린 SVG');
  assert.match(html, /<symbol id="wordmark" viewBox="[^"]+"><path d="[^"]+" fill="currentColor"\/><path d="[^"]+" style="fill:var\(--wm-flow,var\(--accent\)\)"\/><\/symbol>/);
  assert.doesNotMatch(html, /오늘운동|Repday/);
  assert.equal(manifest.name, 'Dayflow · 나의 하루 루틴');
  assert.equal(manifest.short_name, 'Dayflow');
  assert.ok(manifest.short_name.length <= 12, '홈 화면 아이콘 아래에 잘리지 않을 길이');
});

test('기록·설정 탭: 화면 제목이 그 탭 화면 안에 있음', () => {
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  assert.match(html, /<div class="page" data-tab="record">\s*<div class="wrap">\s*<h1 class="page-title" id="recordTitle">기록<\/h1>/);
  assert.match(html, /<div class="page" data-tab="settings">\s*<div class="wrap">\s*<h1 class="page-title" id="settingsTitle">설정<\/h1>/);
});

test('설정: 쉬는 요일은 좁은 화면에서도 한 줄 7칸', () => {
  assert.equal(value('.restdays', 'grid-template-columns'), 'repeat(7, minmax(0, 1fr))');
});

test('옛 iOS에서도 보이도록 :has() 선택자를 쓰지 않음', () => {
  assert.doesNotMatch(css, /:has\(/);
});

test('키가 작은 폰(높이 700px 이하): 줄 간격을 줄이고, 마무리 칸은 탭 막대에 가려지지 않게 스크롤 여백을 둠', () => {
  assert.equal(value('.row', 'padding', { media: MH }), '6px 12px 8px');
  assert.equal(value('.rows', 'gap', { media: MH }), '4px');
  assert.equal(value('.timer', 'height', { media: MH }), '44px');
  assert.equal(value('.page[data-tab="today"]', 'grid-template-rows'), 'minmax(0, 1fr) auto');
  assert.equal(value('.today-scroll', 'overflow'), 'hidden auto');
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  assert.match(html, /id="journal"><\/div>\s*<\/div>\s*<\/div>\s*<div id="timer"/);
  assert.equal(value('.journal', 'scroll-margin-bottom', { raw: true }), 'var(--gap)', '스크롤 영역 끝 여백');
});

test('iOS Safari: 선택칸·날짜칸은 기본 모양 대신 같은 모양, details 삼각형 숨김, 입력칸 테두리는 3:1 이상 색', () => {
  assert.equal(value('select', 'appearance'), 'none');
  assert.equal(value('select', 'padding-right'), '32px');
  assert.match(value('select', 'background', { raw: true }), /^var\(--surface\) var\(--chev\)/);
  assert.equal(value('input[type="date"]', 'appearance'), 'none');
  assert.equal(value('details summary::-webkit-details-marker', 'display'), 'none');
  assert.match(css, /--ctrl-line: #727785;/, '배경과 3:1 이상(대비는 아래 색 대비 테스트가 검사)');
});

test('디자인 값: 글자 크기·그림자 색은 :root 변수로만 정함', () => {
  for (const r of rules) {
    if (r.selectors.every((sel) => sel.startsWith(':root'))) continue; // 변수를 정의하는 블록(밝은·어두운 테마)
    for (const [prop, v] of Object.entries(r.decls)) {
      if (prop === 'font-size') assert.match(v, /^(var\(--fs-[\w-]+\)|inherit)$/, `${r.selectors} font-size: ${v}`);
      assert.doesNotMatch(v, /rgba\(/, `${r.selectors} ${prop}: 그림자 색은 --shadow-* 변수로`);
    }
  }
});

test('화면 색은 라이트 하나: 어두운 테마 블록·data-theme 규칙이 없음(2026-12-13 사용자 요청)', () => {
  assert.doesNotMatch(css, /prefers-color-scheme/);
  assert.doesNotMatch(css, /data-theme/);
  assert.equal(rules.find((r) => !r.media && r.selectors.includes(':root')).decls['color-scheme'], 'light');
});

test('종목 선택과 세트 진행에 관계없이 버튼 크기 고정, 상세 정보는 필요할 때만 표시', () => {
  assert.equal(value('.row:not(.open):not(.timing) .ctrl', 'display'), 'none');
  assert.equal(value('.check', 'height'), '52px');
  for (const r of rules.filter((r) => r.selectors.some((v) => v.endsWith(' .check')))) {
    assert.equal(r.decls.width, undefined, '상태가 바뀌어도 버튼 폭은 동일');
    assert.equal(r.decls.height, undefined, '상태가 바뀌어도 버튼 높이는 동일');
  }
  assert.equal(value('.row-tools', 'display'), 'none');
  assert.equal(value('.row.open .row-tools', 'display'), 'grid');
  assert.equal(value('.row.timed:not(.open):not(.timing) .ctrl', 'display'), 'flex');
  assert.equal(value('.row.done', 'background', { raw: true }), 'var(--fill)');
  assert.equal(value('.row .hint', 'display'), undefined, '다음 주 안내(상세)는 없어짐');
  assert.equal(value('[data-view="normal"] .more', 'display'), undefined, '기본/상세 보기는 없어짐');
});

test('휴식 타이머: 바탕 채움(.tfill)은 늘 버튼·숫자 뒤에(아이폰에서 채움이 내용을 덮지 않게)', () => {
  assert.equal(value('.timer', 'isolation'), 'isolate');
  assert.equal(value('.timer > *', 'z-index'), '1');
  assert.equal(value('.timer > .tfill', 'z-index'), '0');
  assert.equal(value('.timer > .tfill', 'pointer-events'), 'none');
  assert.equal(value('.timer > .tfill', 'height'), '2px', '진행 막대는 줄 전체를 덮지 않고 얇게');
  assert.equal(value('.timer > .tfill', 'bottom'), '1px');
  assert.equal(value('.timer > .tfill', 'inset'), undefined);
});

test('휴식 타이머: 쉬는 중·끝남도 크기를 바꾸지 않고 색으로만 강조', () => {
  for (const sel of ['.timer.running', '.timer.done', '.timer.running .time', '.timer.running .tstep']) {
    for (const prop of ['height', 'width', 'font-size']) assert.equal(value(sel, prop), undefined, sel + ' ' + prop + ': 크기는 쉬기 전과 같음');
  }
  assert.equal(value('.timer.running', 'background', { raw: true }), 'var(--hero)');
  assert.equal(value('.timer.running button.tlabel', 'display'), undefined, '쉬는 중에도 자리 이동 없음');
});

test('시작 화면: 걷힐 때는 전환(transition)이 아니라 투명도·크기만 바꾸는 애니메이션', () => {
  assert.match(value('.splash.leaving', 'animation'), /^splash-out 0\.26s/);
  assert.equal(value('.splash', 'transition'), undefined);
  assert.match(css, /@keyframes splash-out \{ to \{ opacity: 0; visibility: hidden; \} \}/);
});

test('정렬: 머리말·카드·팁의 바깥 모서리는 같은 좌우 여백 줄(--gutter)에 맞고, 타이머는 좌우 같은 폭으로 숫자가 가운데', () => {
  assert.equal(value('.head', 'padding', { raw: true }), '0 0 4px', '머리말에 좌우 여백을 따로 두지 않음(카드와 같은 줄)');
  assert.equal(value('.sgh', 'margin', { raw: true }), '10px 0 0', '설정 소제목도 카드 모서리에 맞음');
  assert.equal(value('.tip', 'display'), undefined, '운동 팁은 없어짐');
  assert.equal(value('.exitem', 'padding'), '16px', '같은 탭의 .slist와 안쪽 여백이 같음');
  assert.equal(value('.timer', 'padding', { raw: true }), '0 8px');
  assert.equal(value('.timer button.tlabel', 'width', { raw: true }), 'var(--tside)');
  assert.equal(value('.timer .tgo', 'min-width', { raw: true }), 'var(--tside)', '왼쪽 칸과 오른쪽 버튼의 폭이 같아야 숫자가 가운데');
  assert.equal(value('.timer > .sr', 'position'), 'absolute', '숨은 안내 문구가 줄 안의 칸을 차지하면 한쪽이 틀어짐');
});

test('색 대비: 글자·버튼 색은 바탕과 4.5:1 이상, 입력칸 테두리는 3:1 이상', () => {
  const lum = (hex) => {
    const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
    return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  };
  const ratio = (a, b) => {
    const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m);
    return (x + 0.05) / (y + 0.05);
  };
  const root = css.slice(css.indexOf(':root {'), css.indexOf('}', css.indexOf(':root {')));
  const t = (n) => new RegExp(`--${n}: (#[0-9A-Fa-f]{6})`).exec(root)?.[1];
  const text = [
    ['fg', 'bg'], ['fg', 'surface'], ['fg', 'fill'], ['fg', 'fill-press'],
    ['fg', 'sky'], ['focus-muted', 'sky'], ['focus-text', 'sky'], ['focus-text', 'surface'], ['on-accent', 'success'], ['run', 'success-soft'], ['on-accent', 'err'],
    ['accent', 'sky'], ['accent', 'rec-soft'], ['muted', 'rec-soft'],
    ['muted', 'surface'], ['muted', 'bg'], ['muted', 'fill'],
    ['accent', 'surface'], ['accent', 'bg'], ['accent', 'accent-soft'], ['accent', 'str-soft'], ['accent', 'seg-on'], ['accent', 'fill'], ['on-accent', 'accent-fill'],
    ['accent', 'str-tint'], ['fg', 'seg-on'], ['fg', 'accent-soft'],
    ['run', 'surface'], ['run', 'run-soft'], ['run', 'run-tint'], ['on-accent', 'run'], ['fg', 'run-soft'], ['muted', 'run-tint'],
    ['rec', 'surface'], ['rec', 'rec-soft'], ['rec', 'rec-tint'], ['fg', 'rec-soft'], ['muted', 'rec-tint'],
    ['wt', 'surface'], ['wt', 'bg'], ['wt', 'wt-soft'], ['wt', 'wt-tint'],
    ['muted', 'str-tint'], ['muted', 'nav'], ['fg', 'nav'],
    ['warn', 'surface'], ['warn', 'warn-soft'], ['err', 'surface'],
    ['hero-fg', 'hero'], ['hero-accent', 'hero'], ['hero-warn', 'hero'], ['hero-fg', 'hero-ctrl'],
    // 하루 탭: 항목 종류 색(--k)의 버튼 글자, 옅은 칸 위 진한 색, 카드 틴트 위 글자
    ['on-accent', 'warn'], ['on-accent', 'wt'], ['on-accent', 'rec'], ['on-accent', 'muted'], ['warn', 'hero-warn'],
    ['fg', 'warn-soft'], ['muted', 'warn-soft'], ['fg', 'wt-tint'], ['muted', 'wt-tint'],
  ];
  for (const [fg, bg] of text) {
    const r = ratio(t(fg), t(bg));
    assert.ok(r >= 4.5, `--${fg} / --${bg} = ${r.toFixed(2)}:1`);
  }
  for (const bg of ['surface', 'bg']) assert.ok(ratio(t('ctrl-line'), t(bg)) >= 3, `--ctrl-line / --${bg}`);
});

test('머티리얼 3 색 역할: 버튼 색은 primary 하나, 근력·운동(루틴)·회복·몸무게는 서로 다른 색', () => {
  const root = css.slice(css.indexOf(':root {'), css.indexOf('}', css.indexOf(':root {')));
  const t = (n) => new RegExp(`--${n}: (#[0-9A-Fa-f]{6})`).exec(root)?.[1];
  assert.equal(t('accent-fill'), t('accent'), '넓게 칠하는 버튼 색 = primary');
  assert.equal(t('str-soft'), t('accent-soft'), '근력 옅은 바탕 = primary-container');
  const kinds = ['accent', 'run', 'rec', 'wt'];
  assert.equal(new Set(kinds.map(t)).size, kinds.length, '운동 종류마다 색이 다름');
  const soft = ['accent-soft', 'run-soft', 'rec-soft', 'wt-soft'];
  assert.equal(new Set(soft.map(t)).size, soft.length);
  assert.match(root, /--celebrate: linear-gradient\(/);
});

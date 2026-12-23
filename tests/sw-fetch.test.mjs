// 서비스 워커의 요청 처리: 신호가 약해 서버가 응답하지 않아도 저장해 둔 판으로 열리는지
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const src = readFileSync(new URL('../sw.js', import.meta.url), 'utf8');
const never = () => new Promise(() => {});
const page = { method: 'GET', mode: 'navigate', url: 'https://app.test/workout/' };
const file = (name) => ({ method: 'GET', mode: 'cors', url: `https://app.test/workout/js/${name}` });

/** sw.js를 가짜 환경에서 실행. 기다리는 시간은 wait()로 바로 흘려보냄 */
function worker({ fetch, store = {} }) {
  const handlers = {};
  const timers = [];
  const puts = [];
  let now = 0;
  const key = (r) => (typeof r === 'string' ? r : r.url);
  const cache = { put: async (r, res) => void puts.push([key(r), res.body]), addAll: async () => {} };
  vm.runInNewContext(src, {
    self: { addEventListener: (type, fn) => { handlers[type] = fn; }, location: { origin: 'https://app.test' } },
    caches: { open: async () => cache, match: async (r) => store[key(r)] },
    fetch: (r) => fetch(r),
    setTimeout: (fn, ms) => timers.push({ fn, at: now + ms }),
    clearTimeout: (id) => { if (timers[id - 1]) timers[id - 1].fn = () => {}; },
    Date: { now: () => now }, URL, Promise, Request: class {}, Response: { error: () => ({ body: '오류' }) },
  });
  return {
    puts,
    open(request) {
      let out = null;
      handlers.fetch({ request, respondWith: (p) => { out = p; } });
      return out;
    },
    async wait(ms) {
      now += ms;
      for (const t of timers) if (t.at <= now) t.fn();
      await new Promise((r) => setImmediate(r));
    },
  };
}
const res = (body) => ({ ok: true, body, clone: () => ({ body }) });

test('서버가 응답하면 그대로 쓰고 저장해 둔다', async () => {
  const w = worker({ fetch: async (r) => res('새 ' + r.url.slice(-1)), store: { [page.url]: res('옛') } });
  assert.equal((await w.open(page)).body, '새 /');
  await w.wait(0);
  assert.deepEqual(w.puts, [[page.url, '새 /']]);
});

test('서버가 응답하지 않으면 페이지는 3초 뒤 저장해 둔 판으로 열고, 그 화면의 파일도 저장해 둔 것을 쓴다', async () => {
  let answer;
  const asked = [];
  const w = worker({
    fetch: (r) => (asked.push(r.url), r === page ? new Promise((ok) => { answer = ok; }) : never()),
    store: { [page.url]: res('옛 화면'), [file('main.js').url]: res('옛 main') },
  });
  const opening = w.open(page);
  await w.wait(3000);
  assert.equal((await opening).body, '옛 화면');
  assert.equal((await w.open(file('main.js'))).body, '옛 main');
  assert.deepEqual(asked, [page.url], '파일은 서버를 기다리지 않음');
  answer(res('늦게 온 새 화면'));
  await w.wait(0);
  assert.deepEqual(w.puts, [], '늦게 온 새 화면을 옛 파일과 섞어 저장하지 않음');
});

test('저장해 둔 판으로 연 지 30초가 지나거나 다시 열어 서버가 응답하면 서버 파일을 쓴다', async () => {
  let up = false;
  const w = worker({ fetch: async (r) => (up ? res('새') : never(r)), store: { [page.url]: res('옛'), [file('a.js').url]: res('옛') } });
  const opening = w.open(page);
  await w.wait(3000);
  await opening;
  up = true;
  await w.wait(30_000);
  assert.equal((await w.open(file('a.js'))).body, '새');
  up = false;
  const again = w.open(page);
  await w.wait(3000);
  await again;
  up = true;
  assert.equal((await w.open(page)).body, '새');
  assert.equal((await w.open(file('a.js'))).body, '새', '새 화면에는 새 파일');
});

test('연결이 끊겼으면 기다리지 않고 저장해 둔 것을 쓰고, 저장한 적 없는 파일은 오류로 알린다', async () => {
  const w = worker({ fetch: async () => { throw new TypeError('offline'); }, store: { './index.html': res('기본 화면'), [file('a.js').url]: res('옛') } });
  assert.equal((await w.open(page)).body, '기본 화면');
  assert.equal((await worker({ fetch: async () => { throw new TypeError('offline'); } }).open(file('b.js'))).body, '오류');
});

test('서버가 붐비거나 고장 나면(429·5xx) 오류 화면 대신 저장해 둔 것으로 열고, 없으면 받은 오류를 그대로 보인다', async () => {
  for (const status of [429, 503]) {
    const down = async () => ({ ok: false, status, body: '오류 ' + status, clone: () => ({}) });
    const w = worker({ fetch: down, store: { [page.url]: res('옛 화면'), [file('a.js').url]: res('옛 파일') } });
    assert.equal((await w.open(file('a.js'))).body, '옛 파일');
    assert.equal((await w.open(page)).body, '옛 화면');
    assert.deepEqual(w.puts, [], '오류는 저장하지 않음');
    assert.equal((await worker({ fetch: down }).open(page)).body, '오류 ' + status);
    assert.equal((await worker({ fetch: down }).open(file('a.js'))).body, '오류 ' + status);
  }
  const missing = async () => ({ ok: false, status: 404, body: '없음', clone: () => ({}) });
  assert.equal((await worker({ fetch: missing, store: { [file('a.js').url]: res('옛') } }).open(file('a.js'))).body, '없음', '지운 파일은 지운 대로');
});

test('다른 주소나 저장 요청은 건드리지 않는다', () => {
  const w = worker({ fetch: never });
  assert.equal(w.open({ method: 'GET', mode: 'cors', url: 'https://firestore.test/x' }), null);
  assert.equal(w.open({ ...page, method: 'POST' }), null);
});

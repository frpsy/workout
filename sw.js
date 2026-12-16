// 네트워크 우선, 실패하면 캐시. 새 버전은 다음 접속 때 바로 반영됩니다.
// ASSETS는 `npm run sw`가 실제 파일에서 만듭니다 (tests/sw.test.mjs가 목록을 검사).
// 배포할 때는 CI가 --hash로 CACHE 이름을 파일 내용에서 정해, 번호를 손으로 올릴 필요가 없습니다.
const CACHE = 'workout-check-dev';

const ASSETS = [
  './',
  './index.html',
  './style.css',
  './manifest.webmanifest',
  './icons/apple-touch-icon.png',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon.svg',
  './icons/LICENSE-MATERIAL-ICONS.txt',
  './fonts/barlow-condensed-600.woff2',
  './fonts/barlow-condensed-700.woff2',
  './fonts/noto-sans-kr-400.woff2',
  './fonts/noto-sans-kr-500.woff2',
  './fonts/noto-sans-kr-700.woff2',
  './js/body.js',
  './js/boot-progress.js',
  './js/config.js',
  './js/dates.js',
  './js/day.js',
  './js/events.js',
  './js/firebase-config.js',
  './js/ics.js',
  './js/library.js',
  './js/local-store.js',
  './js/main.js',
  './js/milestones.js',
  './js/model.js',
  './js/onboard.js',
  './js/program.js',
  './js/progression.js',
  './js/quotes.js',
  './js/routine-alert.js',
  './js/routine.js',
  './js/screen-awake.js',
  './js/session.js',
  './js/setlog.js',
  './js/sound.js',
  './js/stats.js',
  './js/storage/claude-db.js',
  './js/storage/firebase.js',
  './js/storage/index.js',
  './js/storage/local.js',
  './js/store.js',
  './js/timer.js',
  './js/ui/dom.js',
  './js/ui/exercise-row.js',
  './js/ui/history.js',
  './js/ui/icon.js',
  './js/ui/journal.js',
  './js/ui/keyboard.js',
  './js/ui/login-note.js',
  './js/ui/onboard.js',
  './js/ui/plan.js',
  './js/ui/quotes.js',
  './js/ui/routine-alert.js',
  './js/ui/routine.js',
  './js/ui/row-drag.js',
  './js/ui/settings.js',
  './js/ui/sound-ui.js',
  './js/ui/swap.js',
  './js/ui/tabs.js',
  './js/ui/timer.js',
  './js/ui/today.js',
  './js/ui/workbar.js',
  './js/vendor/firebase.js',
  './js/version.js',
];

self.addEventListener('install', (e) => {
  // HTTP 캐시에 남은 옛 파일 대신 서버의 현재 파일을 받아 둡니다.
  e.waitUntil(
    caches.open(CACHE)
      .then((c) => c.addAll(ASSETS.map((u) => new Request(u, { cache: 'reload' }))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('workout-check-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;
  e.respondWith(
    // GitHub Pages는 파일을 10분(max-age=600) 동안 브라우저 HTTP 캐시에 두므로, 그대로 받으면 새 스크립트와
    // 10분 전 스타일이 섞일 수 있습니다. 매번 서버에 바뀌었는지 물어(바뀌지 않았으면 304로 금방 끝남) 항상 같은 판을 씁니다.
    fetch(req, { cache: 'no-cache' })
      .then((res) => {
        if (res.ok) {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(req, copy));
        }
        return res;
      })
      .catch(async () => {
        const hit = await caches.match(req, { ignoreSearch: req.mode === 'navigate' });
        if (hit) return hit;
        // 스크립트·이미지 요청에 HTML을 돌려주면 모듈 로딩이 깨지므로 페이지 이동에만 대체합니다.
        if (req.mode === 'navigate') return caches.match('./index.html');
        return Response.error();
      })
  );
});

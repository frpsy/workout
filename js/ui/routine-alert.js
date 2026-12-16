// 루틴 시간 팝업: 앱이 열려 있는 동안 항목 시작 시각이 되면 화면 아래 시트로 알려 줍니다.
// 같은 항목은 하루에 한 번만 뜨고(이 브라우저에 기억), 지난 항목은 앱을 열 때 몰아서 뜨지 않습니다.
// 시스템 알림(Notification) 권한이 이미 허용돼 있으면 함께 보내고, 권한 요청은 팝업의 버튼을 누를 때만 합니다.
// 앱을 닫은 상태의 푸시는 서버가 없어 보낼 수 없습니다.

import { fmt } from '../dates.js';
import { readJson, writeJson } from '../local-store.js';
import { alertKey, dueAlerts, normalizeShown } from '../routine-alert.js';
import { routineFor } from '../routine.js';
import { esc } from './dom.js';

const STORE_KEY = 'workout-check:routine-alerts';
const CHECK_MS = 15_000;
const AUTO_CLOSE_MS = 5 * 60_000;

export function mountRoutineAlert(store, { now = () => new Date(), notify = globalThis.Notification } = {}) {
  let shown = [];
  let shownDate = '';
  let closeTimer = 0;
  let back = null;

  const loadShown = (date) => {
    if (shownDate !== date) {
      shownDate = date;
      shown = normalizeShown(readJson(STORE_KEY, null), date);
    }
    return shown;
  };

  function close() {
    clearTimeout(closeTimer);
    back?.remove();
    back = null;
  }

  function show(items) {
    close();
    const canAsk = notify && notify.permission === 'default';
    back = document.createElement('div');
    back.className = 'sheet-back rt-alert-back';
    back.innerHTML = `
      <div class="sheet rt-alert" role="alertdialog" aria-modal="false" aria-labelledby="rtAlertTitle">
        <h2 id="rtAlertTitle">루틴 시간이에요</h2>
        <ul class="rt-alert-list">
          ${items.map((v) => `<li><b>${esc(v.t)}</b><span>지금은 ${esc(v.title)} 시간이에요${v.note ? ` · ${esc(v.note)}` : ''}</span></li>`).join('')}
        </ul>
        <div class="btnrow">
          ${canAsk ? '<button type="button" class="btn ghost" data-rt-alert-ask>시스템 알림도 켜기</button>' : ''}
          <button type="button" class="btn" data-rt-alert-close>확인</button>
        </div>
      </div>`;
    back.addEventListener('click', (e) => {
      if (e.target === back || e.target.closest('[data-rt-alert-close]')) close();
    });
    back.querySelector('[data-rt-alert-ask]')?.addEventListener('click', async (e) => {
      e.currentTarget.disabled = true;
      try {
        await notify.requestPermission();
      } catch {
        /* 권한을 못 받으면 팝업만으로 알립니다 */
      }
      close();
    });
    document.body.append(back);
    back.querySelector('[data-rt-alert-close]')?.focus({ preventScroll: true });
    closeTimer = setTimeout(close, AUTO_CLOSE_MS);
  }

  function check() {
    if (!store.state.ready) return;
    const d = now();
    const date = fmt(d);
    const minutes = d.getHours() * 60 + d.getMinutes();
    const due = dueAlerts(routineFor(store.state.config, date), date, minutes, loadShown(date));
    if (!due.length) return;
    shown = [...shown, ...due.map((v) => alertKey(date, v))];
    writeJson(STORE_KEY, { date, keys: shown });
    show(due);
    if (notify && notify.permission === 'granted') {
      for (const v of due) {
        try {
          new notify(`지금은 ${v.title} 시간이에요`, { body: v.note || `${v.t} 루틴`, tag: alertKey(date, v) });
        } catch {
          /* 시스템 알림이 막혀도 팝업은 이미 떴습니다 */
        }
      }
    }
  }

  check();
  const timer = setInterval(check, CHECK_MS);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) check();
  });
  return { check, close, stop: () => clearInterval(timer) };
}

// 시간표 세 개를 한 초안에서 고치고 저장할 때만 반영합니다.
import {
  DEFAULT_ROUTINE, newRoutineId, normalizeRoutineItem, ROUTINE_ADDED, ROUTINE_EXTRA_MAX,
  ROUTINE_EXTRAS, ROUTINE_KINDS, ROUTINE_MAX, ROUTINE_NOTE_MAX, ROUTINE_SETS, ROUTINE_TITLE_MAX, setOn,
} from '../routine.js';
import { $, esc } from './dom.js';
import { icon } from './icon.js';

export function mountRoutineEditor(root, store, viewDate) {
  const editor = $('#rtEditor', root);
  const view = $('#rtView', root);
  const edit = $('#rtEdit', root);
  editor.innerHTML = `
    <div class="rt-edhead">
      <h2 class="sgh" id="rtEdH" tabindex="-1">루틴 편집</h2>
      <button type="button" class="link" id="rtAdd">＋ 항목 추가</button>
    </div>
    <div class="modes three" role="radiogroup" aria-label="편집할 시간표" id="rtSets">
      ${ROUTINE_SETS.map((s) => `<label class="seg"><input type="radio" name="rtSet" value="${s.id}"><span>${s.label}</span></label>`).join('')}
    </div>
    <p class="rt-help">선택한 요일마다 반복돼요. 저장하면 시간순으로 정렬돼요.</p>
    <ol class="rt-edlist" id="rtEdList"></ol>
    <button type="button" class="link" id="rtReset">기본 루틴으로 되돌리기</button>
    <div class="btnrow">
      <p class="errors" id="rtErr" role="alert" hidden></p>
      <button type="button" class="link" id="rtRestore" hidden>${icon('undo', 18)} 삭제 취소</button>
      <button type="button" class="btn ghost" id="rtCancel">취소</button>
      <button type="button" class="btn" id="rtSave">저장</button>
    </div>`;
  const list = $('#rtEdList', root);
  const error = $('#rtErr', root);
  const add = $('#rtAdd', root);
  const restore = $('#rtRestore', root);
  const reset = $('#rtReset', root);
  const resetLabel = reset.textContent;
  const cancel = $('#rtCancel', root);
  let draft, set, resetTimer, cancelTimer, opened;
  const created = new Set(); // 이번에 새로 만든 항목 id: ‘모두에 넣기’를 고를 수 있음
  const deleted = [];
  const page = root.closest('.page');
  const top = () => { if (page) page.scrollTop = 0; };
  const options = (sel) => Object.entries(ROUTINE_KINDS).map(([k, l]) => `<option value="${k}"${k === sel ? ' selected' : ''}>${l}</option>`).join('');
  const field = (v, f, label, max, hint = '') => `<label>${label}
    <input type="text" data-f="${f}" value="${esc(v[f] || '')}" maxlength="${max}" placeholder="${hint}"${f === 'title' ? ' required' : ''}></label>`;

  function disarmReset() {
    clearTimeout(resetTimer);
    reset.classList.remove('armed');
    reset.textContent = resetLabel;
  }

  function disarmCancel() {
    clearTimeout(cancelTimer);
    cancel.classList.remove('armed');
    cancel.textContent = '취소';
  }

  function paint(openIndex = -1) {
    disarmReset();
    disarmCancel();
    error.hidden = true;
    const items = draft[set];
    editor.querySelectorAll('input[name="rtSet"]').forEach((r) => (r.checked = r.value === set));
    add.disabled = items.length >= ROUTINE_MAX;
    const last = deleted.at(-1);
    restore.hidden = !last;
    restore.disabled = !!last && draft[last.set].length >= ROUTINE_MAX;
    list.innerHTML = items.map((v, i) => `
      <li class="rt-ed" data-i="${i}">
        <details${i === openIndex ? ' open' : ''}>
          <summary>
            <span class="rt-time">${esc(v.t)}</span>
            <b>${esc(v.title || '새 항목')}</b>
            <span class="rt-kind">${ROUTINE_KINDS[v.kind]}</span>${icon('down', 20)}
          </summary>
          <div class="rt-fields">
            <label>시간<input type="time" data-f="t" value="${esc(v.t)}" required></label>
            <label>종류<select data-f="kind">${options(v.kind)}</select></label>
            ${field(v, 'title', '할 일', ROUTINE_TITLE_MAX)}
            ${field(v, 'note', '메모', ROUTINE_NOTE_MAX, '선택')}
            <details class="rt-extras">
              <summary>신호 · 함께 · 2분 버전 ${icon('down', 18)}</summary>
              ${ROUTINE_EXTRAS.map(({ f, label, hint }) => field(v, f, label, ROUTINE_EXTRA_MAX, hint)).join('')}
            </details>
            ${created.has(v.id) ? `<label class="rt-every"><input type="checkbox" data-every${v.every ? ' checked' : ''}>평일·토·일 모두에 넣기</label>` : ''}
            <button type="button" class="link" data-copy="${i}"${add.disabled ? ' disabled' : ''}>항목 복제</button>
            <button type="button" class="link" data-del="${i}">삭제</button>
          </div>
        </details>
      </li>`).join('');
    if (!items.length) list.innerHTML = '<li class="empty">아직 일정이 없어요. 위에서 항목을 추가하세요.</li>';
  }

  edit.addEventListener('click', () => {
    const cfg = store.state.config.routine || DEFAULT_ROUTINE;
    draft = { ...structuredClone(cfg), added: [...ROUTINE_ADDED] };
    set = setOn(viewDate(), store.state.days[viewDate()]);
    opened = JSON.stringify(draft);
    view.hidden = true;
    editor.hidden = false;
    paint();
    top();
    $('#rtEdH', root).focus({ preventScroll: true });
  });

  function close() {
    disarmReset();
    disarmCancel();
    created.clear();
    draft = null;
    deleted.length = 0;
    list.replaceChildren();
    editor.hidden = true;
    view.hidden = false;
    top();
    edit.focus({ preventScroll: true });
  }

  // 고친 내용이 있으면 한 번 더 눌러야 버림
  cancel.addEventListener('click', () => {
    if (cancel.classList.contains('armed') || JSON.stringify(draft) === opened) return close();
    disarmReset();
    cancel.classList.add('armed');
    cancel.textContent = '변경 버리기';
    cancelTimer = setTimeout(disarmCancel, 3000);
  });
  $('#rtSets', root).addEventListener('change', (ev) => {
    if (ev.target.name !== 'rtSet') return;
    set = ev.target.value;
    paint();
  });

  // 작은 화면에서도 펼친 항목이 고정된 저장 줄에 가리지 않도록 필요한 만큼만 올립니다.
  list.addEventListener('toggle', ({ target }) => {
    if (!target.open || !page || page.inert || target.contains(document.activeElement) && document.activeElement.matches('input, select')) return;
    const rect = target.getBoundingClientRect();
    const bottom = $('.btnrow', editor).getBoundingClientRect().top;
    const top = page.getBoundingClientRect().top + 12;
    page.scrollTop += Math.max(0, Math.min(rect.top - top, rect.bottom - bottom));
  }, true);

  list.addEventListener('input', (ev) => {
    const row = ev.target.closest('.rt-ed');
    const f = ev.target.dataset.f;
    if (!row || !f) return;
    disarmReset();
    disarmCancel();
    const item = draft[set][Number(row.dataset.i)];
    item[f] = ev.target.value;
    ev.target.removeAttribute('aria-invalid');
    error.hidden = true;
    $('.rt-time', row).textContent = item.t || '--:--';
    $('summary b', row).textContent = item.title.trim() || '새 항목';
    $('.rt-kind', row).textContent = ROUTINE_KINDS[item.kind];
  });

  list.addEventListener('change', (ev) => {
    if (!ev.target.matches('[data-every]')) return;
    draft[set][Number(ev.target.closest('.rt-ed').dataset.i)].every = ev.target.checked;
    error.hidden = true;
  });

  function reveal(i, selector) {
    paint(i);
    const el = $(selector, list.children[i]);
    el.focus({ preventScroll: true });
    el.scrollIntoView({ block: 'center' });
    return el;
  }

  function insert(index, source) {
    const items = draft[set];
    if (items.length >= ROUTINE_MAX) return;
    const ids = new Set(ROUTINE_SETS.flatMap(({ id }) => draft[id]).map((v) => v.id));
    const id = newRoutineId(ids);
    created.add(id);
    items.splice(index, 0, { ...source, id, since: store.state.today });
    reveal(index, '[data-f="title"]').select();
  }

  add.addEventListener('click', () => {
    const items = draft[set];
    insert(items.length, { t: items.at(-1)?.t || '12:00', kind: 'focus', title: '' });
  });
  list.addEventListener('click', (ev) => {
    const copy = ev.target.closest('[data-copy]');
    if (copy) {
      const i = Number(copy.dataset.copy);
      return insert(i + 1, draft[set][i]);
    }
    const del = ev.target.closest('[data-del]');
    if (!del) return;
    const index = Number(del.dataset.del);
    deleted.push({ set, index, item: draft[set].splice(index, 1)[0] });
    paint();
    restore.focus({ preventScroll: true });
  });
  restore.addEventListener('click', () => {
    const last = deleted.pop();
    set = last.set;
    draft[set].splice(last.index, 0, last.item);
    reveal(last.index, 'summary');
  });

  $('#rtSave', root).addEventListener('click', () => {
    for (const { id, label } of ROUTINE_SETS) {
      const i = draft[id].findIndex((v) => !normalizeRoutineItem(v));
      if (i < 0) continue;
      set = id;
      const f = draft[id][i].t ? 'title' : 't';
      const input = reveal(i, `[data-f="${f}"]`);
      input.setAttribute('aria-invalid', 'true');
      error.textContent = `${label} ${i + 1}번째 항목에 시간과 할 일을 입력해 주세요.`;
      error.hidden = false;
      return;
    }
    // ‘모두에 넣기’: 같은 id로 나머지 시간표에도 넣어 연속을 하나로 셉니다. 가득 찬 시간표가 있으면 저장하지 않음
    const adds = ROUTINE_SETS.map(({ id, label }) => ({
      id, label, items: ROUTINE_SETS.flatMap((s) => (s.id === id ? [] : draft[s.id].filter((v) => v.every))),
    }));
    const full = adds.find(({ id, items }) => items.length && draft[id].length + items.length > ROUTINE_MAX);
    if (full) {
      error.textContent = `${full.label} 시간표가 가득 차서 모두에 넣을 수 없어요.`;
      error.hidden = false;
      return;
    }
    for (const { id, items } of adds) draft[id] = [...draft[id], ...items.map((v) => ({ ...v }))];
    store.actions.saveRoutine(draft).catch(() => {}); // 저장 실패는 하루 탭에 표시
    close();
  });

  reset.addEventListener('click', () => {
    if (!reset.classList.contains('armed')) {
      reset.classList.add('armed');
      reset.textContent = '한 번 더 누르면 되돌려요';
      resetTimer = setTimeout(disarmReset, 3000);
      return;
    }
    store.actions.saveRoutine(null).catch(() => {});
    close();
  });
}

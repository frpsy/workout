// iOS에서는 키보드가 떠도 고정된 앱의 레이아웃 높이가 그대로입니다.
// 보이는 영역에 페이지를 맞추고, 현재 탭의 세로 스크롤만 필요한 만큼 옮깁니다.
const fields = 'input:not([type]),input[type="text"],input[type="search"],input[type="number"],input[type="date"],input[type="time"],textarea';

export function mountKeyboard(pager, win = window) {
  const doc = pager.ownerDocument;
  const viewport = win.visualViewport;
  const html = doc.documentElement;
  let height = win.innerHeight;
  let width = win.innerWidth;
  let frame = 0;
  let leave = 0;
  const active = () => {
    const el = doc.activeElement;
    return pager.contains(el) && el.matches(fields) ? el : null;
  };

  function reset() {
    html.classList.remove('keyboard-open');
    pager.style.removeProperty('--visible-top');
    pager.style.removeProperty('--visible-height');
  }

  function fit() {
    frame = 0;
    const input = active();
    if (!input) return;
    const visible = viewport?.height || win.innerHeight;
    if (width !== win.innerWidth) {
      width = win.innerWidth;
      height = win.innerHeight;
    }
    const open = Math.max(height, win.innerHeight) - visible > 100 && (viewport?.scale || 1) <= 1.05;
    if (open) {
      html.classList.add('keyboard-open');
      pager.style.setProperty('--visible-top', (viewport?.offsetTop || 0) + 'px');
      pager.style.setProperty('--visible-height', visible + 'px');
    } else reset();

    const page = input.closest('.today-scroll, .page');
    if (!page) return;
    const bounds = page.getBoundingClientRect();
    const header = page.querySelector('.topbar');
    const footer = page.querySelector('#rtEditor:not([hidden]) > .btnrow, .savebar.dirty');
    const cap = doc.querySelector('.topcap')?.getBoundingClientRect().bottom || 0;
    const top = Math.max(bounds.top, cap, header?.getBoundingClientRect().bottom || 0) + 10;
    let bottom = bounds.bottom - 10;
    if (!open) bottom = Math.min(bottom, doc.querySelector('#tabbar')?.getBoundingClientRect().top ?? bottom);
    if (footer && (input.compareDocumentPosition(footer) & 4)) {
      const bar = footer.getBoundingClientRect();
      bottom = Math.min(bottom, bar.top - 10, bounds.bottom - bar.height - 10);
    }
    // 같은 줄의 저장·추가, 소감 접기, 세트 완료까지 공간이 허락하는 한 함께 표시합니다.
    const group = input.closest('.wt-form, .timeadd, .timeitem, .row, #jBox, .exitem, .rt-ed, .qt-query');
    const rect = group && group.offsetHeight <= bottom - top ? group.getBoundingClientRect() : input.getBoundingClientRect();
    if (input.closest('#jForm') && group.offsetHeight > bottom - top) {
      const done = page.querySelector('#jDone').getBoundingClientRect();
      if (done.bottom - rect.top <= bottom - top && done.bottom > bottom) {
        page.scrollTop += done.bottom - bottom;
        return;
      }
    }
    if (rect.bottom > bottom) page.scrollTop += rect.bottom - bottom;
    else if (rect.top < top) page.scrollTop -= top - rect.top;
  }

  function schedule() {
    if (!frame && active()) frame = win.requestAnimationFrame(fit);
  }
  pager.addEventListener('focusin', (ev) => {
    if (!ev.target.matches(fields)) return;
    clearTimeout(leave);
    schedule();
  });
  pager.addEventListener('input', schedule);
  pager.addEventListener('keydown', (ev) => {
    if (ev.key !== 'Enter' || ev.isComposing || ev.keyCode === 229 || ev.defaultPrevented) return;
    if (ev.target.matches('.rt-ed input[type=text], .row input[type=number], .exitem input, #startDate')) ev.target.blur();
  });
  pager.addEventListener('focusout', () => {
    clearTimeout(leave);
    // 같은 폼 안의 다음 칸이나 저장 버튼으로 옮기는 동안 레이아웃을 유지합니다.
    leave = setTimeout(() => { if (!active()) reset(); }, 220);
  });
  win.addEventListener('resize', () => {
    if (!active()) height = win.innerHeight;
    schedule();
  });
  viewport?.addEventListener('resize', schedule);
  viewport?.addEventListener('scroll', schedule);
}

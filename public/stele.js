// 專用的觀察與揭字流程。縮放、旋轉、拖曳仍由共用看圖燈箱處理。
window.SteleViewer = (() => {
  const modal = document.getElementById('modal-prop-viewer');
  const stage = modal.querySelector('#pv-stage');
  const image = stage.querySelector('#pv-img');
  const originalAlt = image.alt;
  const panel = modal.querySelector('#pv-stele');
  const angle = panel.querySelector('[data-stele-angle]');
  const feedback = panel.querySelector('[data-stele-feedback]');
  const form = panel.querySelector('form');
  const input = form.querySelector('input');
  const button = form.querySelector('button');
  const result = panel.querySelector('[data-stele-result]');
  const compare = result.querySelector('[data-stele-compare]');
  const lines = stage.querySelectorAll('#stele-reading strong');
  let session = null;
  let saved = null;

  // Keep the point beneath the two fingers fixed as they rotate and spread.
  function anchorPinch(start, mx, my, view) {
    const rect = stage.getBoundingClientRect();
    const cx = rect.x + rect.width / 2, cy = rect.y + rect.height / 2;
    const x = start.mx - cx - start.tx, y = start.my - cy - start.ty;
    const ratio = view.scale / start.scale;
    const radians = (view.rotation - start.rotation) * Math.PI / 180;
    const cos = Math.cos(radians), sin = Math.sin(radians);
    view.tx = mx - cx - ratio * (x * cos - y * sin);
    view.ty = my - cy - ratio * (y * cos + x * sin);
  }

  function transform(view) {
    const {scale, rotation} = view;
    // Keep a piece of paper within reach, even after changing viewport size.
    const radius = image.offsetWidth * scale / 2;
    const clamp = (v, size) => {
      const limit = Math.max(0, size / 2 + radius - 48);
      return Math.max(-limit, Math.min(limit, v));
    };
    view.tx = clamp(view.tx, stage.clientWidth);
    view.ty = clamp(view.ty, stage.clientHeight);
    saved = {key:session.key, view:{scale, rotation, tx:view.tx, ty:view.ty}};
    const degrees = (Math.round(rotation) % 360 + 360) % 360;
    const label = `${degrees}° · ${Math.round(scale * 100)}%`;
    if (angle.textContent !== label) angle.textContent = label;
  }

  function immersive(on) {
    modal.classList.toggle('stele-focus', on);
    stage.setAttribute('aria-label', on ? '顯示工具與作答欄' : '收起工具，觀察拓印');
    if (!on && document.fullscreenElement === modal) document.exitFullscreen().catch(() => {});
    if (on) stage.focus({preventScroll:true});
  }

  function showReading(on) {
    modal.classList.toggle('stele-etched', on);
    compare.textContent = on ? '對照拓印' : '重看碑文';
    feedback.textContent = on ? '碑文已解讀' : '原始拓印';
  }

  function reveal(ctx, text, animate) {
    const letters = Array.from(text.replace(/\s/g, ''));
    const half = Math.ceil(letters.length / 2);
    lines[0].textContent = letters.slice(0, half).join('');
    lines[1].textContent = letters.slice(half).join('');
    ctx.solved = true;
    input.blur();
    form.hidden = true;
    result.hidden = false;
    feedback.classList.remove('error');
    ctx.handReturn(ctx.owner);
    result.querySelector('[data-stele-back]').textContent = ctx.owner ? '返回手牌' : '關閉';
    if (animate) {
      ctx.reset();
      modal.classList.add('stele-reveal');
      ctx.sound('stele-tide');
      ctx.vibrate([35, 80, 60]);
      ctx.celebrate();
    }
    showReading(true);
  }

  function sync(card, owner) {
    const ctx = session;
    ctx.card = card;
    if (ctx.solved) return;
    ctx.owner = owner;
    if (card.solved && !ctx.busy) {
      const text = card.steleText || (ctx.preview && card.answers?.[0]);
      if (text) return reveal(ctx, text, false);
    }
    if (ctx.canAnswer !== (owner && !card.solved)) {
      feedback.classList.remove('error');
      ctx.canAnswer = owner && !card.solved;
      form.hidden = !ctx.canAnswer;
      feedback.textContent = card.solved ? '碑文已解讀' : owner ? '雙指縮放 · 輕點收起工具' : '由持牌人作答';
    }
  }

  async function submit(event) {
    event.preventDefault();
    const ctx = session;
    const answer = input.value.trim();
    if (!ctx || ctx.busy || ctx.solved || !ctx.canAnswer) return;
    if (!answer) {
      input.focus();
      feedback.textContent = '請先填寫答案';
      return;
    }
    ctx.busy = button.disabled = true;
    feedback.classList.remove('error');
    feedback.textContent = '核對中…';
    let response;
    try {
      response = await ctx.submit(answer);
    } catch {
      response = {error:'連線逾時，請再試一次。'};
    }
    if (session !== ctx) return;
    ctx.busy = button.disabled = false;
    if (response?.correct) {
      const text = response.steleText || (ctx.preview && ctx.card.answers?.[0]);
      if (text) return reveal(ctx, text, true);
    }
    if (ctx.card.solved) return sync(ctx.card, ctx.owner);
    feedback.classList.add('error');
    feedback.textContent = response?.error || '答案未吻合，請再核對。';
    ctx.sound('wrong');
    ctx.vibrate([55]);
  }

  function observe(ctx, options) {
    let tap;
    const toggle = () => immersive(!modal.classList.contains('stele-focus'));
    stage.addEventListener('pointerdown', event => {
      tap = event.isPrimary && event.button === 0 && ctx.transform.pointers.size === 1 &&
        document.activeElement !== input ? event : null;
    }, options);
    stage.addEventListener('pointermove', event => {
      if (tap && Math.hypot(event.clientX - tap.clientX, event.clientY - tap.clientY) > 7) tap = null;
    }, options);
    stage.addEventListener('pointercancel', () => { tap = null; }, options);
    stage.addEventListener('pointerup', event => {
      if (event.pointerId === tap?.pointerId && event.timeStamp - tap.timeStamp < 420) toggle();
      tap = null;
    }, options);
    stage.addEventListener('keydown', event => {
      if (!event.repeat && (event.key === 'Enter' || event.key === ' ')) {
        event.preventDefault();
        toggle();
      }
    }, options);
    document.addEventListener('keydown', event => {
      if (event.key === 'Escape' && !event.isComposing) immersive(false);
    }, options);
    modal.querySelector('#stele-full').addEventListener('click', () => {
      immersive(true);
      // CSS fills the available viewport on browsers without the Fullscreen API.
      if (document.fullscreenEnabled && !document.fullscreenElement) {
        modal.requestFullscreen().catch(() => {});
      }
    }, options);
    document.addEventListener('fullscreenchange', event => {
      if (event.target === modal && document.fullscreenElement !== modal) immersive(false);
    }, options);
    modal.querySelector('.pv-transform-tools').addEventListener('click', event => {
      if (event.target.closest('button')) ctx.sound('stele-turn');
    }, options);
  }

  function open(settings) {
    const controller = new AbortController();
    const options = {signal:controller.signal};
    const ctx = session = {...settings, controller};
    modal.classList.add('stele-viewer');
    stage.tabIndex = 0;
    image.alt = '鯨魚廣場的碑文拓印';
    panel.classList.remove('hidden');
    panel.querySelector('[data-stele-story]').textContent = (ctx.card.story || '').replace('。', '。\n');
    immersive(false);
    sync(ctx.card, settings.owner);
    if (saved?.key === ctx.key) Object.assign(ctx.transform, saved.view);
    ctx.apply();
    observe(ctx, options);
    const viewport = ctx.preview && window.parent !== window ? window.parent.visualViewport : window.visualViewport;
    function sizeToKeyboard() {
      modal.style.setProperty('--stele-height', viewport.height + 'px');
      modal.style.setProperty('--stele-top', viewport.offsetTop + 'px');
    }
    if (viewport) {
      viewport.addEventListener('resize', sizeToKeyboard, options);
      viewport.addEventListener('scroll', sizeToKeyboard, options);
      sizeToKeyboard();
    }
    const observer = new ResizeObserver(ctx.apply);
    observer.observe(stage);
    controller.signal.addEventListener('abort', () => observer.disconnect());
    input.addEventListener('focus', () => modal.classList.add('stele-typing'), options);
    input.addEventListener('blur', () => modal.classList.remove('stele-typing'), options);
    // Keep the submit button under the finger until the click has fired.
    button.addEventListener('pointerdown', event => {
      if (document.activeElement === input) event.preventDefault();
    }, options);
    form.addEventListener('submit', submit, options);
    compare.addEventListener('click', () => {
      modal.classList.remove('stele-reveal');
      showReading(!modal.classList.contains('stele-etched'));
      ctx.sound('stele-turn');
    }, options);
    result.querySelector('[data-stele-back]').addEventListener('click', ctx.back, options);
  }

  function close() {
    if (!session) return;
    session.controller.abort();
    session = null;
    immersive(false);
    modal.classList.remove('stele-viewer', 'stele-reveal', 'stele-etched', 'stele-typing');
    modal.style.removeProperty('--stele-height');
    modal.style.removeProperty('--stele-top');
    stage.removeAttribute('tabindex');
    stage.removeAttribute('aria-label');
    image.alt = originalAlt;
    panel.classList.add('hidden');
    form.reset();
    button.disabled = false;
    result.hidden = true;
    lines.forEach(line => { line.textContent = ''; });
  }

  return {get active() { return !!session; }, open, close, sync, transform, anchorPinch, forget() { saved = null; }};
})();

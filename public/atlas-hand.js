// The atlas uses public role names and matching emblems. Only the room overview
// can identify a holder. Blind messages never render a recipient control.
window.AtlasHand = (() => {
  'use strict';

  // Enamel, gilt highlight and engraving for each family of field badges.
  const badges = [
    ['電', '#765119', '#ffda67', 'M22 2 6 19h10l-5 15 19-21H19Z', '皮卡丘 雷丘 電龍 正電拍拍 負電拍拍 閃電鳥'],
    ['水', '#105278', '#80e0ff', 'M18 3Q7 16 7 22a11 11 0 0 0 22 0Q29 16 18 3Z M12 22q1 6 7 6', '傑尼龜 水箭龜 可達鴨 鯉魚王 暴鯉龍 呆呆獸 甲賀忍蛙 拉普拉斯'],
    ['火', '#8e3421', '#ffb063', 'M15 2Q29 10 24 20q4-2 5-7C40 37 0 41 7 16q1-3 4-6l1 7q6-6 3-15Z M17 33q-6-4 2-13 7 9-2 13Z', '噴火龍 小火龍 風速狗 火焰鳥 鳳王'],
    ['草', '#225839', '#bce781', 'M32 4C30 34 6 33 7 23 3 8 20 11 32 4ZM4 33 25 13M13 24l9-1M18 19v-4', '妙蛙種子 妙蛙花'],
    ['超能力', '#743562', '#ffb0e3', 'M3 18Q18-4 33 18 18 40 3 18Z M23 18a5 5 0 1 1-5-5l-2 5h5 M18 3v3m0 24v3', '超夢 夢幻 洛奇亞 沙奈朵 太陽伊布 凱西 代歐奇希斯 科斯莫古'],
    ['幽靈', '#483676', '#d0b4ff', 'M6 31V16a12 12 0 0 1 24 0v15l-6-5-6 6-6-6Z M12 15l3 2m9-2-3 2', '耿鬼 謎擬Ｑ'],
    ['妖精', '#893d59', '#ffc2d4', 'M18 4Q8 1 8 10q-8 4-1 12-2 12 11 9 13 3 11-9 7-8-1-12 0-9-10-6ZM18 10l3 6 6 2-6 3-3 6-3-6-6-3 6-2Z', '波克比 仙子伊布'],
    ['龍', '#2d4682', '#adceff', 'M5 31 12 19 6 15 18 3l-2 8 14-6-5 9 6 3-7 11-2-7-7 2Z M20 15l-3 2', '快龍 烈空坐 烈咬陸鯊'],
    ['地面', '#854226', '#ffc68e', 'M3 27 14 7l11 20ZM20 12l3-4 10 19h-5M10 20l4-3 5 4M8 32h20', '固拉多'],
    ['格鬥', '#872e2d', '#ffa48d', 'M10 31 4 19l3-7 7 1q5 3 0 6h-4l6 1 10 1 4-4-4 14Z M9 12V6h5v6m0-6V4h6v11m0-9h5v9m0-6h5v8', '路卡利歐'],
    ['惡', '#343253', '#c7c3fb', 'M29 24A14 14 0 1 1 14 4 14 14 0 0 0 29 24Z M25 5l2 5 5 2-5 2-2 5-2-5-5-2 5-2Z', '月亮伊布'],
    ['冰', '#166176', '#a6f6ff', 'M18 2v32M4 10l28 16M4 26l28-16M13 6l5 5 5-5M13 30l5-5 5 5M5 16l7-2-2-7M26 29l-2-7 7-2M5 20l7 2-2 7M26 7l-2 7 7 2', '急凍鳥'],
    ['岩石', '#65542c', '#ead497', 'M3 14 10 6h16l7 8-15 17Z M3 14h30m-15 17-6-17 6-8 6 8-6 17', '班基拉斯 太陽岩 月石'],
    ['鋼', '#375169', '#c3e9f8', 'M4 10 18 2l14 8v16l-14 8-14-8Z M24 18a6 6 0 1 1-12 0 6 6 0 1 1 12 0Z M8 12l10-6', '齒輪怪 巨金怪 基拉祈'],
    ['一般', '#68482d', '#ffdda3', 'M18 2l4 12 12 4-12 4-4 12-4-12-12-4 12-4ZM6 6l4 4m16 16 4 4M6 30l4-4m16-16 4-4', '伊布 卡比獸 胖丁 喵喵 百變怪 阿爾宙斯'],
    ['冒險', '#195858', '#97e5cc', 'M18 2 31 10v16l-13 8L5 26V10ZM24 10l-3 11-9 5 3-11Z', ''],
  ];
  const byRole = new Map(badges.flatMap(b => b[4].split(' ').map(role => [role,b])));
  const gilt = new Set('超夢 夢幻 洛奇亞 鳳王 烈空坐 固拉多 急凍鳥 閃電鳥 火焰鳥 阿爾宙斯 代歐奇希斯 基拉祈 科斯莫古'.split(' '));

  // Both halves of a pair carry the same die, with opposite enamel inlays.
  const dies = {
    'magnet-twins': ['#9e302a','#215c90','M6 5v15a12 12 0 0 0 24 0V5h-8v15a4 4 0 0 1-8 0V5ZM6 12h8m8 0h8'],
    'shadow-maze': ['#975b0d','#603989','M22 5a13 13 0 1 0 0 26A15 15 0 0 1 22 5ZM26 8v20m-7-10h15m-13-5 10 10m0-10L21 23'],
    'gravity-astrolabe': ['#963b36','#35589e','M29 18a11 11 0 1 1-22 0 11 11 0 1 1 22 0ZM6 19C-9 35 45 13 30 13'],
    'portal-box': ['#146798','#a54b14','M14 29H6V6h8m8 23h8V6h-8M11 18h14m-6-6 6 6-6 6'],
    'phase-bridge': ['#a43620','#176d91','M3 13 18 4l15 9ZM6 28h24M3 32h30M9 17v8m9-8v8m9-8v8'],
    'gear-vault': ['#935523','#466076','M15 4h6l1 5 5-2 4 5-3 4 4 3-2 6-5-1-1 6-6 2-3-5-5 2-4-4 2-5-5-3 2-6 6 1ZM23 18a5 5 0 1 1-10 0 5 5 0 0 1 10 0Z'],
    'prism-relay': ['#a13432','#2c5b97','M18 5 31 29H5ZM2 20h13l18-7M15 20h18m-18 0 18 7'],
    'star-chart': ['#116368','#4b4985','M4 24 12 10l12 14 8-14M8 10h8m-4-4v8m8 10h8m-4-4v8'],
    'parallel-mosaic': ['#22698e','#10644e','M6 31V15a12 12 0 0 1 24 0v16ZM6 15h24M18 3v28M6 15l12 16 12-16'],
    'deep-dive': ['#166080','#904819','M18 12v20M6 20q1 9 12 12 11-3 12-12M4 26l2-6 6 3m12 0 6-3 2 6M10 15h16M22 8a4 4 0 1 1-8 0 4 4 0 1 1 8 0Z'],
    'seal-boundary': ['#913732','#414e74','M5 5h26v26H5ZM12 11v13h12V11m-6 0v7'],
    'time-echo': ['#287252','#854114','M7 4h22M7 32h22M10 5c0 15 16 11 16 26H10c0-15 16-11 16-26Z'],
    'twin-cube': ['#8d4c19','#513887','M18 3 31 10v16l-13 7-13-7V10ZM5 10l13 8 13-8M18 18v15'],
    'twin-water': ['#135e7e','#237054','M3 13q5-5 10 0t10 0 10 0M3 21q5-5 10 0t10 0 10 0M3 29q5-5 10 0t10 0 10 0'],
    'forbidden-alchemy': ['#8d511b','#475668','M12 4h12m-9 0v10L5 30h26L21 14V4M12 21h12'],
    'energy-cores': ['#14675e','#6f417f',badges[0][3]],
    'silent-symphony': ['#934130','#524283','M13 26V9l16-4v17M13 14l16-4M13 26a5 4 0 1 1-10 0 5 4 0 1 1 10 0M29 22a5 4 0 1 1-10 0 5 4 0 1 1 10 0'],
  };

  function icon(path, cls = '') {
    return `<svg class="${cls}" viewBox="0 0 36 36" fill="none" stroke="currentColor" stroke-width="2.3"
      stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${path}"/></svg>`;
  }
  const compass = 'M29 18a11 11 0 1 1-22 0 11 11 0 1 1 22 0ZM18 2v6m0 20v6M2 18h6m20 0h6M24 12l-4 8-8 4 4-8Z';
  const letter = 'M3 8h30v20H3ZM3 9l15 12L33 9M4 27l10-9m8 0 10 9';
  const chevron = 'M14 8l10 10-10 10';
  const ticks = Array.from({length:36}, (_,i)=>`<path transform="rotate(${i*10} 50 50)" d="M50 7v${i%3 ? 3 : 7}"/>`).join('');
  function medallion(path) {
    return `<div class="atlas-medal" aria-hidden="true">
      <svg viewBox="0 0 100 100" fill="none" stroke="currentColor">
        <circle cx="50" cy="50" r="48" stroke-width="2"/><circle cx="50" cy="50" r="45"/>
        ${ticks}<circle cx="50" cy="50" r="35"/>
        <path fill="currentColor" d="M50 1l4 10-4 5-4-5ZM50 99l4-10-4-5-4 5ZM1 50l10-4 5 4-5 4ZM99 50l-10-4-5 4 5 4Z"/>
      </svg>${icon(path,'atlas-glyph')}</div>`;
  }

  function identity(card, badge) {
    const [type,,,path] = badge;
    const edition = card.cardNumber ? 'Nº ' + escapeHtml(card.cardNumber)
      : card.type === 'clue-only' ? '支援' : '開發中';
    return `<header class="atlas-head">
      ${icon(path,'atlas-watermark')}${medallion(path)}
      <div class="atlas-id">
        <div class="atlas-name"><h3>${escapeHtml(card.character || card.title)}</h3>
          <span>${type}</span></div>
        <div class="fc-trait-sub">${escapeHtml(card.trait)}</div>
      </div>
      <span class="atlas-edition">${edition}</span>
    </header>`;
  }

  function partner(state, card, die) {
    if (!card.partnerCode) return '';
    const [a,b,path] = die;
    const left = card.twinRole === 'A';
    const name = escapeHtml(getCardDisplayName(state, card.partnerCode));
    const contents = `<span class="atlas-pair-seal ${left ? 'side-a' : 'side-b'}" style="--left:${a};--right:${b}">${icon(path)}</span>
      <span class="atlas-pair-name">搭檔 <b>${name}</b></span>`;
    if (state.isPreview) return `<div class="atlas-pair">${contents}</div>`;
    return `<button type="button" class="atlas-pair" data-action="partner" aria-haspopup="dialog">
      ${contents}<span class="atlas-lookup">看持牌人${icon(chevron)}</span></button>`;
  }

  function mission(state, card) {
    if (card.type === 'clue-only') return '';
    const [title, position] = card.title.split('・');
    const die = dies[card.minigame] || ['#20686b','#933f33',compass];
    const side = card.twinRole === 'A' ? 'A' : 'B';
    const kind = card.partnerCode
      ? `<span class="atlas-kind" style="background:${die[side === 'A' ? 0 : 1]}">雙人 ${side}</span>`
      : '<span class="atlas-kind">單人</span>';
    const intro = card.partnerCode ? '與' + getCardDisplayName(state,card.partnerCode) : '';
    const puzzle = card.puzzle || '';
    const task = intro && puzzle.startsWith(intro) ? puzzle.slice(intro.length) : puzzle;
    const waiting = state.isPreview && card.minigame && !card.minigameState;
    const action = waiting ? (card.previewLoadError ? '尚未載入' : '準備中…')
      : card.solved ? '查看成果' : isSteleMission(card) ? '檢視碑文' : '挑戰任務';
    return `<section class="atlas-mission">
      <div class="atlas-heading">
        ${kind}
        <h4>${escapeHtml(title)}</h4>
        ${position && position !== card.character ? `<span class="atlas-position">${escapeHtml(position)}</span>` : ''}
      </div>
      ${card.solved ? '' : `<p>${escapeHtml(task)}</p>`}
      ${partner(state, card, die)}
      ${card.hintRevealed && !card.solved ? `<aside>主持人提示　${escapeHtml(card.hint)}</aside>` : ''}
      <div class="atlas-actions">
        ${card.solved ? '<strong class="atlas-complete">任務達成</strong>' : ''}
        <button type="button" class="atlas-open" data-action="open" ${waiting ? 'disabled' : ''}>
          ${icon(compass)}${action}${icon(chevron)}
        </button>
      </div>
    </section>`;
  }

  // Use the current deal and board revision. Going back to the same printed
  // variant after a reroll must not restore a previous player's checks.
  function tallyKey(state, card) {
    return [card.code, state.startedAt, state.dealRevision || 0, card.clueRevision || 0].join('_');
  }
  function tally(state, card) {
    const total = card.requiredClueCount;
    if (!total || card.solved || state.isPreview || card.type === 'clue-only') return '';
    const checks = getClueDots(state.roomId, tallyKey(state,card));
    const done = checks.size === total;
    const buttons = Array.from({length:total}, (_,i) => `<button type="button" class="atlas-check atlas-mark"
      data-action="collect" data-index="${i}" aria-pressed="${checks.has(i)}" aria-label="已收集第 ${i+1} 條情報">
        <span>${checks.has(i) ? icon('M6 19l8 8 16-18') : i+1}</span>
      </button>`);
    return `<section class="atlas-tally">
      <h5 aria-live="polite">${done ? '情報已集齊' : '待收集情報'} <b>${checks.size}/${total}</b></h5>
      <div>${buttons.join('')}</div></section>`;
  }

  function clue(state, card, cl, i, ctx) {
    const hidden = cl.hideTarget;
    const self = state.isPreview || state.myCards.some(c=>c.code === cl.targetCode);
    const marked = ctx.usedClues.has(clueMarkKey(state,card,i));
    const meta = hidden ? null : clueUpdateMeta.get(cl.targetCode);
    const solved = !hidden && state.overview.some(o=>o.code === cl.targetCode && o.solved);
    const target = hidden ? '' : getCardDisplayName(state, cl.targetCode);
    const matched = ctx.keyword && !hidden && [cl.targetCode,target].some(s=>s.toUpperCase().includes(ctx.keyword));
    let label;
    if (hidden) {
      label = window.Workbench.clueBadge(cl.emblemRole) || '隨身密語';
    } else if (self) {
      label = state.isPreview ? '情報 ' + (i+1) : '給 ' + escapeHtml(target);
    } else {
      label = `<button type="button" class="atlas-recipient" data-action="holder" data-index="${i}"
        aria-label="查看${escapeHtml(target)}的持牌人" aria-haspopup="dialog">給 ${escapeHtml(target)}${icon(chevron)}</button>`;
    }
    const update = meta?.unread && !solved ? `<button type="button" class="atlas-update" data-action="read"
      data-index="${i}" aria-label="標記更新為已讀">${meta.count > 1 ? '更新 '+meta.count : '剛更新'} ×</button>` : '';
    const stamp = self ? (marked ? '已使用' : '標為已使用') : (marked ? '已轉告' : '標為已轉告');
    return `<li class="atlas-letter${matched ? ' is-match' : ''}${ctx.pending(card,i) ? ' is-pending' : ''}">
      <div class="atlas-address">
        <div>${label}${update}</div>
        <button type="button" class="atlas-seal atlas-mark" data-action="mark" data-index="${i}"
          aria-pressed="${marked}" aria-label="${marked ? '取消' : ''}${stamp}第 ${i+1} 條情報">
          <span>${marked ? '✓ ' : ''}${stamp}</span></button>
      </div>
      <p>${escapeHtml(cl.text)}</p>
      ${cl.imageUrl ? `<button type="button" data-action="image" class="atlas-image" data-index="${i}">
        ${icon('M4 6h28v24H4ZM4 25l9-10 5 5 4-3 10 10M25 11h-2v2h2Z')}開啟圖卡</button>` : ''}
    </li>`;
  }

  function letters(state, card, ctx) {
    if (!card.clues.length) return '';
    const waiting = card.clues.filter((_,i)=>ctx.pending(card,i)).length;
    const title = state.isPreview ? '本題情報' : waiting ? '待轉告情報' : '隨身情報';
    return `<section class="atlas-letters">
      <h5>${icon(letter)}${title}${waiting ? `<b>${waiting}</b>` : ''}</h5>
      <ol>${card.clues.map((cl,i)=>clue(state,card,cl,i,ctx)).join('')}</ol>
    </section>`;
  }

  function showHolder(article, state, code) {
    const owner = state.overview.find(o => o.code === code || o.cardCode === code);
    if (!owner) return;
    const [,enamel,gem,path] = byRole.get(owner.character) || badges.at(-1);
    const dialog = document.createElement('dialog');
    dialog.className = 'atlas-holder';
    dialog.style.setProperty('--enamel',enamel);
    dialog.style.setProperty('--gem',gem);
    dialog.setAttribute('aria-label','持牌人');
    dialog.innerHTML = `${medallion(path)}
      <p>${escapeHtml(owner.character || owner.title)} 的持牌人</p>
      <strong>${escapeHtml(owner.ownerName || '未分配')}</strong>
      <form method="dialog"><button class="atlas-open">返回手牌</button></form>`;
    article.append(dialog);
    dialog.onclose = () => dialog.remove();
    dialog.onclick = e => { if (e.target === dialog) dialog.close(); };
    dialog.showModal();
  }

  function press(el) {
    if (el && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
      el.animate([{scale:1.45,opacity:0},{scale:0.94,opacity:1,offset:0.65},{scale:1}],{duration:300});
    }
  }

  function bind(article, root, state, card) {
    article.onclick = event => {
      const button = event.target.closest('button[data-action]');
      if (!button) return;
      const {action,index} = button.dataset;
      const i = Number(index);
      const cl = card.clues[i];
      switch (action) {
        case 'open': return window.openPuzzleModal(card.code);
        case 'partner': return showHolder(article,state,card.partnerCode);
        case 'holder': if (!cl.hideTarget) showHolder(article,state,cl.targetCode); return;
        case 'read': return window.dismissClueUpdated(cl.targetCode);
        case 'image':
          return window.openClueImage(cl.imageUrl, cl.hideTarget || state.isPreview ? '情報圖卡'
            : '給 ' + getCardDisplayName(state,cl.targetCode) + ' 的圖卡');
        case 'collect':
        case 'mark': {
          if (action === 'collect') window.onToggleClueDot(tallyKey(state,card),i);
          else window.onToggleClueUsed(clueMarkKey(state,card,i));
          const changed = root.querySelector(`[data-action="${action}"][data-index="${i}"]`);
          if (changed?.getAttribute('aria-pressed') === 'true') {
            press(changed.firstElementChild);
            SoundDesk.cue('stamp');
            triggerHaptic(18);
          }
          break;
        }
      }
    };
  }

  function celebrate(root, code) {
    const article = root?.querySelector('.atlas-card.is-cleared');
    if (!article || article.dataset.code !== code) return false;
    article.querySelector('.atlas-page').scrollTop = 0;
    press(article.querySelector('.atlas-complete'));
    SoundDesk.cue('gild');
    triggerHaptic([40,30,80]);
    return true;
  }

  function render(root, state, card, ctx) {
    const badge = byRole.get(card.character) || badges.at(-1);
    const classes = ['detective-card','dc-poke-card','atlas-card'];
    if (card.solved) classes.push('is-cleared');
    if (gilt.has(card.character)) classes.push('is-gilt');
    const markup = `<article class="${classes.join(' ')}" data-code="${escapeHtml(card.code)}"
      style="--enamel:${badge[1]};--gem:${badge[2]}">
      ${identity(card,badge)}
      <div class="atlas-page">
        ${mission(state,card)}
        ${tally(state,card)}
        ${letters(state,card,ctx)}
        <div class="atlas-tail" aria-hidden="true"></div>
      </div>
    </article>`;
    const old = root.querySelector(':scope > .atlas-card');
    const key = [state.roomId,state.startedAt,state.dealRevision,card.code].join('/');
    const same = old?.dataset.hand === key;
    // Keep the open holder dialog, focus and scroll through unrelated room broadcasts.
    if (same && old.atlasMarkup === markup) {
      bind(old,root,state,card);
      return;
    }
    const scroll = same ? old.querySelector('.atlas-page').scrollTop : 0;
    const active = same && old.contains(document.activeElement) ? document.activeElement.dataset : null;
    root.innerHTML = markup;
    const article = root.firstElementChild;
    article.dataset.hand = key;
    article.atlasMarkup = markup;
    if (ctx.skipChrome) return;
    bind(article,root,state,card);
    if (same) {
      article.querySelector('.atlas-page').scrollTop = scroll;
      if (active?.action) {
        const match = [...article.querySelectorAll('[data-action]')].find(el =>
          el.dataset.action === active.action && el.dataset.index === active.index);
        match?.focus({preventScroll:true});
      }
    } else {
      if (ctx.swipeAnimClass) article.classList.add(ctx.swipeAnimClass);
      article.style.setProperty('--deal-delay', Math.max(0,state.party?.opensIn || 0) + 'ms');
      article.classList.add('atlas-arrive');
    }
  }

  return {render, celebrate};
})();

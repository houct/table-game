// Local to this tab. Never persist action arguments, answers, names or session tokens here.
window.GameHealth = (() => {
  const key = 'game-events-v1';
  const storage = {
    read(name) {
      try { return JSON.parse(sessionStorage.getItem(name)); } catch { return null; }
    },
    write(name, value) {
      try {
        if (value == null) sessionStorage.removeItem(name);
        else sessionStorage.setItem(name, JSON.stringify(value));
      } catch { /* Private browsing or storage full. Keep the game playable. */ }
    },
  };
  const saved = storage.read(key);
  const events = Array.isArray(saved) ? saved.slice(-30) : [];
  const details = document.getElementById('game-health');
  const history = details?.querySelector('pre');
  const safe = value => /^[a-z0-9_-]{1,48}$/i.test(value || '') ? value : '';
  let context = '';
  function paint() {
    history.textContent = events.join('\n') || '目前沒有紀錄';
  }
  function record(event, card, operation) {
    if (card) {
      const state = card.minigameState;
      const index = state?.floorIdx ?? card.previewVariantIndex;
      context = [safe(card.code), safe(card.minigame), Number.isInteger(index) ? '#' + (index + 1) : '',
        safe(state?.variantId)].filter(Boolean).join(' ');
    }
    const time = new Date().toLocaleTimeString('zh-TW', { hour12: false });
    events.push([time, context, event, safe(operation)].filter(Boolean).join(' '));
    if (events.length > 30) events.shift();
    storage.write(key, events);
    if (details?.open) paint();
    if (event === '關閉') context = '';
  }
  details?.addEventListener('toggle', paint);
  if (details) details.querySelector('button').onclick = () => {
    events.length = 0;
    storage.write(key, null);
    paint();
  };
  window.addEventListener('error', e => {
    const file = (e.filename || '').split('?')[0].split('/').pop();
    const where = /^[\w.-]+\.js$/.test(file) ? file + ':' + e.lineno : '';
    record('程式錯誤 ' + where, null, e.error?.name);
  });
  window.addEventListener('unhandledrejection', e => record('非同步錯誤', null, e.reason?.name));
  if (events.length) record('重新載入');
  return { record, storage };
})();

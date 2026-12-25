// Teacher-only view. The server owns the current counter. Keep a last-seen
// checkpoint here as well, because a free host may lose its file on deploy.
window.MonthlyPanel = (() => {
  const get = id => document.getElementById(id);
  const panel = get('monthly-panel'), alert = get('month-alert'), form = get('month-form');
  const storageKey = 'table_game_monthly_egress';
  const note = get('month-note').textContent;
  const date = ts => new Date(ts).toLocaleString('zh-TW',{month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'});
  let last, checked = 0, carry = 0;
  const severity = {
    70:'流量已達 70%，請留意本月剩餘場次。',
    85:'流量已達 85%，下次開房前請核對 Render 餘額。',
    95:'流量已達 95%，建議暫緩大型活動，先確認額度。',
    100:'估計已用完本月額度，請先確認 Render 帳單與服務狀態。',
  };

  function show(data) {
    if (last?.id === data.id && (last.calibratedAt > data.calibratedAt ||
        last.http + last.socket > data.http + data.socket)) return;
    if (last?.id !== data.id) {
      carry = 0;
      try {
        const saved = JSON.parse(localStorage.getItem(storageKey));
        if (saved?.month === data.month && saved.since <= data.since) {
          const n = saved.id === data.id ? saved.carry : saved.total;
          if (Number.isSafeInteger(n) && n > 0) carry = n;
        }
      } catch {}
      form.reset();
      get('month-note').textContent = note;
    }
    if (data.calibratedAt) carry = 0;
    last = data;
    checked = Date.now();
    const total = data.used + carry;
    try {
      localStorage.setItem(storageKey, JSON.stringify({month:data.month,id:data.id,since:data.since,carry,total}));
    } catch {}
    const percent = total * 100 / data.limit;
    const level = carry ? [100,95,85,70].find(n => percent >= n) || 0 : data.level;
    const tone = level >= 95 ? 'danger' : level >= 85 ? 'high' : level >= 70 ? 'watch' : 'normal';
    panel.dataset.tone = tone;
    panel.classList.remove('hidden');
    get('month-title').textContent = Number(data.month.slice(5)) + ' 月流量估算';
    get('month-value').textContent = bytes(total) + ' / ' + bytes(data.limit) + ' · ' + Math.floor(percent*10)/10 + '%';
    get('month-left').textContent = (total <= data.limit ? '剩餘 ' : '已超出 ') + bytes(Math.abs(data.limit-total));
    panel.querySelector('.month-track i').style.width = Math.min(100,percent) + '%';
    const message = severity[level] || '';
    alert.classList.toggle('hidden', !message);
    if (alert.textContent !== message) alert.textContent = message;
    get('month-breakdown').textContent = '本站自 ' + date(data.since) + ' 起記錄網頁與素材 ' + bytes(data.http) +
      '、遊戲連線 ' + bytes(data.socket) + '。';
    get('month-source').textContent = (data.calibratedAt ? '已於 ' + date(data.calibratedAt) + ' 依帳單校準，之後繼續累計。'
      : (carry ? '含此瀏覽器上次記錄的 ' + bytes(carry) + '。' : '') + '若月中啟用或主機重建，請用帳單校準。') +
      (data.storageError ? ' 主機無法保存紀錄，重啟後請重新校準。' : '');
  }

  form.addEventListener('submit', async event => {
    event.preventDefault();
    const usedGB = get('month-gb').valueAsNumber;
    if (!last || !Number.isFinite(usedGB) || usedGB < 0) return;
    if (!confirm('將本站本月已用量校準為 ' + usedGB + ' GB？所有教師都會看到更新。')) return;
    const button = form.querySelector('button');
    button.disabled = true;
    try {
      const response = await api('/api/sim/bandwidth', {method:'POST',
        body:JSON.stringify({month:last.month, id:last.id, usedGB})});
      if (!last) return;
      show(response);
      form.reset();
      get('month-note').textContent = '已校準，後續流量會從這個數值繼續累計。';
    } catch (err) {
      get('month-note').textContent = err.message;
    } finally { button.disabled = false; }
  });

  function clear() {
    last = null;
    checked = carry = 0;
    panel.open = false;
    form.reset();
    panel.classList.add('hidden');
    alert.classList.add('hidden');
    for (const id of ['month-alert','month-value','month-left','month-source','month-breakdown']) get(id).textContent = '';
  }
  return { show, clear, due: () => Date.now() - checked > 60000 };
})();

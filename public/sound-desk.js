// Room soundtrack and local effects share one output mixer per document.
window.SoundDesk = (() => {
  const preferences='table-sound-v1';
  const settings={fx:60,music:32,mute:false};
  try { Object.assign(settings,JSON.parse(localStorage.getItem(preferences))); } catch {}
  let ctx, effects, score, duckUntil=0;
  let connection, active=false, roomId='', mode='home', stage='home', follow=false;
  let audition=false, ready=false;
  let quarter=0, remaining=0, openUntil=0, round='';
  const last=new Map();
  const panel=document.createElement('dialog');
  const button=document.createElement('button');
  button.type='button';
  button.className='audio-button';
  button.setAttribute('aria-label','聲音設定');
  panel.className='audio-settings';
  panel.innerHTML=`<form method="dialog"><h2>聲音設定</h2><button aria-label="關閉">×</button></form>
    <label><input type="checkbox" name="mute"> 本機靜音</label>
    <label>操作音效 <input type="range" min="0" max="100" name="fx"><output></output></label>
    <label>背景音樂 <input type="range" min="0" max="100" name="music"><output></output></label>
    <p role="status"></p><button type="button" class="speaker"></button>`;
  document.body.append(button,panel);
  const source=panel.querySelector('.speaker'), status=panel.querySelector('p');
  const boardButton=document.getElementById('btn-board-sound');
  function refresh() {
    const silent=settings.mute||(!settings.fx&&!settings.music);
    button.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 9h4l5-4v14l-5-4H3Z"/><path d="'+(silent?'M16 10l5 5m0-5-5 5':'M16 8q4 4 0 8M19 5q7 7 0 14')+'"/></svg>';
    button.title=silent?'已靜音':'聲音設定';
    for(const el of document.querySelectorAll('[data-sound]')) {
      if(!el.dataset.label)el.dataset.label=el.textContent;
      el.textContent=silent?'靜音':el.dataset.label;
      el.title=button.title;
    }
    if(boardButton)boardButton.textContent=silent?'已靜音':active?'♫ 本機播放':!ready?'♫ 開啟聲音':'聲音設定';
    const room = mode==='board'||mode==='host';
    source.hidden=!room && mode!=='studio';
    source.textContent=room ? (active?'釋放音源':'由這台播放') : audition?'停止試聽':'試聽配樂';
    status.textContent=room ? (active?'這台裝置負責場地配樂。':'場地配樂一次由一台裝置播放。') :
      mode==='studio'?'試聽只在這台裝置播放。':'場地配樂交給主持人或記分板。';
    for(const input of panel.querySelectorAll('input')) {
      if(input.name==='mute')input.checked=settings.mute;
      else {
        input.value=settings[input.name];
        input.nextElementSibling.value=input.value+'%';
      }
    }
    mix();
  }
  function mix() {
    if(!ctx)return;
    const silent=settings.mute||document.hidden;
    const bg=!silent&&(active||audition);
    effects.gain.setTargetAtTime(silent?0:settings.fx/100,ctx.currentTime,.01);
    const level = settings.music / 100 * (performance.now() < duckUntil ? 0.16 : 1);
    score.gain.setTargetAtTime(bg ? level : 0,ctx.currentTime,bg ? 0.23 : 0.04);
    soundtrack();
  }
  function unlock(){
    try {
      if(!ctx) {
        const Audio=window.AudioContext||window.webkitAudioContext;
        if(!Audio)return;
        ctx=new Audio();
        effects=ctx.createGain();score=ctx.createGain();
        effects.gain.value=score.gain.value=0;
        const compressor=ctx.createDynamicsCompressor();
        effects.connect(compressor);score.connect(compressor);compressor.connect(ctx.destination);
      }
      if(ctx.state==='suspended')ctx.resume().catch(()=>{});
      if(!ready) {ready=true;mix();}
    }catch{}
  }
  function context() {
    if(!ready||settings.mute||!settings.fx||document.hidden)return null;
    return ctx;
  }
  function note(bus,midi,at,duration,gain,wave='sine',rise=.014) {
    const osc=ctx.createOscillator(), env=ctx.createGain();
    osc.type=wave; osc.frequency.value=440*2**((midi-69)/12);
    env.gain.setValueAtTime(0,at);
    env.gain.linearRampToValueAtTime(gain,at+rise);
    env.gain.exponentialRampToValueAtTime(.0001,at+duration);
    osc.connect(env).connect(bus);osc.start(at);osc.stop(at+duration+.02);
  }
  // Sound recorded one continuous 120s score. Overlap the listening ranges
  // so each milestone starts on a new orchestration without a hard cut.
  const sections = {
    lobby:[0,24], start:[0,48], quarter:[24,72], half:[48,96],
    approach:[72,96], sprint:[96,120], finish:[72,96], studio:[0,120],
  };
  let buffer, loading, track, launch, failed=false;
  function retire() {
    if (!track) return;
    const {source,gain} = track;
    const now=ctx.currentTime;
    gain.gain.cancelScheduledValues(now);
    gain.gain.setValueAtTime(gain.gain.value,now);
    gain.gain.linearRampToValueAtTime(0,now+.48);
    source.stop(now+.5);
    track=null;
  }
  function soundtrack() {
    clearTimeout(launch);
    if ((!active && !audition) || settings.mute || !settings.music || document.hidden) {
      retire();
      return;
    }
    const section = audition ? 'studio' : stage==='finished' ? 'finish' :
      stage!=='playing' ? 'lobby' : remaining ? 'sprint' :
      ['start','quarter','half','approach'][quarter];
    if (!buffer) {
      if (loading || failed) return;
      loading=fetch('/expedition.mp3?v=1')
        .then(response=>{
          if (!response.ok) throw Error('soundtrack');
          return response.arrayBuffer();
        })
        .then(bytes=>ctx.decodeAudioData(bytes))
        .then(decoded=>{buffer=decoded; soundtrack();})
        .catch(()=>{failed=true; status.textContent='場地配樂載入失敗，請重新開啟聲音重試。';})
        .finally(()=>{loading=null;});
      return;
    }
    if (track?.section===section) return;
    retire();
    const wait=openUntil-performance.now();
    if (wait>0) {
      launch=setTimeout(soundtrack,Math.ceil(wait));
      return;
    }
    const [from,to]=sections[section];
    const source=ctx.createBufferSource(), gain=ctx.createGain();
    source.buffer=buffer;
    source.loop=true;
    source.loopStart=from;
    source.loopEnd=Math.min(to,buffer.duration);
    source.connect(gain).connect(score);
    gain.gain.setValueAtTime(0,ctx.currentTime);
    gain.gain.linearRampToValueAtTime(.76,ctx.currentTime+.48);
    source.start(0,from);
    track={source,gain,section};
  }
  function flourish(notes,step) {
    if(!active || !ctx || document.hidden || settings.mute || !settings.music)return;
    notes.forEach((n,i)=>note(score,n,ctx.currentTime+.012+step*i,.72,.17,'triangle',.008));
  }
  function countdown(n) {
    if(n)flourish([72,84],.013);
    else flourish([60,67,72,76,79],.075);
  }
  const cues={tap:[72],join:[67,74,79],approve:[76,83],error:[61,55],
    flip:[65,72],stamp:[48,76],gild:[60,67,76,84]};
  function allow(name,gap=100) {
    const now=performance.now();
    if(now-(last.get(name)??-Infinity)<gap)return false;
    last.set(name,now);return true;
  }
  function cue(name) {
    if(!context()||!allow(name,name==='join'?430:95))return;
    const short=name==='tap'||name==='flip'||name==='stamp';
    cues[name].forEach((p,i)=>note(effects,p,ctx.currentTime+i*(short ? 0.038 : 0.088),short ? 0.115 : 0.48,short ? 0.06 : 0.12,'triangle',.005));
  }
  function duck() {
    duckUntil=performance.now()+3300;
    mix();
    setTimeout(mix,3400);
  }
  function request(action) {
    if(!connection?.connected)return;
    connection.emit('music:source',{mode:action},res=>{
      if(res?.error)status.textContent=res.error;
      if(action==='leave'){active=false;refresh();}
    });
  }
  function attach(socket) {
    connection=socket;
    socket.on('music:source',on=>{active=!!on; refresh();});
    socket.on('disconnect',()=>{active=false;refresh();});
  }
  function scene(next,state={}) {
    const entering=mode!==next||roomId!==state.roomId;
    const sameRound=!entering && round===state.startedAt;
    const prevStage=stage, prevQuarter=quarter, prevLeft=remaining;
    mode=next;roomId=state.roomId;
    stage=state.status||'lobby';
    round=state.startedAt;
    quarter=stage==='playing' ? state.party?.quarter||0 : 0;
    remaining=stage==='playing' ? state.party?.last?.length||0 : 0;
    if (!sameRound || prevStage!==stage) {
      openUntil=performance.now()+(state.party?.opensIn||0);
    }
    if(sameRound && prevStage==='playing') {
      if(stage==='finished' && state.party?.clear) {
        flourish([60,64,67,72,76,79,84,79,84,88],.118);
        openUntil=performance.now()+1650;
      } else if (remaining && !prevLeft) flourish([55,62,67,74],.135);
      else if(quarter>prevQuarter) flourish([67,72,76,79].slice(0,quarter+1),.11);
    }
    if(entering) {
      active=false;
      follow=next==='board';
      audition=false;
      if(follow && ready && settings.music && !settings.mute)request('join');
      refresh();
    } else if(ctx && (!sameRound || prevStage!==stage || quarter!==prevQuarter || prevLeft!==remaining)) mix();
  }
  function gesture() {
    if(!ready) {
      unlock();
      if(mode==='board'&&follow&&!settings.mute&&settings.music)request('join');
    } else if(ctx?.state==='suspended')unlock();
  }
  window.addEventListener('pointerdown',gesture,{capture:true});
  window.addEventListener('keydown',gesture,{capture:true});
  window.addEventListener('click',e=>{
    if(e.target.closest('button:not(:disabled)') &&
      !e.target.closest('.mg-apparatus,.audio-settings,.atlas-mark[aria-pressed="false"],.atlas-deck .hand-single-row'))cue('tap');
  },true);
  document.addEventListener('visibilitychange',mix);
  panel.oninput=e=>{
    const item=e.target;
    settings[item.name]=item.type==='checkbox'?item.checked:Number(item.value);
    try{localStorage.setItem(preferences,JSON.stringify(settings));}catch{}
    if(mode==='board'||mode==='host'){
      if(settings.mute||!settings.music) {follow=false;request('leave');}
      else if(!follow && mode==='board'){follow=true;request('join');}
    }
    refresh();
  };
  panel.onchange=e=>{if(e.target.name!=='music')cue('join');};
  button.onclick=()=>{failed=false;refresh();panel.showModal();};
  if(boardButton)boardButton.onclick=button.onclick;
  for(const el of document.querySelectorAll('[data-sound]'))el.onclick=button.onclick;
  window.addEventListener('storage',e=>{
    if(e.key!==preferences||!e.newValue)return;
    try{Object.assign(settings,JSON.parse(e.newValue));}catch{return;}
    if(follow && (settings.mute||!settings.music)){follow=false;request('leave');}
    refresh();
  });
  source.onclick=()=>{
    if(mode==='studio'){
      if(settings.mute||!settings.music){status.textContent='請先解除靜音並調高音樂音量。';return;}
      audition=!audition;refresh();return;
    }
    if(!active&&(settings.mute||!settings.music)){status.textContent='請先解除靜音並調高音樂音量。';return;}
    follow=!active;
    request(follow?'take':'leave');
  };
  panel.onclose=()=>{audition=false;mix();};
  refresh();
  return {attach,scene,context,cue,countdown,allow,duck,get isSource(){return active;},get effects(){return effects;},
    reconnect(){if(follow&&ready)request('join');}};
})();

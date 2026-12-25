// Only render public, reversible edits here. The card and the spectator feed
// always keep the authoritative state. Socket.IO orders sends and the studio
// serializes its HTTP requests, so quick moves needn't wait for a round trip.
(function () {
  'use strict';
  const flows = new WeakMap();
  const edits = {
    'dorm-assign': ['place','remove','clear'],
    'moon-circus': ['place','reset'],
    'lost-gallery': ['place','zoom','reset'],
    'moving-day': ['move','turn'],
    'borrow-floor': ['place','move'],
    'sleepy-dog': ['move','toss'],
    'spray-studio': ['mask','turn','spray'],
    'suntrail': ['walk','sun'],
    'sandwich-flip': ['flip','undo'],
    'river-crossing': ['board'],
    'water-jugs': ['pour'],
    'parallel-mosaic': ['placePiece','returnPiece'],
    'seal-boundary': ['placeStamp','clearStamps','etch','clearWalls'],
  };
  const checks = '[data-confirm],[data-mc-play],.ex-foot .ex-primary,#mg-dm-submit,#mg-rc-sail,#mg-rc-reset,#mg-wj-submit,#mg-wj-refill,#mg-wj-reroll';
  function move(list,id,to) {
    const from=list.indexOf(id);
    if (from>=0) list[from]=list[to] ?? null;
    if (to>=0) list[to]=id;
  }

  function project(base,op,p) {
    if (!edits[base.type]?.includes(op) || base.completed || base.stageClear) return null;
    const rules = typeof module !== 'undefined' ? require('./board-edits') : window.BoardEdits;
    const field = typeof module !== 'undefined' ? require('./field-rules') : window.FieldRules;
    const workshop = typeof module !== 'undefined' ? require('./workshop-rules') : window.WorkshopRules;
    const next=structuredClone(base);
    switch (next.type) {
      case 'borrow-floor':
      case 'sleepy-dog':
      case 'spray-studio':
      case 'moving-day':
      case 'suntrail':
      case 'sandwich-flip': {
        if (next.revision!==p.revision || next.floorIdx!==p.floorIdx) return null;
        const apply = workshop && ['borrow-floor','sleepy-dog','spray-studio'].includes(next.type)
          ? workshop.action : {'moving-day':field.moving, suntrail:field.trail, 'sandwich-flip':field.sandwich}[next.type];
        const result=apply(next,op,p);
        // Only the server may judge the finished order or promote the team.
        if (result.error || result.finished || result.cleared) return null;
        if (next.type==='sandwich-flip') next.notice=result.message||'';
        else next.resetBy=null;
        next.revision++;
        break;
      }
      case 'dorm-assign':
        if (op==='clear') next.rooms.fill(null);
        else if (op==='remove') next.rooms[p.roomIdx]=null;
        else move(next.rooms,p.pokeId,p.roomIdx);
        break;
      case 'moon-circus':
        if (op==='reset') next.seats.fill(null);
        else move(next.seats,p.actor,p.seat);
        next.result=null;
        next.revision++;
        break;
      case 'lost-gallery':
        if (op==='reset') {
          next.order.fill(null);
          next.zoom.fill(0);
        } else if (op==='zoom') next.zoom[p.tile]=1-next.zoom[p.tile];
        else move(next.order,p.tile,p.slot);
        next.reach=null;
        next.notice='';
        next.revision++;
        break;
      case 'river-crossing': {
        const bank=next.boatSide==='L' ? next.left : next.right;
        const onBoard=next.boat.includes(p.spiritId);
        const from=onBoard ? next.boat : bank;
        if (!from.includes(p.spiritId) || (!onBoard && next.boat.length>=2)) return null;
        from.splice(from.indexOf(p.spiritId),1);
        (onBoard ? bank : next.boat).push(p.spiritId);
        break;
      }
      case 'water-jugs': {
        const {from,to}=p;
        const moved=Math.min(next.amounts[from],next.caps[to]-next.amounts[to]);
        if (from===to || !(moved>0)) return null;
        next.amounts[from]-=moved;
        next.amounts[to]+=moved;
        next.lastPour={from,to,moved};
        next.poursUsed++;
        break;
      }
      case 'parallel-mosaic':
        if (rules.editMosaic(next,op,p).error) return null;
        break;
      case 'seal-boundary':
        if (rules.editSeal(next,next.floor,op,p).error) return null;
        Object.assign(next,rules.inspectBoard(next.floor,next.walls,next.stamps));
        break;
    }
    return next;
  }

  function decorate(slot,flow) {
    const waiting=flow.pending.length>0;
    for (const button of slot.querySelectorAll(checks)) {
      button.inert=waiting;
      button.classList.toggle('move-sync',waiting);
    }
    for (const el of slot.querySelectorAll('.pm-grid .pm-glass,[data-socket][data-stamp],[data-edge]')) {
      const id=el.dataset.stamp || el.textContent;
      el.classList.toggle('move-ghost',flow.pending.some(({p})=>
        p.id===id || (el.dataset.edge && p.edges?.includes(el.dataset.edge))));
    }
  }

  function redraw(slot,flow,feedback=null,force=false) {
    const key=JSON.stringify(flow.view);
    if (force || key!==flow.drawn || (feedback && !flow.pending.length)) {
      flow.drawn=key;
      flow.paint(flow.view,flow.send,feedback);
    }
    decorate(slot,flow);
  }

  function rebase(flow) {
    // A peer may already own a tile, or a broadcast may contain our own edit.
    // Replay legal pending edits only, never toggle a passenger twice.
    flow.view=flow.pending.reduce((state,{op,p})=>project(state,op,p) || state,flow.base);
  }

  function create(slot) {
    const flow={pending:[]};
    flows.set(slot,flow);
    flow.send=(op,p={},done)=>{
      if (flows.get(slot)!==flow || flow.checking) return;
      const next=project(flow.view,op,p);
      if (!next) {
        if (flow.pending.length && !edits[flow.view.type].includes(op)) return;
        // A sail, reset, reveal or judgement may replace the whole puzzle.
        flow.checking=true;
        slot.setAttribute('aria-busy','true');
        slot.inert=true;
        return flow.request(op,p,res=>{
          if (flows.get(slot)!==flow) return;
          flow.checking=false;
          slot.inert=false;
          slot.removeAttribute('aria-busy');
          done?.(res);
        });
      }
      const edit={op,p};
      flow.pending.push(edit);
      flow.view=next;
      redraw(slot,flow);
      return flow.request(op,p,res=>{
        if (flows.get(slot)!==flow) return;
        flow.pending.splice(flow.pending.indexOf(edit),1);
        if (res?.clientState && !(res.clientState.revision<flow.base.revision)) flow.base=res.clientState;
        rebase(flow);
        redraw(slot,flow);
        if (res?.error) {
          const note=slot.querySelector('.pm-note,.mg-seal-message');
          if (note) note.textContent=res.error;
        }
        done?.(res);
      });
    };
    return flow;
  }

  function dispose(slot) {
    if (flows.delete(slot)) {
      slot.inert=false;
      slot.removeAttribute('aria-busy');
    }
  }

  function render(slot,st,request,feedback,paint) {
    let flow=flows.get(slot);
    if (flow && request===flow.send) {
      // A local selection, rotation or preview role change uses the last
      // painter, not the card captured by an earlier click handler.
      return redraw(slot,flow,feedback,true);
    }
    if (flow && (flow.base.type!==st.type || flow.base.floorIdx!==st.floorIdx ||
        flow.base.variantId!==st.variantId || flow.base.attempts!==st.attempts)) {
      dispose(slot);
      flow=null;
    }
    flow ||= create(slot);
    flow.request=request;
    flow.paint=paint;
    if (st.revision<flow.base?.revision) return;
    flow.base=st;
    // Room broadcasts can arrive just before the matching acknowledgement.
    // Local boards keep the full predicted move chain until the ack. Shared
    // boards also incorporate the other role's changes immediately.
    if (!flow.pending.length) flow.view=st;
    else if (st.boards || st.stamps) rebase(flow);
    redraw(slot,flow,feedback);
  }

  const api={supports:type=>Object.hasOwn(edits,type),render,dispose,project};
  if (typeof module !== 'undefined') module.exports=api;
  else window.InstantMoves=api;
})();

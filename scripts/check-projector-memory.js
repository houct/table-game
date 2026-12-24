// Exercise the exact three-hour boundary without advancing the host clock.
const assert = require('node:assert/strict');
const relay = require('../live-relay');
const start = Date.now();
const deadline = start + 3 * 60 * 60 * 1000;
const room = () => ({gmMode:true});
const tab = (id,boardDevice='profile-one') => ({id,boardDevice});
const join = (r,s,now=start,key) => relay.attach(r,s,false,key,now);
const granted = (r,s) => relay.projector(r,s)?.authorized === true;
const permit = (r,number,now=start) => assert.equal(relay.control(r,[],{action:'grant',number},now),undefined);
const revoke = (r,number) => assert.equal(relay.control(r,[],{action:'revoke',number}),undefined);
const first = tab('1'), second = tab('2'), third = tab('3'), guest = tab('4','different-profile');

{
  const a=room(), b=room();
  const {screenNumber:number,screenKey} = join(a,first);
  assert.equal(screenKey,undefined);
  assert(!granted(a,first));
  permit(a,number);
  assert.equal(relay.desk(a).screens[0].resumeUntil,deadline);
  assert(!JSON.stringify(relay.desk(a)).includes(first.boardDevice));
  assert(!join(b,second).restored);
  assert(!join(a,guest).restored);
  assert(!granted(b,second) && !granted(a,guest));
  relay.detach(a,first,true);
  const reopened=join(a,second,deadline-1);
  assert(reopened.restored);
  assert.equal(reopened.screenNumber,number);
  assert(granted(a,second));
  assert(!granted(a,guest));
  permit(a,number,deadline-1);
  assert.equal(relay.projector(a,second).resumeUntil,deadline);
  // An expired memory cannot restore a new tab, even while another tab is on air.
  const later=join(a,third,deadline);
  assert(!later.restored && !granted(a,third));
  assert(granted(a,second));
  assert.equal(relay.projector(a,second).resumeUntil,undefined);
  permit(a,later.screenNumber,deadline);
  assert.equal(relay.projector(a,second),relay.projector(a,third));
  revoke(a,later.screenNumber);
  assert(!granted(a,second) && !granted(a,third));
}
{
  const r=room();
  const {screenNumber:number}=join(r,first);
  permit(r,number);
  relay.detach(r,first,false);
  assert(join(r,second,start+1000).restored);
  relay.detach(r,second,true);
  relay.sweep(r,deadline-1);
  assert(r.projectors.has(number));
  assert(!join(r,third,deadline).restored && !granted(r,third));
  assert(!r.projectors.has(number));
}
{
  const r=room();
  const {screenNumber:number}=join(r,first);
  permit(r,number);
  relay.detach(r,first,true);
  revoke(r,number);
  assert(!join(r,second).restored && !granted(r,second));
  const popup=relay.reserve(r,'host');
  join(r,third,start,popup.screenKey);
  assert(granted(r,third) && granted(r,second));
  assert.equal(relay.desk(r).screens.length,1);
  assert(!join(r,guest,start,popup.screenKey).restored && !granted(r,guest));
  revoke(r,popup.screenNumber);
  assert(!granted(r,third) && !granted(r,second));
}
{
  // With cookies blocked, the old per-tab fallback also has a fixed deadline.
  const r=room(), a={id:'one'}, b={id:'two'};
  const {screenNumber,screenKey}=join(r,a);
  assert(screenKey);
  permit(r,screenNumber);
  relay.detach(r,a,true);
  join(r,b,deadline,screenKey);
  assert(!granted(r,b));
}
console.log('Projector: fixed 3 h, room/profile isolation, simultaneous tabs, expiry and revocation OK');

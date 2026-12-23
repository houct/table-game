const assert = require('node:assert/strict');
const { partyRound } = require('../party-round');
const { preparePokemonCards } = require('../pokemon-deck');
const deck = require('../puzzles/minigame-lab.json');
const { official } = preparePokemonCards(deck.cards);
const missions = official.map(c => ({
  missionCode:c.code, title:c.title, linkedGroup:c.linkedGroup
}));
const room = {
  deck, cardProgress:{}, status:'playing', startedAt:1, hintsUsed:0,
  cardRoles:Object.fromEntries(official.map(c => [c.code, { name:c.fixedCharacter || c.fixedRole }])),
  players:official.map((c,i) => ({ id:'id'+i, name:'玩家'+i, hand:[c.code], token:'secret' })),
};
const stage = () => partyRound(room, missions);
const solve = (i, at) => {
  room.cardProgress[official[i].code] = { solved:true, solvedAt:at, creditedId:'id'+i };
};
assert.equal(stage().total,28);
assert(!stage().cast);
for(let i=0; i<official.length; i++){
  const done = i<18 ? i+1 : 18+Math.floor((i-17)/2);
  solve(i,done*1000);
  const s = stage();
  assert.equal(s.solved, done);
  assert.equal(s.quarter, Math.min(3,Math.floor(done/7)));
  assert.equal(s.last?.length||0, done>=25 ? 28-done : 0);
  assert(!s.clear && !s.cast && !s.awards);
}
room.status='finished';
room.finishedAt=28000;
const photo = stage();
assert.equal(photo.cast.length,38);
assert.deepEqual(photo.awards.map(a=>a.names),[['玩家0'],['玩家18','玩家19'],['玩家36','玩家37']]);
assert(!JSON.stringify(photo).includes('secret'));
assert(!JSON.stringify(photo).includes('creditedId'));
// Moving cards doesn't rewrite the completion history.
[room.players[0].hand,room.players[1].hand]=[room.players[1].hand,room.players[0].hand];
assert.deepEqual(stage().awards,photo.awards);
room.cardProgress[official[37].code].forceSolved=true;
assert(!stage().awards.some(a=>a.names.includes('玩家37') || a.names.includes('玩家36')));
for(const progress of Object.values(room.cardProgress))progress.forceSolved=true;
assert.deepEqual(stage().awards,[]);
delete room.cardProgress[official[37].code];
assert(!stage().clear && !stage().cast && !stage().awards);
console.log('Party: 28 missions, quarters, final three, duo credits, transfers and early finish OK');

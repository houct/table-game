const POKEMON_DECK_ID = 'minigame-lab';
const DEVELOPMENT_DECK_ID = 'minigame-lab-dev';
const CARD_LIMIT = 40;

function developmentOrder(card) {
  if (Number.isInteger(card.developmentOrder)) return card.developmentOrder;
  return Number(/^MG(\d+)$/.exec(card.code)?.[1] || Number.MAX_SAFE_INTEGER);
}

function sortPokemonCards(cards) {
  const groupOrder = new Map();
  for (const card of cards) {
    if (!card.linkedGroup) continue;
    const order = Math.min(groupOrder.get(card.linkedGroup) ?? Infinity, developmentOrder(card));
    groupOrder.set(card.linkedGroup, order);
  }
  const category = (card) => card.type === 'clue-only' ? 2 : card.linkedGroup ? 1 : 0;
  const order = (card) => groupOrder.get(card.linkedGroup) ?? developmentOrder(card);
  const roleOrder = (card) => ({ A: 0, B: 1 }[card.twinRole] ?? 2);
  return [...cards].sort((a, b) => category(a) - category(b) ||
    order(a) - order(b) ||
    (a.linkedGroup || '').localeCompare(b.linkedGroup || '') ||
    roleOrder(a) - roleOrder(b) ||
    developmentOrder(a) - developmentOrder(b));
}

function preparePokemonCards(cards) {
  const linkedCards = new Map();
  for (const card of cards) {
    if (!card.linkedGroup) continue;
    const group = linkedCards.get(card.linkedGroup) || [];
    group.push(card);
    linkedCards.set(card.linkedGroup, group);
  }
  const draftGroups = new Set([...linkedCards].filter(([, group]) =>
    group.length !== 2 || group.some((card) => card.releaseStatus === 'draft')).map(([group]) => group));
  const ordered = sortPokemonCards(cards).map((card) => ({
    ...card,
    releaseStatus: card.releaseStatus === 'draft' || draftGroups.has(card.linkedGroup) ? 'draft' : 'released',
  }));
  const released = ordered.filter((card) => card.releaseStatus === 'released');
  if (released.filter((card) => card.type !== 'clue-only').length > CARD_LIMIT) {
    throw new Error(`正式任務超過 ${CARD_LIMIT} 張，請調整發行狀態。`);
  }
  const official = released.slice(0, CARD_LIMIT).map((card, i) => ({
    ...card,
    cardNumber: String(i + 1).padStart(2, '0'),
  }));
  const numbers = new Map(official.map((card) => [card.code, card.cardNumber]));
  const development = ordered.map((card) => ({ ...card, cardNumber: numbers.get(card.code) || null }));
  return { official, development };
}

function getDevelopmentMissions(cards) {
  const missions = new Map();
  for (const card of cards) {
    if (card.releaseStatus !== 'draft' || card.type === 'clue-only') continue;
    const key = card.linkedGroup || card.code;
    const mission = missions.get(key) || { code: card.code, title: card.title, cardCodes: [], linked: !!card.linkedGroup };
    mission.cardCodes.push(card.code);
    missions.set(key, mission);
  }
  return [...missions.values()].filter((mission) => !mission.linked || mission.cardCodes.length === 2);
}

function getDevelopmentSelection(cards, mission) {
  const selected = new Set(mission.cardCodes);
  const support = cards.filter((card) => card.type === 'clue-only' && card.releaseStatus === 'released');
  let minimumCards = selected.size;
  for (const card of cards.filter((item) => mission.cardCodes.includes(item.code))) {
    const fixed = card.fixedClues || [];
    for (const clue of fixed) {
      if (!clue?.carrierCode) continue;
      const carrier = cards.find((item) => item.code === clue.carrierCode && item.releaseStatus === 'released');
      if (!carrier) continue;
      selected.add(carrier.code);
      if (carrier.linkedGroup) {
        cards.filter((item) => item.linkedGroup === carrier.linkedGroup).forEach((item) => selected.add(item.code));
      }
    }
    const otherCarriers = fixed.filter((clue) => clue?.carrierRole).length;
    minimumCards = Math.max(minimumCards, 1 + (card.requiredClues || []).length + otherCarriers);
  }
  for (const card of support) {
    if (selected.size >= minimumCards) break;
    selected.add(card.code);
  }
  return [...selected];
}

module.exports = { POKEMON_DECK_ID, DEVELOPMENT_DECK_ID, sortPokemonCards, preparePokemonCards, getDevelopmentMissions, getDevelopmentSelection };

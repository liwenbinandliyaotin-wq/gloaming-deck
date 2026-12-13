// The Gloaming Deck — card catalogue.
//
// Every card is data: a cost, a kind, whether it needs a chosen enemy, and
// a small bag of effects the battle engine interprets. Numbers with a
// `plus` twin are what the card becomes after a rest-site upgrade, so the
// upgrade system never needs a second copy of the catalogue.
//
// Effect keys: damage (to the target, or every enemy when allEnemies),
// hits (repeat the damage), block, draw, energy, heal, burn (damage at the
// start of the enemy turn, then it fades), weaken (enemy hits softer),
// expose (enemy takes half again as much), strength (your attacks hit
// harder for the rest of the battle), exhaust (the card leaves the run's
// deck until the battle ends).

export const CARDS = {
  jab: {
    name: 'Paper Jab', cost: 1, kind: 'attack', target: true, icon: '✦',
    text: 'Deal 6 damage.', textPlus: 'Deal 9 damage.',
    effect: { damage: 6 }, effectPlus: { damage: 9 },
  },
  guard: {
    name: 'Folded Guard', cost: 1, kind: 'skill', target: false, icon: '▣',
    text: 'Gain 7 block.', textPlus: 'Gain 11 block.',
    effect: { block: 7 }, effectPlus: { block: 11 },
  },
  gust: {
    name: 'Gusting Slash', cost: 1, kind: 'attack', target: true, icon: '≋',
    text: 'Deal 4 damage twice.', textPlus: 'Deal 6 damage twice.',
    effect: { damage: 4, hits: 2 }, effectPlus: { damage: 6, hits: 2 },
  },
  ember: {
    name: 'Ember Note', cost: 1, kind: 'attack', target: true, icon: '♨',
    text: 'Deal 3 damage. Apply 3 burn.', textPlus: 'Deal 5 damage. Apply 5 burn.',
    effect: { damage: 3, burn: 3 }, effectPlus: { damage: 5, burn: 5 },
  },
  inkwell: {
    name: 'Inkwell Insight', cost: 1, kind: 'skill', target: false, icon: '✎',
    text: 'Draw 2 cards.', textPlus: 'Draw 3 cards.',
    effect: { draw: 2 }, effectPlus: { draw: 3 },
  },
  secondwind: {
    name: 'Second Wind', cost: 0, kind: 'skill', target: false, icon: '↺',
    text: 'Gain 1 energy. Exhaust.', textPlus: 'Gain 2 energy. Exhaust.',
    effect: { energy: 1, exhaust: true }, effectPlus: { energy: 2, exhaust: true },
  },
  heavyfold: {
    name: 'Heavy Fold', cost: 2, kind: 'attack', target: true, icon: '⬢',
    text: 'Deal 14 damage.', textPlus: 'Deal 20 damage.',
    effect: { damage: 14 }, effectPlus: { damage: 20 },
  },
  bulwark: {
    name: 'Carton Bulwark', cost: 2, kind: 'skill', target: false, icon: '⛨',
    text: 'Gain 14 block.', textPlus: 'Gain 20 block.',
    effect: { block: 14 }, effectPlus: { block: 20 },
  },
  stormfan: {
    name: 'Storm Fan', cost: 2, kind: 'attack', target: false, icon: '❋',
    text: 'Deal 8 damage to ALL enemies.', textPlus: 'Deal 12 damage to ALL enemies.',
    effect: { damage: 8, allEnemies: true }, effectPlus: { damage: 12, allEnemies: true },
  },
  dampen: {
    name: 'Dampen', cost: 1, kind: 'skill', target: true, icon: '☂',
    text: 'Apply 2 weaken.', textPlus: 'Apply 3 weaken. Draw 1 card.',
    effect: { weaken: 2 }, effectPlus: { weaken: 3, draw: 1 },
  },
  spotlight: {
    name: 'Spotlight', cost: 1, kind: 'skill', target: true, icon: '☀',
    text: 'Apply 2 expose.', textPlus: 'Apply 3 expose.',
    effect: { expose: 2 }, effectPlus: { expose: 3 },
  },
  whetstone: {
    name: 'Whetstone Charm', cost: 1, kind: 'power', target: false, icon: '⚒',
    text: 'Gain 2 strength.', textPlus: 'Gain 3 strength.',
    effect: { strength: 2 }, effectPlus: { strength: 3 },
  },
  teabreak: {
    name: 'Tea Break', cost: 1, kind: 'skill', target: false, icon: '♡',
    text: 'Heal 6 HP. Exhaust.', textPlus: 'Heal 10 HP. Exhaust.',
    effect: { heal: 6, exhaust: true }, effectPlus: { heal: 10, exhaust: true },
  },
  ricochet: {
    name: 'Ricochet Crane', cost: 1, kind: 'attack', target: true, icon: '➶',
    text: 'Deal 5 damage. Draw 1 card.', textPlus: 'Deal 8 damage. Draw 1 card.',
    effect: { damage: 5, draw: 1 }, effectPlus: { damage: 8, draw: 1 },
  },
  kite: {
    name: 'Kite Shield', cost: 1, kind: 'skill', target: false, icon: '◇',
    text: 'Gain 5 block. Draw 1 card.', textPlus: 'Gain 8 block. Draw 1 card.',
    effect: { block: 5, draw: 1 }, effectPlus: { block: 8, draw: 1 },
  },
  avalanche: {
    name: 'Paper Avalanche', cost: 3, kind: 'attack', target: false, icon: '✸',
    text: 'Deal 18 damage to ALL enemies. Exhaust.',
    textPlus: 'Deal 26 damage to ALL enemies. Exhaust.',
    effect: { damage: 18, allEnemies: true, exhaust: true },
    effectPlus: { damage: 26, allEnemies: true, exhaust: true },
  },
  needle: {
    name: 'Needle Rain', cost: 2, kind: 'attack', target: true, icon: '☔',
    text: 'Deal 3 damage 4 times.', textPlus: 'Deal 4 damage 4 times.',
    effect: { damage: 3, hits: 4 }, effectPlus: { damage: 4, hits: 4 },
  },
  mirror: {
    name: 'Mirror Page', cost: 1, kind: 'skill', target: false, icon: '◐',
    text: 'Gain block equal to your missing HP (max 12).',
    textPlus: 'Gain block equal to your missing HP (max 18).',
    effect: { mirrorBlock: 12 }, effectPlus: { mirrorBlock: 18 },
  },
};

export const REWARD_POOL = [
  'gust', 'ember', 'inkwell', 'secondwind', 'heavyfold', 'bulwark',
  'stormfan', 'dampen', 'spotlight', 'whetstone', 'teabreak',
  'ricochet', 'kite', 'avalanche', 'needle', 'mirror',
];

export function starterDeck() {
  return [
    { id: 'jab', plus: false }, { id: 'jab', plus: false },
    { id: 'jab', plus: false }, { id: 'jab', plus: false },
    { id: 'guard', plus: false }, { id: 'guard', plus: false },
    { id: 'guard', plus: false }, { id: 'guard', plus: false },
    { id: 'gust', plus: false }, { id: 'kite', plus: false },
  ];
}

export function cardView(card) {
  const def = CARDS[card.id];
  return {
    ...def,
    name: card.plus ? `${def.name}+` : def.name,
    text: card.plus ? def.textPlus : def.text,
    effect: card.plus ? def.effectPlus : def.effect,
    plus: card.plus,
  };
}

/** Enemy roster: hit points, the intents they cycle through, and art cues. */
export const ENEMIES = {
  moth: {
    name: 'Dust Moth', hp: [24, 30], color: '#c9a8ff', shape: 'moth',
    intents: [
      { type: 'attack', amount: 6 },
      { type: 'attack', amount: 8 },
      { type: 'weaken', amount: 1 },
    ],
  },
  kettle: {
    name: 'Sour Kettle', hp: [34, 42], color: '#ffb347', shape: 'kettle',
    intents: [
      { type: 'attack', amount: 9 },
      { type: 'defend', amount: 8 },
      { type: 'attack', amount: 12 },
    ],
  },
  umbrella: {
    name: 'Gloaming Umbrella', hp: [28, 36], color: '#57e6c9', shape: 'umbrella',
    intents: [
      { type: 'defend', amount: 10 },
      { type: 'attack', amount: 7 },
      { type: 'attack', amount: 7 },
      { type: 'buff', amount: 2 },
    ],
  },
  postbox: {
    name: 'Hungry Postbox', hp: [44, 54], color: '#ff6b6b', shape: 'postbox',
    intents: [
      { type: 'attack', amount: 11 },
      { type: 'attack', amount: 6, hits: 2 },
      { type: 'defend', amount: 12 },
    ],
  },
  archivist: {
    name: 'The Pale Archivist', hp: [120, 120], color: '#f4efff', shape: 'archivist',
    intents: [
      { type: 'attack', amount: 13 },
      { type: 'weaken', amount: 1 },
      { type: 'attack', amount: 8, hits: 2 },
      { type: 'defend', amount: 16 },
      { type: 'buff', amount: 2 },
      { type: 'attack', amount: 17 },
    ],
  },
};

export const RELICS = [
  { id: 'thimble', name: 'Brass Thimble', text: 'Start each battle with 6 block.' },
  { id: 'ribbon', name: 'Storm Ribbon', text: 'Draw 1 extra card on turn 1.' },
  { id: 'stamp', name: 'Golden Stamp', text: 'Gain 30% more gold.' },
  { id: 'candle', name: 'Stub Candle', text: 'Heal 4 HP after each battle.' },
];

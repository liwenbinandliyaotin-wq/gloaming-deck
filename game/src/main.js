// The Gloaming Deck — a roguelike deckbuilder about a paper-crane courier
// crossing a dusk city that has started eating its own letters.
//
// A run is a map of rooms: seven columns of battles, rests, a shop and an
// elite, ending at the Pale Archivist. Battles are card fights — a deck you
// build as you go, a hand of five, three energy a turn, and enemies who
// telegraph their intents so every block is a decision. Winning a battle
// offers a choice of three cards; gold buys more at the shop, rests heal
// or upgrade, elites guard relics. Die and the run ends; beat the
// Archivist and the last letter gets delivered.
//
// Controls: click a card to play it (targeted cards then want a click on
// an enemy), 1–9 select cards, E or Enter ends the turn, D views the deck,
// M mutes. ?seed=N fixes the run. ?shot=start|play|end stages screenshots.

import { CARDS, ENEMIES, RELICS, REWARD_POOL, cardView, starterDeck } from './cards.js';
import { createTableAudio } from './audio.js';

const WIDTH = 1280;
const HEIGHT = 800;
const BEST_KEY = 'gloaming-deck-best-v1';

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const ctx = canvas.getContext('2d');
const audio = createTableAudio();

function createRandom(startSeed) {
  let state = startSeed >>> 0 || 1;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const random = createRandom(seed);
const pick = (list) => list[Math.floor(random() * list.length)];
function shuffled(list) {
  const copy = [...list];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

const run = {
  screen: 'title', // title | map | battle | reward | shop | rest | victory | defeat
  hp: 70,
  maxHp: 70,
  gold: 60,
  deck: starterDeck(),
  relics: [],
  map: [],
  position: null, // node id
  available: [],
  visited: new Set(),
  battlesWon: 0,
  cardsAdded: 0,
  turnsPlayed: 0,
  startedAt: null,
  battle: null,
  reward: null,
  shop: null,
  restMode: null, // null | upgrade
  shopMode: null, // null | remove
  showDeck: false,
  message: '',
  messageUntil: 0,
  best: readBest(),
};

let clickables = [];

function readBest() {
  try {
    const raw = window.localStorage.getItem(BEST_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function announce(text) {
  status.textContent = text;
}

function say(text, seconds = 2.8) {
  run.message = text;
  run.messageUntil = performance.now() / 1000 + seconds;
}

function hasRelic(id) {
  return run.relics.some((relic) => relic.id === id);
}

// --------------------------------------------------------------------- map

const NODE_LABELS = {
  battle: { icon: '⚔', name: 'Battle' },
  elite: { icon: '♜', name: 'Elite' },
  rest: { icon: '☾', name: 'Rest' },
  shop: { icon: '⚖', name: 'Shop' },
  boss: { icon: '♛', name: 'The Pale Archivist' },
};

function generateMap() {
  const columns = [
    ['battle', 'battle', 'battle'],
    ['battle', 'rest', 'battle'],
    ['shop', 'battle', 'battle'],
    ['elite', 'battle', 'rest'],
    ['battle', 'shop', 'battle'],
    ['rest', 'elite', 'battle'],
    ['boss'],
  ];
  const nodes = [];
  columns.forEach((types, col) => {
    types.forEach((type, lane) => {
      nodes.push({
        id: `${col}-${lane}`,
        col,
        lane: types.length === 1 ? 1 : lane,
        type,
        x: 150 + col * 162,
        y: types.length === 1 ? 430 : 250 + lane * 180,
        edges: [],
      });
    });
  });
  for (const node of nodes) {
    if (node.col >= columns.length - 1) continue;
    const next = nodes.filter((other) => other.col === node.col + 1);
    for (const other of next) {
      if (Math.abs(other.lane - node.lane) <= 1) node.edges.push(other.id);
    }
    if (node.edges.length === 0) node.edges.push(next[0].id);
  }
  return nodes;
}

function nodeById(id) {
  return run.map.find((node) => node.id === id);
}

function startRun() {
  run.hp = run.maxHp;
  run.gold = 60;
  run.deck = starterDeck();
  run.relics = [];
  run.map = generateMap();
  run.position = null;
  run.available = run.map.filter((node) => node.col === 0).map((node) => node.id);
  run.visited = new Set();
  run.battlesWon = 0;
  run.cardsAdded = 0;
  run.turnsPlayed = 0;
  run.startedAt = performance.now();
  run.battle = null;
  run.screen = 'map';
  say('Choose a room. The Archivist waits at the far end.', 3.4);
  announce('Run started. Choose a room on the map.');
}

function enterNode(node) {
  run.position = node.id;
  run.visited.add(node.id);
  run.available = [...node.edges];
  if (node.type === 'battle' || node.type === 'elite' || node.type === 'boss') {
    startBattle(node);
  } else if (node.type === 'shop') {
    run.shop = {
      cards: shuffled(REWARD_POOL).slice(0, 3).map((id) => ({
        card: { id, plus: false },
        price: 45 + Math.floor(random() * 35),
        sold: false,
      })),
      healed: false,
      removed: false,
    };
    run.shopMode = null;
    run.screen = 'shop';
    announce('Shop. Buy cards, heal, or remove a card.');
  } else if (node.type === 'rest') {
    run.restMode = null;
    run.screen = 'rest';
    announce('Rest site. Heal, or upgrade a card.');
  }
}

function leaveRoom() {
  run.battle = null;
  run.reward = null;
  run.shop = null;
  run.screen = 'map';
}

// ------------------------------------------------------------------ battle

function makeEnemy(kind, depth) {
  const def = ENEMIES[kind];
  const hp = def.hp[0] + Math.floor(random() * (def.hp[1] - def.hp[0] + 1)) + depth * 3;
  return {
    kind,
    name: def.name,
    color: def.color,
    shape: def.shape,
    hp,
    maxHp: hp,
    block: 0,
    burn: 0,
    weaken: 0,
    expose: 0,
    strength: 0,
    intentIndex: Math.floor(random() * def.intents.length),
    flash: 0,
  };
}

function startBattle(node) {
  const depth = node.col;
  let kinds;
  if (node.type === 'boss') kinds = ['archivist'];
  else if (node.type === 'elite') kinds = [pick(['postbox', 'kettle']), pick(['moth', 'umbrella'])];
  else if (depth === 0) kinds = [pick(['moth', 'umbrella'])];
  else if (depth <= 2) kinds = shuffled(['moth', 'kettle', 'umbrella']).slice(0, 2);
  else kinds = shuffled(['moth', 'kettle', 'umbrella', 'postbox']).slice(0, random() < 0.45 ? 3 : 2);

  run.battle = {
    node,
    enemies: kinds.map((kind) => makeEnemy(kind, depth)),
    drawPile: shuffled(run.deck),
    hand: [],
    discardPile: [],
    exhaustPile: [],
    energy: 3,
    maxEnergy: 3,
    block: hasRelic('thimble') ? 6 : 0,
    strength: 0,
    weak: 0,
    turn: 1,
    selected: -1,
    log: [`${kinds.map((k) => ENEMIES[k].name).join(' and ')} block${kinds.length > 1 ? '' : 's'} the way.`],
  };
  drawCards(5 + (hasRelic('ribbon') ? 1 : 0));
  run.screen = 'battle';
  announce(`Battle. ${run.battle.enemies.map((e) => e.name).join(', ')}. Your turn, 3 energy.`);
}

function drawCards(count) {
  const battle = run.battle;
  for (let i = 0; i < count; i += 1) {
    if (battle.hand.length >= 10) return;
    if (battle.drawPile.length === 0) {
      if (battle.discardPile.length === 0) return;
      battle.drawPile = shuffled(battle.discardPile);
      battle.discardPile = [];
      battle.log.push('Discard shuffled back into the deck.');
    }
    battle.hand.push(battle.drawPile.pop());
    audio.drawCard();
  }
}

function intentOf(enemy) {
  return ENEMIES[enemy.kind].intents[enemy.intentIndex % ENEMIES[enemy.kind].intents.length];
}

function intentText(enemy) {
  const intent = intentOf(enemy);
  if (intent.type === 'attack') {
    let amount = intent.amount + enemy.strength;
    if (enemy.weaken > 0) amount = Math.floor(amount * 0.75);
    return `⚔ ${amount}${intent.hits ? `×${intent.hits}` : ''}`;
  }
  if (intent.type === 'defend') return `⛨ ${intent.amount}`;
  if (intent.type === 'buff') return `▲ +${intent.amount} str`;
  if (intent.type === 'weaken') return '☂ weaken you';
  return intent.type;
}

function damageEnemy(enemy, base) {
  const battle = run.battle;
  let amount = base + battle.strength;
  if (battle.weak > 0) amount = Math.floor(amount * 0.75);
  if (enemy.expose > 0) amount = Math.floor(amount * 1.5);
  const blocked = Math.min(enemy.block, amount);
  enemy.block -= blocked;
  const dealt = amount - blocked;
  enemy.hp -= dealt;
  enemy.flash = 1;
  audio.hit();
  return dealt;
}

function playCard(index, targetEnemy = null) {
  const battle = run.battle;
  const card = battle.hand[index];
  if (!card) return;
  const view = cardView(card);
  if (view.cost > battle.energy) {
    say('Not enough energy for that card.', 1.8);
    return;
  }
  if (view.target && !targetEnemy) {
    battle.selected = battle.selected === index ? -1 : index;
    if (battle.selected >= 0) say(`${view.name} chosen — now click an enemy.`, 2.2);
    audio.click();
    return;
  }
  battle.energy -= view.cost;
  battle.hand.splice(index, 1);
  battle.selected = -1;
  const effect = view.effect;
  const notes = [];

  if (effect.damage) {
    const hits = effect.hits ?? 1;
    const targets = effect.allEnemies ? battle.enemies.filter((e) => e.hp > 0) : [targetEnemy];
    for (const enemy of targets) {
      let total = 0;
      for (let hit = 0; hit < hits; hit += 1) total += damageEnemy(enemy, effect.damage);
      notes.push(`${total} to ${enemy.name}`);
    }
  }
  if (effect.burn && targetEnemy) {
    targetEnemy.burn += effect.burn;
    notes.push(`${effect.burn} burn`);
  }
  if (effect.weaken && targetEnemy) {
    targetEnemy.weaken += effect.weaken;
    notes.push(`${effect.weaken} weaken`);
  }
  if (effect.expose && targetEnemy) {
    targetEnemy.expose += effect.expose;
    notes.push(`${effect.expose} expose`);
  }
  if (effect.block) {
    battle.block += effect.block;
    notes.push(`+${effect.block} block`);
    audio.block();
  }
  if (effect.mirrorBlock) {
    const gained = Math.min(effect.mirrorBlock, run.maxHp - run.hp);
    battle.block += gained;
    notes.push(`+${gained} block`);
    audio.block();
  }
  if (effect.strength) {
    battle.strength += effect.strength;
    notes.push(`+${effect.strength} strength`);
  }
  if (effect.energy) {
    battle.energy += effect.energy;
    notes.push(`+${effect.energy} energy`);
  }
  if (effect.heal) {
    run.hp = Math.min(run.maxHp, run.hp + effect.heal);
    notes.push(`healed ${effect.heal}`);
  }
  if (effect.draw) drawCards(effect.draw);

  audio.playCard();
  battle.log.push(`${view.name}: ${notes.join(', ') || 'played'}.`);
  if (effect.exhaust) battle.exhaustPile.push(card);
  else battle.discardPile.push(card);

  battle.enemies = battle.enemies.filter((enemy) => enemy.hp > 0);
  if (battle.enemies.length === 0) winBattle();
}

function endTurn() {
  const battle = run.battle;
  if (!battle || run.screen !== 'battle') return;
  battle.discardPile.push(...battle.hand);
  battle.hand = [];
  battle.selected = -1;
  run.turnsPlayed += 1;

  // Enemies act on their telegraphed intents. Burn ticks first.
  for (const enemy of [...battle.enemies]) {
    if (enemy.burn > 0) {
      enemy.hp -= enemy.burn;
      battle.log.push(`${enemy.name} burns for ${enemy.burn}.`);
      enemy.burn = Math.max(0, enemy.burn - 1);
      if (enemy.hp <= 0) continue;
    }
    const intent = intentOf(enemy);
    enemy.intentIndex += 1;
    if (intent.type === 'attack') {
      let amount = intent.amount + enemy.strength;
      if (enemy.weaken > 0) amount = Math.floor(amount * 0.75);
      const hits = intent.hits ?? 1;
      for (let hit = 0; hit < hits; hit += 1) {
        const blocked = Math.min(battle.block, amount);
        battle.block -= blocked;
        const dealt = amount - blocked;
        run.hp -= dealt;
        if (dealt > 0) audio.hurt();
        battle.log.push(`${enemy.name} hits you for ${dealt}${blocked ? ` (${blocked} blocked)` : ''}.`);
      }
    } else if (intent.type === 'defend') {
      enemy.block += intent.amount;
      battle.log.push(`${enemy.name} gains ${intent.amount} block.`);
    } else if (intent.type === 'buff') {
      enemy.strength += intent.amount;
      battle.log.push(`${enemy.name} grows stronger (+${intent.amount}).`);
    } else if (intent.type === 'weaken') {
      battle.weak += intent.amount;
      battle.log.push(`${enemy.name} dampens your wings (weaken).`);
    }
    if (enemy.weaken > 0) enemy.weaken -= 1;
    if (enemy.expose > 0) enemy.expose -= 1;
  }
  battle.enemies = battle.enemies.filter((enemy) => enemy.hp > 0);

  if (run.hp <= 0) {
    run.hp = 0;
    run.screen = 'defeat';
    audio.lose();
    recordBest(false);
    announce('Defeat. The run ends here.');
    return;
  }
  if (battle.enemies.length === 0) {
    winBattle();
    return;
  }

  battle.turn += 1;
  battle.block = 0;
  battle.energy = battle.maxEnergy;
  if (battle.weak > 0) battle.weak -= 1;
  drawCards(5);
  announce(`Turn ${battle.turn}. ${run.hp} HP, ${battle.energy} energy.`);
}

function winBattle() {
  const battle = run.battle;
  run.battlesWon += 1;
  if (hasRelic('candle')) run.hp = Math.min(run.maxHp, run.hp + 4);
  audio.win();
  if (battle.node.type === 'boss') {
    run.screen = 'victory';
    recordBest(true);
    announce('Victory. The last letter is delivered.');
    return;
  }
  let gold = 18 + battle.node.col * 6 + Math.floor(random() * 14);
  if (battle.node.type === 'elite') gold += 35;
  if (hasRelic('stamp')) gold = Math.round(gold * 1.3);
  run.gold += gold;
  const relic =
    battle.node.type === 'elite'
      ? pick(RELICS.filter((candidate) => !hasRelic(candidate.id))) ?? null
      : null;
  if (relic) run.relics.push(relic);
  run.reward = {
    gold,
    relic,
    choices: shuffled(REWARD_POOL).slice(0, 3).map((id) => ({ id, plus: false })),
  };
  run.screen = 'reward';
  announce(`Battle won. ${gold} gold. Choose a card to add to your deck.`);
}

function recordBest(won) {
  const record = { won, battles: run.battlesWon, deckSize: run.deck.length };
  if (!run.best || (won && !run.best.won) || record.battles > run.best.battles) {
    run.best = record;
    try {
      window.localStorage.setItem(BEST_KEY, JSON.stringify(record));
    } catch {
      // Best record lasts this visit only when storage is unavailable.
    }
  }
}

// ------------------------------------------------------------------ render

function fitCanvas() {
  const scale = Math.min(window.innerWidth / WIDTH, window.innerHeight / HEIGHT);
  canvas.width = Math.round(WIDTH * scale * (window.devicePixelRatio || 1));
  canvas.height = Math.round(HEIGHT * scale * (window.devicePixelRatio || 1));
  canvas.style.width = `${Math.round(WIDTH * scale)}px`;
  canvas.style.height = `${Math.round(HEIGHT * scale)}px`;
}

function roundRect(x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function wrapText(text, x, y, maxWidth, lineHeight) {
  const words = text.split(' ');
  let line = '';
  let cursorY = y;
  for (const word of words) {
    const trial = line ? `${line} ${word}` : word;
    if (ctx.measureText(trial).width > maxWidth && line) {
      ctx.fillText(line, x, cursorY);
      line = word;
      cursorY += lineHeight;
    } else {
      line = trial;
    }
  }
  if (line) ctx.fillText(line, x, cursorY);
  return cursorY;
}

function drawBackground() {
  const gradient = ctx.createLinearGradient(0, 0, 0, HEIGHT);
  gradient.addColorStop(0, '#241436');
  gradient.addColorStop(0.5, '#180f2a');
  gradient.addColorStop(1, '#0d0819');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, WIDTH, HEIGHT);
  // Rooftop silhouettes and lit windows along the bottom.
  ctx.fillStyle = '#120b22';
  const roofs = [90, 150, 70, 180, 110, 160, 80, 140, 100, 170, 90, 130];
  roofs.forEach((height, i) => {
    ctx.fillRect(i * 112 - 10, HEIGHT - height, 104, height);
  });
  ctx.fillStyle = 'rgba(255, 196, 96, 0.5)';
  for (let i = 0; i < 70; i += 1) {
    const x = (i * 173) % WIDTH;
    const y = HEIGHT - 30 - ((i * 61) % 130);
    if ((i * 7) % 3 !== 0) ctx.fillRect(x, y, 5, 7);
  }
  // A low dusk moon.
  ctx.fillStyle = '#ffe9a8';
  ctx.shadowColor = '#ffd166';
  ctx.shadowBlur = 34;
  ctx.beginPath();
  ctx.arc(1130, 120, 42, 0, Math.PI * 2);
  ctx.fill();
  ctx.shadowBlur = 0;
}

function drawTopBar() {
  ctx.fillStyle = 'rgba(26, 17, 46, 0.94)';
  roundRect(24, 18, 1232, 64, 14);
  ctx.fill();
  ctx.strokeStyle = 'rgba(201, 168, 255, 0.35)';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.textAlign = 'left';
  ctx.fillStyle = '#ffd166';
  ctx.font = '700 27px Georgia, serif';
  ctx.fillText('THE GLOAMING DECK', 46, 58);
  ctx.font = '700 20px system-ui, sans-serif';
  ctx.fillStyle = '#ff8fa3';
  ctx.fillText(`♥ ${run.hp}/${run.maxHp}`, 430, 58);
  ctx.fillStyle = '#ffd166';
  ctx.fillText(`◉ ${run.gold} gold`, 580, 58);
  ctx.fillStyle = '#cbb8f2';
  ctx.fillText(`Deck ${run.deck.length} cards`, 740, 58);
  if (run.relics.length > 0) {
    ctx.fillStyle = '#57e6c9';
    ctx.font = '600 16px system-ui, sans-serif';
    ctx.fillText(run.relics.map((relic) => relic.name).join(' · '), 920, 58);
  }
  addButton(1150, 28, 84, 44, 'Deck (D)', () => {
    run.showDeck = !run.showDeck;
  });
}

function addButton(x, y, w, h, label, action, options = {}) {
  const enabled = options.enabled !== false;
  ctx.fillStyle = enabled ? options.fill ?? '#3a2c5e' : '#241b38';
  roundRect(x, y, w, h, 12);
  ctx.fill();
  ctx.strokeStyle = enabled ? 'rgba(255, 209, 102, 0.65)' : 'rgba(157, 139, 199, 0.3)';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.fillStyle = enabled ? '#f4efff' : '#7d6ea8';
  ctx.font = `700 ${options.fontSize ?? 19}px system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.fillText(label, x + w / 2, y + h / 2 + 7);
  ctx.textAlign = 'left';
  if (enabled) clickables.push({ x, y, w, h, action });
}

function drawCard(card, x, y, w, h, options = {}) {
  const view = cardView(card);
  const kindColors = { attack: '#8e2f45', skill: '#24506e', power: '#5e3a8e' };
  ctx.save();
  if (options.dim) ctx.globalAlpha = 0.55;
  ctx.fillStyle = '#f7ecd2';
  roundRect(x, y, w, h, 14);
  ctx.fill();
  ctx.strokeStyle = options.selected ? '#57e6c9' : '#8a6a2f';
  ctx.lineWidth = options.selected ? 5 : 2.5;
  ctx.stroke();
  ctx.fillStyle = kindColors[view.kind];
  roundRect(x + 8, y + 8, w - 16, 40, 9);
  ctx.fill();
  ctx.fillStyle = '#fff7dd';
  const nameSize = view.name.length > 13 ? 13 : w > 160 ? 18 : 15;
  ctx.font = `700 ${nameSize}px Georgia, serif`;
  ctx.textAlign = 'center';
  // Shifted right so the cost orb never covers the first letters, and
  // long names shrink so the hand-number badge cannot clip them either.
  ctx.fillText(view.name, x + w / 2 + 10, y + 35);
  // Cost orb
  ctx.fillStyle = '#2ec4b6';
  ctx.shadowColor = '#2ec4b6';
  ctx.shadowBlur = 10;
  ctx.beginPath();
  ctx.arc(x + 24, y + 24, 19, 0, Math.PI * 2);
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.fillStyle = '#083b36';
  ctx.font = '800 22px system-ui, sans-serif';
  ctx.fillText(String(view.cost), x + 24, y + 32);
  // Icon and kind
  ctx.fillStyle = kindColors[view.kind];
  ctx.font = `${Math.round(h * 0.24)}px system-ui, sans-serif`;
  ctx.fillText(view.icon, x + w / 2, y + h * 0.52);
  ctx.font = '700 13px system-ui, sans-serif';
  ctx.fillStyle = '#8a6a2f';
  ctx.fillText(view.kind.toUpperCase() + (view.target ? ' · TARGET' : ''), x + w / 2, y + h * 0.62);
  ctx.fillStyle = '#33261a';
  ctx.font = '600 16px system-ui, sans-serif';
  wrapText(view.text, x + w / 2, y + h * 0.72, w - 26, 20);
  ctx.restore();
  ctx.textAlign = 'left';
}

function drawCrane(x, y, scale, now) {
  ctx.save();
  ctx.translate(x, y + Math.sin(now * 2) * 5);
  ctx.scale(scale, scale);
  ctx.fillStyle = '#f4efff';
  ctx.strokeStyle = '#b78bff';
  ctx.lineWidth = 2;
  // Folded-paper body, neck and wing.
  ctx.beginPath();
  ctx.moveTo(-58, 26);
  ctx.lineTo(8, -14);
  ctx.lineTo(52, 22);
  ctx.lineTo(-6, 40);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(8, -14);
  ctx.lineTo(-30, -66);
  ctx.lineTo(30, -34);
  ctx.closePath();
  ctx.fillStyle = '#e2d4ff';
  ctx.fill();
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(42, 16);
  ctx.lineTo(78, -44);
  ctx.lineTo(86, -30);
  ctx.lineTo(56, 24);
  ctx.closePath();
  ctx.fillStyle = '#f4efff';
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#26202e';
  ctx.beginPath();
  ctx.arc(76, -38, 3.4, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#ffb347';
  ctx.beginPath();
  ctx.moveTo(84, -34);
  ctx.lineTo(104, -28);
  ctx.lineTo(84, -24);
  ctx.closePath();
  ctx.fill();
  // The letter it refuses to drop.
  ctx.fillStyle = '#ffd166';
  ctx.fillRect(-24, 30, 40, 26);
  ctx.strokeStyle = '#8a6a2f';
  ctx.strokeRect(-24, 30, 40, 26);
  ctx.restore();
}

function drawEnemy(enemy, x, y, scale, now) {
  ctx.save();
  ctx.translate(x, y + Math.sin(now * 2.4 + x) * 4);
  ctx.scale(scale, scale);
  if (enemy.flash > 0) {
    ctx.shadowColor = '#ffffff';
    ctx.shadowBlur = 26 * enemy.flash;
  }
  ctx.fillStyle = enemy.color;
  if (enemy.shape === 'moth') {
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.ellipse(side * 46, -16, 48, 26, side * 0.55, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.beginPath();
    ctx.ellipse(0, 8, 24, 42, 0, 0, Math.PI * 2);
    ctx.fill();
  } else if (enemy.shape === 'kettle') {
    ctx.beginPath();
    ctx.ellipse(0, 18, 54, 44, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillRect(-16, -42, 32, 22);
    ctx.beginPath();
    ctx.moveTo(48, 0);
    ctx.lineTo(84, -26);
    ctx.lineTo(58, 26);
    ctx.closePath();
    ctx.fill();
  } else if (enemy.shape === 'umbrella') {
    ctx.beginPath();
    ctx.arc(0, 8, 72, Math.PI, 0);
    ctx.quadraticCurveTo(36, -18, 0, 8);
    ctx.quadraticCurveTo(-36, -18, -72, 8);
    ctx.fill();
    ctx.strokeStyle = enemy.color;
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.moveTo(0, 8);
    ctx.lineTo(0, 58);
    ctx.stroke();
  } else if (enemy.shape === 'postbox') {
    roundRect(-46, -56, 92, 116, 18);
    ctx.fill();
    ctx.fillStyle = '#2b0f14';
    roundRect(-30, -34, 60, 12, 6);
    ctx.fill();
  } else {
    // The Pale Archivist: a tall robed figure with a ledger.
    ctx.beginPath();
    ctx.moveTo(0, -92);
    ctx.quadraticCurveTo(52, -50, 46, 66);
    ctx.lineTo(-46, 66);
    ctx.quadraticCurveTo(-52, -50, 0, -92);
    ctx.fill();
    ctx.fillStyle = '#241436';
    ctx.beginPath();
    ctx.arc(0, -58, 24, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffd166';
    ctx.fillRect(-30, 6, 60, 44);
  }
  ctx.shadowBlur = 0;
  // Eyes
  ctx.fillStyle = '#1c1230';
  for (const offset of [-16, 16]) {
    ctx.beginPath();
    ctx.arc(offset, enemy.shape === 'archivist' ? -58 : -8, 5.5, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawMap() {
  ctx.fillStyle = '#f4efff';
  ctx.font = '700 34px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.fillText('THE DUSK ROUTE', WIDTH / 2, 150);
  ctx.font = '18px Georgia, serif';
  ctx.fillStyle = '#cbb8f2';
  ctx.fillText('Pick a glowing room. Every road ends at the Archivist.', WIDTH / 2, 182);
  ctx.textAlign = 'left';

  for (const node of run.map) {
    for (const edgeId of node.edges) {
      const other = nodeById(edgeId);
      const taken = run.visited.has(node.id) && run.visited.has(other.id);
      ctx.strokeStyle = taken ? 'rgba(255, 209, 102, 0.9)' : 'rgba(157, 139, 199, 0.4)';
      ctx.lineWidth = taken ? 4 : 2.5;
      ctx.setLineDash(taken ? [] : [7, 8]);
      ctx.beginPath();
      ctx.moveTo(node.x, node.y);
      ctx.lineTo(other.x, other.y);
      ctx.stroke();
      ctx.setLineDash([]);
    }
  }
  const now = performance.now() / 1000;
  for (const node of run.map) {
    const isAvailable = run.available.includes(node.id);
    const isVisited = run.visited.has(node.id);
    const radius = node.type === 'boss' ? 52 : 42;
    if (isAvailable) {
      ctx.fillStyle = `rgba(255, 209, 102, ${0.22 + Math.sin(now * 3.4) * 0.1})`;
      ctx.beginPath();
      ctx.arc(node.x, node.y, radius + 16, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = isVisited ? '#5e3a8e' : isAvailable ? '#3a2c5e' : '#201831';
    ctx.beginPath();
    ctx.arc(node.x, node.y, radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = isAvailable ? '#ffd166' : isVisited ? '#b78bff' : '#4a3573';
    ctx.lineWidth = isAvailable ? 4 : 2.5;
    ctx.stroke();
    ctx.fillStyle = isVisited ? '#e2d4ff' : '#f4efff';
    ctx.font = `${node.type === 'boss' ? 42 : 34}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillText(NODE_LABELS[node.type].icon, node.x, node.y + 13);
    ctx.font = '600 15px system-ui, sans-serif';
    ctx.fillStyle = '#cbb8f2';
    ctx.fillText(NODE_LABELS[node.type].name, node.x, node.y + radius + 24);
    ctx.textAlign = 'left';
    if (isAvailable) {
      clickables.push({
        x: node.x - radius,
        y: node.y - radius,
        w: radius * 2,
        h: radius * 2,
        action: () => enterNode(node),
      });
    }
  }
  if (run.position) {
    const here = nodeById(run.position);
    drawCrane(here.x - 6, here.y - 86, 0.55, now);
  } else {
    drawCrane(92, 430, 0.7, now);
  }
}

function drawBattle() {
  const battle = run.battle;
  const now = performance.now() / 1000;

  // Player
  drawCrane(215, 360, 1.55, now);
  ctx.fillStyle = '#f4efff';
  ctx.font = '700 22px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.fillText('You, the courier', 215, 482);
  drawHealthBar(115, 494, 200, run.hp, run.maxHp, '#ff8fa3');
  ctx.font = '700 18px system-ui, sans-serif';
  ctx.fillStyle = '#9fd8ff';
  const playerBadges = [];
  if (battle.block > 0) playerBadges.push(`⛨ ${battle.block} block`);
  if (battle.strength > 0) playerBadges.push(`▲ ${battle.strength} strength`);
  if (battle.weak > 0) playerBadges.push(`☂ weak ${battle.weak}`);
  ctx.fillText(playerBadges.join('   '), 215, 546);
  ctx.textAlign = 'left';

  // Enemies with intents
  const count = battle.enemies.length;
  battle.enemies.forEach((enemy, i) => {
    const x = count === 1 ? 880 : 700 + i * (360 / Math.max(1, count - 1)) - (count === 2 ? 0 : 0);
    const y = 330;
    const scale = enemy.shape === 'archivist' ? 1.5 : count === 3 ? 1.05 : 1.25;
    // Intent bubble
    ctx.fillStyle = 'rgba(20, 12, 38, 0.94)';
    roundRect(x - 82, 150, 164, 48, 24);
    ctx.fill();
    ctx.strokeStyle = '#ff8fa3';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = '#ffe3e9';
    ctx.font = '800 23px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(intentText(enemy), x, 183);
    ctx.font = '600 14px system-ui, sans-serif';
    ctx.fillStyle = '#cbb8f2';
    ctx.fillText('next move', x, 216);
    drawEnemy(enemy, x, y, scale, now);
    ctx.fillStyle = '#f4efff';
    ctx.font = '700 21px Georgia, serif';
    ctx.fillText(enemy.name, x, 478);
    drawHealthBar(x - 95, 490, 190, Math.max(0, enemy.hp), enemy.maxHp, '#ff6b6b');
    const badges = [];
    if (enemy.block > 0) badges.push(`⛨ ${enemy.block}`);
    if (enemy.burn > 0) badges.push(`♨ burn ${enemy.burn}`);
    if (enemy.weaken > 0) badges.push(`☂ weak ${enemy.weaken}`);
    if (enemy.expose > 0) badges.push(`☀ exposed ${enemy.expose}`);
    if (enemy.strength > 0) badges.push(`▲ +${enemy.strength}`);
    ctx.font = '700 16px system-ui, sans-serif';
    ctx.fillStyle = '#ffd166';
    ctx.fillText(badges.join('   '), x, 548);
    ctx.textAlign = 'left';
    clickables.push({
      x: x - 95,
      y: 205,
      w: 190,
      h: 290,
      action: () => {
        if (battle.selected >= 0) playCard(battle.selected, enemy);
        else say(`${enemy.name} intends: ${intentText(enemy)}. Select a targeted card first.`, 2.4);
      },
    });
  });

  // Battle log
  ctx.fillStyle = 'rgba(20, 12, 38, 0.8)';
  roundRect(36, 104, 356, 100, 12);
  ctx.fill();
  ctx.fillStyle = '#cbb8f2';
  ctx.font = '15px system-ui, sans-serif';
  battle.log.slice(-4).forEach((line, i) => {
    ctx.fillText(line.length > 44 ? `${line.slice(0, 43)}…` : line, 52, 132 + i * 22);
  });

  // Energy orb and piles
  ctx.fillStyle = '#2ec4b6';
  ctx.shadowColor = '#2ec4b6';
  ctx.shadowBlur = 18;
  ctx.beginPath();
  ctx.arc(86, 650, 46, 0, Math.PI * 2);
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.fillStyle = '#083b36';
  ctx.font = '800 34px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(`${battle.energy}/${battle.maxEnergy}`, 86, 662);
  ctx.fillStyle = '#cbb8f2';
  ctx.font = '700 15px system-ui, sans-serif';
  ctx.fillText('ENERGY', 86, 724);
  ctx.fillText(`Draw ${battle.drawPile.length}`, 86, 752);
  ctx.fillText(`Discard ${battle.discardPile.length}`, 1186, 724);
  ctx.fillText(`Exhaust ${battle.exhaustPile.length}`, 1186, 752);
  ctx.fillText(`Turn ${battle.turn}`, 1186, 640);
  ctx.textAlign = 'left';

  addButton(1086, 650, 168, 56, 'End Turn (E)', endTurn, { fill: '#8e2f45' });

  // Hand
  const hand = battle.hand;
  const cardW = hand.length > 6 ? 138 : 156;
  const cardH = 218;
  const gap = hand.length > 6 ? 8 : 14;
  const totalW = hand.length * cardW + Math.max(0, hand.length - 1) * gap;
  const startX = (WIDTH - totalW) / 2;
  hand.forEach((card, i) => {
    const view = cardView(card);
    const x = startX + i * (cardW + gap);
    const y = HEIGHT - cardH - 18 - (battle.selected === i ? 26 : 0);
    drawCard(card, x, y, cardW, cardH, {
      selected: battle.selected === i,
      dim: view.cost > battle.energy,
    });
    ctx.fillStyle = 'rgba(20, 12, 38, 0.85)';
    ctx.beginPath();
    ctx.arc(x + cardW - 18, y + 20, 14, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffd166';
    ctx.font = '800 16px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(String(i + 1), x + cardW - 18, y + 26);
    ctx.textAlign = 'left';
    clickables.push({ x, y, w: cardW, h: cardH, action: () => playCard(i) });
  });
  // The selected card lifts out of the hand and the toast names the next
  // step, so no extra hint line has to fight the cards for space.
}

function drawHealthBar(x, y, w, hp, maxHp, color) {
  ctx.fillStyle = 'rgba(10, 6, 22, 0.85)';
  roundRect(x, y, w, 24, 12);
  ctx.fill();
  ctx.fillStyle = color;
  const filled = Math.max(0, Math.min(1, hp / maxHp)) * (w - 6);
  if (filled > 4) {
    roundRect(x + 3, y + 3, filled, 18, 9);
    ctx.fill();
  }
  ctx.fillStyle = '#ffffff';
  ctx.font = '800 16px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(`${hp} / ${maxHp}`, x + w / 2, y + 18);
  ctx.textAlign = 'left';
}

function drawReward() {
  const reward = run.reward;
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffd166';
  ctx.font = '700 44px Georgia, serif';
  ctx.fillText('BATTLE WON', WIDTH / 2, 170);
  ctx.fillStyle = '#f4efff';
  ctx.font = '22px Georgia, serif';
  ctx.fillText(`+${reward.gold} gold${reward.relic ? ` · Relic: ${reward.relic.name} — ${reward.relic.text}` : ''}`, WIDTH / 2, 212);
  ctx.fillStyle = '#cbb8f2';
  ctx.font = '19px system-ui, sans-serif';
  ctx.fillText('Add one card to your deck, or skip to keep it lean.', WIDTH / 2, 250);
  ctx.textAlign = 'left';
  reward.choices.forEach((card, i) => {
    const x = 300 + i * 245;
    drawCard(card, x, 300, 205, 290);
    clickables.push({
      x,
      y: 300,
      w: 205,
      h: 290,
      action: () => {
        run.deck.push(card);
        run.cardsAdded += 1;
        say(`${CARDS[card.id].name} added to your deck.`, 2.4);
        leaveRoom();
      },
    });
  });
  addButton(565, 640, 150, 54, 'Skip card', leaveRoom);
}

function drawShop() {
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffd166';
  ctx.font = '700 42px Georgia, serif';
  ctx.fillText('THE NIGHT MARKET', WIDTH / 2, 158);
  ctx.fillStyle = '#cbb8f2';
  ctx.font = '19px system-ui, sans-serif';
  ctx.fillText(
    run.shopMode === 'remove' ? 'Choose a card to remove from your deck.' : 'Cards, cures and quiet removals. No refunds, some questions.',
    WIDTH / 2,
    194,
  );
  ctx.textAlign = 'left';
  if (run.shopMode === 'remove') {
    drawDeckGrid((card, index) => {
      run.deck.splice(index, 1);
      run.shop.removed = true;
      run.shopMode = null;
      say(`${CARDS[card.id].name} removed from your deck.`, 2.4);
    });
    addButton(565, 716, 150, 50, 'Back', () => {
      run.shopMode = null;
    });
    return;
  }
  run.shop.cards.forEach((offer, i) => {
    const x = 270 + i * 260;
    drawCard(offer.card, x, 240, 200, 282, { dim: offer.sold });
    addButton(
      x + 25,
      545,
      150,
      50,
      offer.sold ? 'Sold' : `Buy · ${offer.price}g`,
      () => {
        if (run.gold < offer.price) {
          say('Not enough gold.', 1.8);
          return;
        }
        run.gold -= offer.price;
        offer.sold = true;
        run.deck.push(offer.card);
        run.cardsAdded += 1;
        audio.coin();
        say(`${CARDS[offer.card.id].name} added to your deck.`, 2.4);
      },
      { enabled: !offer.sold && run.gold >= offer.price },
    );
  });
  addButton(330, 640, 240, 54, run.shop.healed ? 'Healed' : 'Heal 18 HP · 35g', () => {
    if (run.gold < 35) return say('Not enough gold.', 1.8);
    run.gold -= 35;
    run.hp = Math.min(run.maxHp, run.hp + 18);
    run.shop.healed = true;
    audio.coin();
  }, { enabled: !run.shop.healed && run.gold >= 35 });
  addButton(610, 640, 260, 54, run.shop.removed ? 'Card removed' : 'Remove a card · 50g', () => {
    if (run.gold < 50) return say('Not enough gold.', 1.8);
    run.gold -= 50;
    run.shopMode = 'remove';
  }, { enabled: !run.shop.removed && run.gold >= 50 });
  addButton(910, 640, 150, 54, 'Leave', leaveRoom, { fill: '#24506e' });
}

function drawRest() {
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffd166';
  ctx.font = '700 42px Georgia, serif';
  ctx.fillText('A QUIET ROOFTOP', WIDTH / 2, 158);
  ctx.fillStyle = '#cbb8f2';
  ctx.font = '19px system-ui, sans-serif';
  ctx.fillText(
    run.restMode === 'upgrade' ? 'Choose a card to upgrade.' : 'Rest under the moon, or sharpen a card for the road ahead.',
    WIDTH / 2,
    196,
  );
  ctx.textAlign = 'left';
  drawCrane(640, 330, 1.3, performance.now() / 1000);
  if (run.restMode === 'upgrade') {
    drawDeckGrid((card) => {
      card.plus = true;
      say(`${CARDS[card.id].name} upgraded.`, 2.4);
      leaveRoom();
    }, (card) => !card.plus);
    return;
  }
  const healAmount = Math.floor(run.maxHp * 0.3);
  addButton(360, 520, 260, 64, `Rest · heal ${healAmount} HP`, () => {
    run.hp = Math.min(run.maxHp, run.hp + healAmount);
    say(`Rested. +${healAmount} HP.`, 2.4);
    leaveRoom();
  });
  addButton(660, 520, 260, 64, 'Upgrade a card', () => {
    run.restMode = 'upgrade';
  }, { fill: '#5e3a8e' });
}

function drawDeckGrid(onPick, filter = () => true) {
  const entries = run.deck.map((card, index) => ({ card, index })).filter(({ card }) => filter(card));
  const perRow = 7;
  const cardW = 150;
  const cardH = 210;
  entries.slice(0, 14).forEach(({ card, index }, i) => {
    const x = 110 + (i % perRow) * 158;
    const y = 232 + Math.floor(i / perRow) * 228;
    drawCard(card, x, y, cardW, cardH);
    clickables.push({ x, y, w: cardW, h: cardH, action: () => onPick(card, index) });
  });
  if (entries.length === 0) {
    ctx.fillStyle = '#cbb8f2';
    ctx.font = '20px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('No eligible cards.', WIDTH / 2, 420);
    ctx.textAlign = 'left';
  }
}

function drawDeckOverlay() {
  ctx.fillStyle = 'rgba(8, 5, 18, 0.88)';
  ctx.fillRect(0, 0, WIDTH, HEIGHT);
  ctx.fillStyle = '#ffd166';
  ctx.font = '700 36px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.fillText(`YOUR DECK · ${run.deck.length} CARDS`, WIDTH / 2, 120);
  ctx.textAlign = 'left';
  const counts = new Map();
  for (const card of run.deck) {
    const key = `${card.id}${card.plus ? '+' : ''}`;
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  const unique = [...counts.entries()];
  unique.slice(0, 14).forEach(([key, count], i) => {
    const plus = key.endsWith('+');
    const id = plus ? key.slice(0, -1) : key;
    const x = 110 + (i % 7) * 158;
    const y = 160 + Math.floor(i / 7) * 248;
    drawCard({ id, plus }, x, y, 150, 210);
    ctx.fillStyle = '#ffd166';
    ctx.font = '800 20px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(`×${count}`, x + 75, y + 238);
    ctx.textAlign = 'left';
  });
  addButton(565, 716, 150, 50, 'Close (D)', () => {
    run.showDeck = false;
  });
}

function drawPanel(title, lines, footer) {
  ctx.fillStyle = 'rgba(8, 5, 18, 0.62)';
  ctx.fillRect(0, 0, WIDTH, HEIGHT);
  ctx.fillStyle = 'rgba(30, 20, 54, 0.97)';
  roundRect(275, 130, 730, 510, 24);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 209, 102, 0.65)';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffd166';
  ctx.font = '700 50px Georgia, serif';
  ctx.fillText(title, WIDTH / 2, 222);
  ctx.fillStyle = '#e8ddff';
  ctx.font = '21px Georgia, serif';
  lines.forEach((line, i) => ctx.fillText(line, WIDTH / 2, 292 + i * 37));
  ctx.textAlign = 'left';
  addButton(490, 548, 300, 60, footer, startRun, { fill: '#8e2f45', fontSize: 22 });
}

function draw() {
  clickables = [];
  ctx.setTransform(canvas.width / WIDTH, 0, 0, canvas.height / HEIGHT, 0, 0);
  drawBackground();
  if (run.screen !== 'title') drawTopBar();
  if (run.screen === 'map') drawMap();
  else if (run.screen === 'battle') drawBattle();
  else if (run.screen === 'reward') drawReward();
  else if (run.screen === 'shop') drawShop();
  else if (run.screen === 'rest') drawRest();

  if (run.screen === 'title') {
    drawCrane(640, 300, 1.5, performance.now() / 1000);
    drawPanel(
      'THE GLOAMING DECK',
      [
        'You are a paper-crane courier. One letter remains.',
        'Cross seven columns of rooms: battles, rests, a shop, an elite.',
        'Build your deck card by card. Read every enemy intent.',
        'Spend three energy a turn wisely — block is a decision.',
        'At the end of the route, the Pale Archivist is waiting.',
        run.best
          ? run.best.won
            ? 'Best run: the letter was delivered.'
            : `Best run: ${run.best.battles} battles won.`
          : 'No finished run yet.',
      ],
      'Begin the run',
    );
  } else if (run.screen === 'victory') {
    drawCrane(640, 300, 1.5, performance.now() / 1000);
    drawPanel(
      'THE LETTER ARRIVES',
      [
        'The Archivist folds, politely, into a bookmark.',
        `Battles won ${run.battlesWon} · Turns played ${run.turnsPlayed}`,
        `Deck ${run.deck.length} cards (${run.cardsAdded} added on the road)`,
        `Finished with ${run.hp}/${run.maxHp} HP and ${run.gold} gold`,
        run.relics.length ? `Relics: ${run.relics.map((r) => r.name).join(', ')}` : 'No relics — a lean, honest run.',
      ],
      'Run it again',
    );
  } else if (run.screen === 'defeat') {
    drawPanel(
      'THE LETTER IS LOST',
      [
        'Somewhere below, a kettle is wearing your envelope as a hat.',
        `Battles won ${run.battlesWon} · Turns played ${run.turnsPlayed}`,
        `Your deck reached ${run.deck.length} cards.`,
        'The route reshuffles. The crane refolds.',
      ],
      'Try another run',
    );
  }

  if (run.showDeck) drawDeckOverlay();

  if (run.message && performance.now() / 1000 < run.messageUntil) {
    ctx.fillStyle = 'rgba(16, 10, 30, 0.9)';
    const width = Math.min(860, 44 + run.message.length * 9.4);
    roundRect(WIDTH / 2 - width / 2, 88, width, 40, 12);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 209, 102, 0.55)';
    ctx.stroke();
    ctx.fillStyle = '#ffe9a8';
    ctx.font = '600 18px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(run.message, WIDTH / 2, 114);
    ctx.textAlign = 'left';
  }
}

function frame() {
  requestAnimationFrame(frame);
  if (run.battle) {
    for (const enemy of run.battle.enemies) {
      if (enemy.flash > 0) enemy.flash = Math.max(0, enemy.flash - 0.04);
    }
  }
  draw();
}

// ------------------------------------------------------------------- input

canvas.addEventListener('pointerdown', (event) => {
  audio.unlock();
  const rect = canvas.getBoundingClientRect();
  const px = ((event.clientX - rect.left) / rect.width) * WIDTH;
  const py = ((event.clientY - rect.top) / rect.height) * HEIGHT;
  // Later-drawn regions sit on top, so search in reverse.
  for (let i = clickables.length - 1; i >= 0; i -= 1) {
    const region = clickables[i];
    if (px >= region.x && px <= region.x + region.w && py >= region.y && py <= region.y + region.h) {
      region.action();
      draw();
      return;
    }
  }
});

window.addEventListener('keydown', (event) => {
  audio.unlock();
  if (event.code === 'KeyM') {
    say(audio.toggle() ? 'Sound off.' : 'Sound on.', 1.4);
    return;
  }
  if (event.code === 'KeyD') {
    run.showDeck = !run.showDeck;
    return;
  }
  if (event.code === 'Enter' || event.code === 'Space') {
    if (run.screen === 'title' || run.screen === 'victory' || run.screen === 'defeat') startRun();
    else if (run.screen === 'battle') endTurn();
    event.preventDefault();
    return;
  }
  if (run.screen !== 'battle' || !run.battle) return;
  if (event.code === 'KeyE') endTurn();
  else if (event.code === 'Escape') run.battle.selected = -1;
  else if (/^Digit[1-9]$/.test(event.code)) {
    const index = Number(event.code.slice(5)) - 1;
    if (index < run.battle.hand.length) playCard(index);
  }
});
window.addEventListener('resize', fitCanvas);

// ------------------------------------------------------- screenshot staging

function stageShot(name) {
  if (name === 'start') {
    startRun();
    // Mid-run map: three rooms charted, the next column glowing.
    const path = ['0-1', '1-1', '2-1'];
    for (const id of path) run.visited.add(id);
    run.position = '2-1';
    run.available = [...nodeById('2-1').edges];
    run.hp = 52;
    run.gold = 118;
    run.deck.push({ id: 'ember', plus: false }, { id: 'kite', plus: true });
    run.relics = [RELICS[0]];
    run.screen = 'map';
  } else if (name === 'play') {
    startRun();
    run.hp = 47;
    run.gold = 86;
    run.deck.push({ id: 'ember', plus: false }, { id: 'stormfan', plus: false });
    run.relics = [RELICS[0]];
    const node = nodeById('3-1');
    run.position = node.id;
    run.visited.add(node.id);
    startBattle({ ...node, col: 3 });
    // Stage a readable mid-battle: two foes, intents up, a chosen card.
    run.battle.enemies = [makeEnemy('kettle', 3), makeEnemy('moth', 3)];
    run.battle.enemies[0].hp = 29;
    run.battle.enemies[0].burn = 3;
    run.battle.enemies[0].intentIndex = 0;
    run.battle.enemies[1].hp = 18;
    run.battle.enemies[1].expose = 2;
    run.battle.enemies[1].intentIndex = 1;
    run.battle.hand = [
      { id: 'jab', plus: false },
      { id: 'ember', plus: true },
      { id: 'guard', plus: false },
      { id: 'inkwell', plus: false },
      { id: 'stormfan', plus: false },
    ];
    run.battle.energy = 3;
    run.battle.block = 6;
    run.battle.turn = 3;
    run.battle.selected = 1;
    say('Ember Note+ chosen — now click an enemy.', 60);
    run.battle.log = [
      'Ember Note: 5 to Sour Kettle, 5 burn.',
      'Sour Kettle hits you for 3 (6 blocked).',
      'Turn 3 — the moth is exposed.',
    ];
    run.screen = 'battle';
  } else if (name === 'end') {
    startRun();
    run.hp = 31;
    run.gold = 142;
    run.battlesWon = 7;
    run.turnsPlayed = 34;
    run.cardsAdded = 6;
    run.deck.push(
      { id: 'ember', plus: true }, { id: 'stormfan', plus: false },
      { id: 'whetstone', plus: false }, { id: 'avalanche', plus: false },
      { id: 'kite', plus: true }, { id: 'needle', plus: false },
    );
    run.relics = [RELICS[0], RELICS[3]];
    run.message = '';
    run.screen = 'victory';
  }
  let painted = 0;
  const paint = () => {
    draw();
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  };
  requestAnimationFrame(paint);
}

fitCanvas();
run.map = generateMap();
if (shot) {
  stageShot(shot);
} else {
  announce('The Gloaming Deck. Press Enter to begin a run.');
  requestAnimationFrame(frame);
}

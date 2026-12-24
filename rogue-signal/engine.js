/* ============================================
   Rogue Signal — Game Engine
   State machine, combat, map generation, deck
   ============================================ */

/* global RSData, window */

window.RSEngine = (() => {
  'use strict';

  const { STARTER_CARDS, REWARD_POOL, ENEMIES, BOSSES, EVENTS, SECTOR_NAMES, NODE_TYPES } = RSData;

  const RUN_SAVE_KEY = 'arcade.rogue-signal.run-save';
  const CAREER_KEY = 'arcade.rogue-signal.career';
  const ACTIVE_RUN_SCREENS = new Set(['map', 'combat', 'reward', 'shop', 'event']);
  const TOTAL_UNIQUE_CARDS = new Set([...STARTER_CARDS, ...REWARD_POOL].map(c => c.id)).size;

  // ─── Game State ─────────────────────────────────────────────────
  let state = {};

  function newGame() {
    state = {
      // Meta
      screen: 'title', // title | map | combat | reward | shop | event | gameover | victory
      sector: 0,       // 0-based sector index
      nodesCleared: 0,
      totalCreditsEarned: 0,

      // Probe
      hp: 50,
      maxHp: 50,
      block: 0,
      credits: 0,

      // Deck
      deck: STARTER_CARDS.map(c => ({ ...c, uid: uid() })),
      drawPile: [],
      hand: [],
      discardPile: [],

      // Combat
      energy: 0,
      maxEnergy: 3,
      pendingEnergyDrain: 0,
      energyDrainedThisTurn: 0,
      enemies: [],
      turnNumber: 0,
      cardsPlayedThisTurn: 0,
      combatReward: null,

      // Transient screen payloads (persisted across reload)
      rewardChoices: null,
      currentShopData: null,
      currentEvent: null,
      eventResultText: null,
      selectedEnemyUid: null,

      // Map
      maps: [],       // one per sector
      currentMap: null,
      currentNode: null,
      visitedNodes: new Set(),
    };

    // Generate maps for all 3 sectors
    for (let i = 0; i < 3; i++) {
      state.maps.push(generateMap(i));
    }
    state.currentMap = state.maps[0];

    STARTER_CARDS.forEach(c => recordCardDiscovered(c.id));

    return state;
  }

  // ─── UID Generator ──────────────────────────────────────────────
  let _uid = 0;
  function uid() { return 'c' + (++_uid) + '_' + Math.random().toString(36).slice(2, 6); }

  function syncUidCounter(savedState) {
    let maxSeen = _uid;
    const scanUid = val => {
      if (typeof val !== 'string') return;
      const m = /^c(\d+)_/.exec(val);
      if (m) {
        const num = Number(m[1]);
        if (num > maxSeen) maxSeen = num;
      }
    };
    const scanArr = arr => {
      if (!Array.isArray(arr)) return;
      arr.forEach(item => item && scanUid(item.uid));
    };
    scanArr(savedState.deck);
    scanArr(savedState.drawPile);
    scanArr(savedState.hand);
    scanArr(savedState.discardPile);
    scanArr(savedState.enemies);
    scanArr(savedState.rewardChoices);
    if (savedState.currentShopData && Array.isArray(savedState.currentShopData.cards)) {
      scanArr(savedState.currentShopData.cards);
    }
    _uid = maxSeen;
  }

  // ─── Map Generation ─────────────────────────────────────────────
  function generateMap(sectorIndex) {
    const layers = 6; // start + 4 middle + boss
    const nodesPerLayer = [1, 3, 3, 3, 2, 1]; // widths
    const map = { sector: sectorIndex, name: SECTOR_NAMES[sectorIndex], layers: [] };

    for (let layer = 0; layer < layers; layer++) {
      const count = nodesPerLayer[layer];
      const nodes = [];

      for (let i = 0; i < count; i++) {
        let type;
        if (layer === 0) {
          type = NODE_TYPES.START;
        } else if (layer === layers - 1) {
          type = NODE_TYPES.BOSS;
        } else {
          type = pickNodeType(layer, sectorIndex);
        }

        nodes.push({
          id: `s${sectorIndex}_l${layer}_n${i}`,
          layer,
          index: i,
          type,
          connections: [], // indices in next layer this node connects to
          visited: false,
          available: layer === 0, // start nodes are immediately available
        });
      }

      map.layers.push(nodes);
    }

    // Generate connections — each node connects to 1-2 nodes in next layer
    for (let layer = 0; layer < layers - 1; layer++) {
      const current = map.layers[layer];
      const next = map.layers[layer + 1];

      // Ensure every next-layer node has at least one connection from previous
      const connectedNext = new Set();

      for (let i = 0; i < current.length; i++) {
        const node = current[i];
        // Connect to closest node(s) in next layer
        const ratio = next.length > 1 ? i / Math.max(current.length - 1, 1) : 0.5;
        const targetIdx = Math.round(ratio * (next.length - 1));

        node.connections.push(targetIdx);
        connectedNext.add(targetIdx);

        // Possibly add a second connection for branching
        if (next.length > 1 && Math.random() < 0.5) {
          const alt = Math.random() < 0.5 ? targetIdx - 1 : targetIdx + 1;
          if (alt >= 0 && alt < next.length && alt !== targetIdx) {
            node.connections.push(alt);
            connectedNext.add(alt);
          }
        }
      }

      // Ensure connectivity: any next-layer node without an incoming edge gets one
      for (let j = 0; j < next.length; j++) {
        if (!connectedNext.has(j)) {
          // Connect from closest current-layer node
          const ratio = next.length > 1 ? j / (next.length - 1) : 0.5;
          const sourceIdx = Math.min(Math.round(ratio * (current.length - 1)), current.length - 1);
          current[sourceIdx].connections.push(j);
        }
      }

      // Deduplicate connections
      for (const node of current) {
        node.connections = [...new Set(node.connections)].sort((a, b) => a - b);
      }
    }

    return map;
  }

  function pickNodeType(layer, _sector) {
    const roll = Math.random();
    if (roll < 0.1) return NODE_TYPES.ELITE;
    if (roll < 0.25) return NODE_TYPES.EVENT;
    if (roll < 0.35) return NODE_TYPES.SHOP;
    return NODE_TYPES.COMBAT;
  }

  // ─── Map Navigation ────────────────────────────────────────────
  function selectNode(nodeId) {
    const map = state.currentMap;
    let selectedNode = null;

    for (const layer of map.layers) {
      for (const node of layer) {
        if (node.id === nodeId) {
          selectedNode = node;
          break;
        }
      }
      if (selectedNode) break;
    }

    if (!selectedNode || !selectedNode.available || selectedNode.visited) return null;

    state.currentNode = selectedNode;
    selectedNode.visited = true;
    state.visitedNodes.add(nodeId);

    // Mark all nodes on same layer as unavailable (already passed)
    const layer = selectedNode.layer;
    for (const node of map.layers[layer]) {
      node.available = false;
    }

    // Mark connected nodes in next layer as available
    if (layer + 1 < map.layers.length) {
      for (const connIdx of selectedNode.connections) {
        map.layers[layer + 1][connIdx].available = true;
      }
    }

    return selectedNode;
  }

  // ─── Combat Setup ───────────────────────────────────────────────
  function startCombat(nodeType) {
    state.block = 0;
    state.turnNumber = 0;
    state.cardsPlayedThisTurn = 0;
    state.pendingEnergyDrain = 0;
    state.energyDrainedThisTurn = 0;
    state.rewardChoices = null;
    state.currentShopData = null;
    state.currentEvent = null;
    state.eventResultText = null;

    // Pick enemies based on sector and type
    if (nodeType === NODE_TYPES.BOSS) {
      const bossKeys = Object.keys(BOSSES).filter(k => BOSSES[k].sector === state.sector + 1);
      const bossKey = bossKeys[0] || Object.keys(BOSSES)[0];
      state.enemies = [spawnEnemy(BOSSES[bossKey])];
    } else if (nodeType === NODE_TYPES.ELITE) {
      const elites = Object.values(ENEMIES).filter(e => e.sector === state.sector + 1 && e.elite);
      const template = elites.length > 0 ? elites[Math.floor(Math.random() * elites.length)]
        : Object.values(ENEMIES)[0];
      state.enemies = [spawnEnemy(template)];
    } else {
      // Regular combat: 1-2 enemies
      const regulars = Object.values(ENEMIES).filter(e => e.sector <= state.sector + 1 && !e.elite);
      const count = Math.random() < 0.4 ? 2 : 1;
      state.enemies = [];
      for (let i = 0; i < count; i++) {
        const template = regulars[Math.floor(Math.random() * regulars.length)];
        state.enemies.push(spawnEnemy(template));
      }
    }

    // Set up deck
    state.drawPile = shuffleArrayInPlace([...state.deck.map(c => ({ ...c, uid: uid() }))]);
    state.hand = [];
    state.discardPile = [];

    // Determine combat rewards
    if (nodeType === NODE_TYPES.BOSS) {
      state.combatReward = { credits: 30 + state.sector * 10, cards: 3 };
    } else if (nodeType === NODE_TYPES.ELITE) {
      state.combatReward = { credits: 20 + state.sector * 5, cards: 3 };
    } else {
      state.combatReward = { credits: 8 + state.sector * 4, cards: 3 };
    }

    state.screen = 'combat';
    startTurn();
  }

  function spawnEnemy(template) {
    const hpScale = 1 + state.sector * 0.05; // slight scaling per sector
    return {
      ...template,
      uid: uid(),
      hp: Math.round(template.hp * hpScale),
      maxHp: Math.round(template.hp * hpScale),
      block: 0,
      patternIndex: 0,
      intent: template.pattern[0],
      weak: 0,     // turns of weakness
      buffStacks: 0,
    };
  }

  // ─── Turn Management ───────────────────────────────────────────
  function startTurn() {
    const drain = state.pendingEnergyDrain || 0;
    state.energy = Math.max(1, state.maxEnergy - drain);
    state.energyDrainedThisTurn = drain;
    state.pendingEnergyDrain = 0;
    state.block = 0;
    state.cardsPlayedThisTurn = 0;
    state.turnNumber++;

    // Update enemy intents
    for (const enemy of state.enemies) {
      enemy.intent = enemy.pattern[enemy.patternIndex % enemy.pattern.length];
    }

    // Draw cards
    return drawCards(5);
  }

  function drawCards(count) {
    let drawn = 0;
    for (let i = 0; i < count; i++) {
      if (state.drawPile.length === 0) {
        if (state.discardPile.length === 0) return drawn; // no cards left
        state.drawPile = shuffleArrayInPlace([...state.discardPile]);
        state.discardPile = [];
      }
      state.hand.push(state.drawPile.pop());
      drawn++;
    }
    return drawn;
  }

  // ─── Card Playing ───────────────────────────────────────────────
  function cardNeedsTarget(card) {
    if (!card || !card.effect) return false;
    return Boolean((card.effect.damage && !card.effect.aoe && !card.effect.random) || card.effect.weak);
  }

  function playCard(cardUid, targetEnemyUid) {
    const cardIdx = state.hand.findIndex(c => c.uid === cardUid);
    if (cardIdx === -1) return { success: false, msg: 'Card not in hand' };

    const card = state.hand[cardIdx];
    if (card.cost > state.energy) return { success: false, msg: 'Not enough energy' };

    // Remove the played card from hand BEFORE resolving effects (fixes Power Cycle splice bug)
    state.hand.splice(cardIdx, 1);

    // Spend energy
    state.energy -= card.cost;
    state.cardsPlayedThisTurn++;

    // Resolve effects
    const result = resolveCardEffect(card, targetEnemyUid);

    // Move played card to discard after effect resolution
    state.discardPile.push(card);

    // Check if all enemies dead
    state.enemies = state.enemies.filter(e => e.hp > 0);
    if (state.enemies.length === 0) {
      return { success: true, combatEnd: true, victory: true, card, ...result };
    }

    return { success: true, card, ...result };
  }

  function resolveCardEffect(card, targetEnemyUid) {
    const fx = card.effect;
    const result = {
      damage: 0,
      block: 0,
      heal: 0,
      draw: 0,
      energy: 0,
      weak: 0,
      discarded: 0,
      killedUids: [],
      events: [],
    };

    const applyHit = (target, baseDmg) => {
      const wasDead = target.hp <= 0;
      const dmgRes = dealDamageToEnemy(target, baseDmg);
      const killed = !wasDead && target.hp <= 0;
      if (killed) result.killedUids.push(target.uid);
      result.damage += dmgRes.actual;
      result.events.push({
        kind: 'damage',
        targetUid: target.uid,
        amount: dmgRes.actual,
        blocked: dmgRes.absorbed,
        killed,
      });
    };

    // --- Damage ---
    if (fx.damage) {
      const hits = fx.hits || 1;
      if (fx.aoe) {
        for (let h = 0; h < hits; h++) {
          for (const enemy of state.enemies) {
            if (enemy.hp > 0) applyHit(enemy, fx.damage);
          }
        }
      } else if (fx.random) {
        for (let h = 0; h < hits; h++) {
          const alive = state.enemies.filter(e => e.hp > 0);
          if (alive.length > 0) {
            const target = alive[Math.floor(Math.random() * alive.length)];
            applyHit(target, fx.damage);
          }
        }
      } else {
        // Single target
        let target = state.enemies.find(e => e.uid === targetEnemyUid && e.hp > 0);
        if (!target) target = state.enemies.find(e => e.hp > 0);
        if (target) {
          for (let h = 0; h < hits; h++) {
            if (target.hp > 0) applyHit(target, fx.damage);
          }
        }
      }
    }

    // --- Block ---
    if (fx.block) {
      state.block += fx.block;
      result.block += fx.block;
      result.events.push({ kind: 'block', amount: fx.block });
    }
    if (fx.blockPerCard) {
      const bonus = state.hand.length * fx.blockPerCard;
      state.block += bonus;
      result.block += bonus;
      if (bonus > 0) {
        result.events.push({ kind: 'block', amount: bonus });
      }
    }

    // --- Heal ---
    if (fx.heal) {
      const before = state.hp;
      state.hp = Math.min(state.maxHp, state.hp + fx.heal);
      const gained = state.hp - before;
      result.heal += gained;
      result.events.push({ kind: 'heal', amount: gained });
    }

    // --- Energy ---
    if (fx.energy) {
      state.energy += fx.energy;
      result.energy += fx.energy;
      result.events.push({ kind: 'energy', amount: fx.energy });
    }

    // --- Discard hand (Power Cycle) ---
    if (fx.discardHand) {
      const discarded = state.hand.length;
      if (discarded > 0) {
        state.discardPile.push(...state.hand);
        state.hand = [];
      }
      result.discarded = discarded;
      result.events.push({ kind: 'discardHand', count: discarded });
    }

    // --- Draw ---
    if (fx.draw) {
      const drawn = drawCards(fx.draw);
      result.draw += drawn;
      result.events.push({ kind: 'draw', count: drawn });
    }

    // --- Weak ---
    if (fx.weak) {
      let target = state.enemies.find(e => e.uid === targetEnemyUid && e.hp > 0);
      if (!target) target = state.enemies.find(e => e.hp > 0);
      if (target) {
        target.weak += fx.weak;
        result.weak += fx.weak;
        result.events.push({ kind: 'weak', targetUid: target.uid, amount: fx.weak });
      }
    }

    return result;
  }

  function dealDamageToEnemy(enemy, baseDamage) {
    let actual = baseDamage;
    let absorbed = 0;
    // Enemy block absorbs first
    if (enemy.block > 0) {
      absorbed = Math.min(enemy.block, actual);
      enemy.block -= absorbed;
      actual -= absorbed;
    }
    enemy.hp = Math.max(0, enemy.hp - actual);
    return { actual, absorbed };
  }

  // ─── Enemy Turn ─────────────────────────────────────────────────
  function enemyTurn() {
    const results = [];

    for (const enemy of state.enemies) {
      if (enemy.hp <= 0) continue;

      const intent = enemy.intent;
      const res = {
        enemyUid: enemy.uid,
        enemy: enemy.name,
        type: intent.type,
        value: 0,
        actualDamage: 0,
        blockedDamage: 0,
      };

      // Apply weak: reduce damage by 25%
      const weakMod = enemy.weak > 0 ? 0.75 : 1;

      switch (intent.type) {
        case 'attack': {
          let dmg = Math.round(intent.value * weakMod);
          // Buff scaling
          dmg += enemy.buffStacks * 2;
          // Apply to player's block first
          let absorbed = 0;
          if (state.block > 0) {
            absorbed = Math.min(state.block, dmg);
            state.block -= absorbed;
            dmg -= absorbed;
          }
          state.hp = Math.max(0, state.hp - dmg);
          res.value = intent.value;
          res.actualDamage = dmg;
          res.blockedDamage = absorbed;
          break;
        }
        case 'defend':
          enemy.block += intent.value;
          res.value = intent.value;
          break;
        case 'buff':
          enemy.buffStacks += 1;
          res.desc = intent.desc;
          break;
        case 'debuff':
          // Queue energy drain for player's upcoming turn
          state.pendingEnergyDrain = (state.pendingEnergyDrain || 0) + intent.value;
          res.value = intent.value;
          res.desc = intent.desc || 'Debuff';
          break;
      }

      res.probeHpAfter = state.hp;
      res.probeBlockAfter = state.block;
      res.enemyBlockAfter = enemy.block;

      // Tick weak
      if (enemy.weak > 0) enemy.weak--;

      // Advance pattern
      enemy.patternIndex++;
      enemy.intent = enemy.pattern[enemy.patternIndex % enemy.pattern.length];

      results.push(res);
    }

    // Discard hand, check death
    state.discardPile.push(...state.hand);
    state.hand = [];

    if (state.hp <= 0) {
      return { results, playerDead: true };
    }

    // Start new turn
    const drawnCount = startTurn();
    return { results, playerDead: false, drawnCount };
  }

  // ─── Combat Victory ────────────────────────────────────────────
  function endCombat() {
    state.nodesCleared++;
    const reward = state.combatReward;
    state.credits += reward.credits;
    state.totalCreditsEarned += reward.credits;

    // Small heal between combats
    state.hp = Math.min(state.maxHp, state.hp + 3);

    // Generate card rewards
    const cardChoices = generateRewardCards(reward.cards);

    // Check if this was the boss
    const wasBoss = state.currentNode && state.currentNode.type === NODE_TYPES.BOSS;

    return { credits: reward.credits, cardChoices, wasBoss };
  }

  function generateRewardCards(count) {
    const pool = [...REWARD_POOL];
    const picked = [];
    const weights = { common: 60, uncommon: 30, rare: 10 };

    for (let i = 0; i < count; i++) {
      const roll = Math.random() * 100;
      let rarity;
      if (roll < weights.rare) rarity = 'rare';
      else if (roll < weights.rare + weights.uncommon) rarity = 'uncommon';
      else rarity = 'common';

      const filtered = pool.filter(c => c.rarity === rarity);
      if (filtered.length === 0) continue;

      const card = filtered[Math.floor(Math.random() * filtered.length)];
      picked.push({ ...card, uid: uid() });
      // Remove from pool to avoid duplicates
      const idx = pool.findIndex(c => c.id === card.id);
      if (idx !== -1) pool.splice(idx, 1);
    }

    return picked;
  }

  function addCardToDeck(card) {
    state.deck.push({ ...card, uid: uid() });
    if (card && card.id) recordCardDiscovered(card.id);
  }

  // ─── Sector Progression ─────────────────────────────────────────
  function advanceSector() {
    state.sector++;
    if (state.sector >= 3) {
      state.screen = 'victory';
      return true; // game won
    }
    state.currentMap = state.maps[state.sector];
    state.currentNode = null;
    state.screen = 'map';
    return false; // continue
  }

  // ─── Event System ───────────────────────────────────────────────
  function getRandomEvent() {
    return EVENTS[Math.floor(Math.random() * EVENTS.length)];
  }

  function resolveEvent(choiceIndex, event) {
    const choice = event.choices[choiceIndex];
    if (!choice) return {};
    const fx = choice.effect;
    const result = {};

    if (fx.credits) {
      state.credits += fx.credits;
      state.totalCreditsEarned += fx.credits;
      result.credits = fx.credits;
    }
    if (fx.heal) {
      state.hp = Math.min(state.maxHp, state.hp + fx.heal);
      result.heal = fx.heal;
    }
    if (fx.damage) {
      state.hp = Math.max(0, state.hp - fx.damage);
      result.damage = fx.damage;
    }
    if (fx.randomCard) {
      const cards = generateRewardCards(1);
      if (cards.length > 0) {
        addCardToDeck(cards[0]);
        result.card = cards[0];
      }
    }
    if (fx.rareCard) {
      const rares = REWARD_POOL.filter(c => c.rarity === 'rare');
      if (rares.length > 0) {
        const card = { ...rares[Math.floor(Math.random() * rares.length)], uid: uid() };
        addCardToDeck(card);
        result.card = card;
      }
    }
    if (fx.duplicateCard) {
      if (state.deck.length > 0) {
        const original = state.deck[Math.floor(Math.random() * state.deck.length)];
        addCardToDeck(original);
        result.duplicated = original.name;
      }
    }
    if (fx.removeStarter) {
      const starters = state.deck.filter(c => c.rarity === 'starter');
      if (starters.length > 0) {
        const toRemove = starters[Math.floor(Math.random() * starters.length)];
        const idx = state.deck.findIndex(c => c.uid === toRemove.uid);
        if (idx !== -1) {
          state.deck.splice(idx, 1);
          result.removed = toRemove.name;
        }
      }
    }
    if (fx.removeAndUpgrade) {
      // Remove worst card, add a random uncommon+
      const starters = state.deck.filter(c => c.rarity === 'starter');
      if (starters.length > 0) {
        const toRemove = starters[Math.floor(Math.random() * starters.length)];
        const idx = state.deck.findIndex(c => c.uid === toRemove.uid);
        if (idx !== -1) state.deck.splice(idx, 1);
        result.removed = toRemove.name;
      }
      const upgrades = REWARD_POOL.filter(c => c.rarity === 'uncommon' || c.rarity === 'rare');
      if (upgrades.length > 0) {
        const card = { ...upgrades[Math.floor(Math.random() * upgrades.length)], uid: uid() };
        addCardToDeck(card);
        result.card = card;
      }
    }

    // Check death from damage
    if (state.hp <= 0) {
      result.playerDead = true;
    }

    return result;
  }

  // ─── Shop ───────────────────────────────────────────────────────
  function generateShop() {
    const cards = generateRewardCards(4);
    const prices = cards.map(c => {
      if (c.rarity === 'rare') return 40 + Math.floor(Math.random() * 15);
      if (c.rarity === 'uncommon') return 25 + Math.floor(Math.random() * 10);
      return 15 + Math.floor(Math.random() * 8);
    });

    return {
      cards: cards.map((c, i) => ({ ...c, price: prices[i] })),
      removePrice: 20 + state.sector * 10,
      healPrice: 15,
      healAmount: 15,
    };
  }

  function buyCard(card) {
    if (state.credits < card.price) return false;
    state.credits -= card.price;
    addCardToDeck(card);
    return true;
  }

  function removeCard(cardUid) {
    const idx = state.deck.findIndex(c => c.uid === cardUid);
    if (idx === -1) return false;
    state.deck.splice(idx, 1);
    return true;
  }

  function buyHeal(price, amount) {
    if (state.credits < price) return false;
    state.credits -= price;
    state.hp = Math.min(state.maxHp, state.hp + amount);
    return true;
  }

  // ─── Guarded Storage (Run Save & Career Stats) ──────────────────
  function safeGetItem(key) {
    try {
      return window.localStorage.getItem(key);
    } catch (_e) {
      return null;
    }
  }

  function safeSetItem(key, val) {
    try {
      window.localStorage.setItem(key, val);
    } catch (_e) {
      // Ignore storage quota or private browsing errors
    }
  }

  function safeRemoveItem(key) {
    try {
      window.localStorage.removeItem(key);
    } catch (_e) {
      // Ignore storage restrictions
    }
  }

  function saveRun(extra) {
    if (!state || !ACTIVE_RUN_SCREENS.has(state.screen)) return false;
    if (extra && typeof extra === 'object') {
      Object.assign(state, extra);
    }
    const payload = {
      version: 1,
      savedAt: Date.now(),
      ...state,
      currentMap: undefined,
      currentNode: undefined,
      currentNodeId: state.currentNode ? state.currentNode.id : null,
      visitedNodes: Array.from(state.visitedNodes || []),
    };
    safeSetItem(RUN_SAVE_KEY, JSON.stringify(payload));
    return true;
  }

  function parseValidSave() {
    const raw = safeGetItem(RUN_SAVE_KEY);
    if (!raw) return null;
    try {
      const data = JSON.parse(raw);
      if (!data || data.version !== 1) return null;
      if (!ACTIVE_RUN_SCREENS.has(data.screen)) return null;
      if (!Array.isArray(data.maps) || data.maps.length !== 3) return null;
      if (!Array.isArray(data.deck)) return null;
      if (typeof data.sector !== 'number' || data.sector < 0 || data.sector >= 3) return null;
      if (typeof data.hp !== 'number' || data.hp <= 0) return null;
      return data;
    } catch (_e) {
      return null;
    }
  }

  function getSavedRunSummary() {
    const data = parseValidSave();
    if (!data) return null;
    return {
      sector: data.sector,
      sectorName: SECTOR_NAMES[data.sector] || `Sector ${data.sector + 1}`,
      hp: data.hp,
      maxHp: data.maxHp || 50,
      deckSize: data.deck.length,
      nodesCleared: data.nodesCleared || 0,
      screen: data.screen,
      savedAt: data.savedAt || 0,
    };
  }

  function loadSavedRun() {
    const data = parseValidSave();
    if (!data) return null;

    const restored = {
      ...data,
      visitedNodes: new Set(Array.isArray(data.visitedNodes) ? data.visitedNodes : []),
      currentMap: data.maps[data.sector],
      currentNode: null,
      pendingEnergyDrain: data.pendingEnergyDrain || 0,
      energyDrainedThisTurn: data.energyDrainedThisTurn || 0,
      rewardChoices: data.rewardChoices || null,
      currentShopData: data.currentShopData || null,
      currentEvent: data.currentEvent || null,
      eventResultText: data.eventResultText || null,
      selectedEnemyUid: data.selectedEnemyUid || null,
    };

    if (data.currentNodeId && restored.currentMap && Array.isArray(restored.currentMap.layers)) {
      for (const layer of restored.currentMap.layers) {
        const match = layer.find(n => n.id === data.currentNodeId);
        if (match) {
          restored.currentNode = match;
          break;
        }
      }
    }

    syncUidCounter(restored);
    state = restored;
    return state;
  }

  function clearSavedRun() {
    safeRemoveItem(RUN_SAVE_KEY);
  }

  function getCareer() {
    const fallback = {
      runs: 0,
      wins: 0,
      bestSector: 0,
      totalNodesCleared: 0,
      discoveredCards: [],
    };
    const raw = safeGetItem(CAREER_KEY);
    if (!raw) return fallback;
    try {
      const parsed = JSON.parse(raw);
      return {
        runs: Number(parsed.runs) || 0,
        wins: Number(parsed.wins) || 0,
        bestSector: Number(parsed.bestSector) || 0,
        totalNodesCleared: Number(parsed.totalNodesCleared) || 0,
        discoveredCards: Array.isArray(parsed.discoveredCards) ? parsed.discoveredCards : [],
      };
    } catch (_e) {
      return fallback;
    }
  }

  function saveCareer(career) {
    safeSetItem(CAREER_KEY, JSON.stringify(career));
  }

  function recordCardDiscovered(cardId) {
    if (!cardId) return;
    const career = getCareer();
    if (!career.discoveredCards.includes(cardId)) {
      career.discoveredCards.push(cardId);
      saveCareer(career);
    }
  }

  function recordRunEnd({ won, sector, nodesCleared }) {
    const career = getCareer();
    career.runs += 1;
    if (won) career.wins += 1;
    const sectorNum = Math.min(3, (Number(sector) || 0) + 1);
    if (sectorNum > career.bestSector) career.bestSector = sectorNum;
    career.totalNodesCleared += Number(nodesCleared) || 0;
    if (state && Array.isArray(state.deck)) {
      state.deck.forEach(c => {
        if (c && c.id && !career.discoveredCards.includes(c.id)) {
          career.discoveredCards.push(c.id);
        }
      });
    }
    saveCareer(career);
    return career;
  }

  function getTotalUniqueCards() {
    return TOTAL_UNIQUE_CARDS;
  }

  // ─── Utilities ──────────────────────────────────────────────────
  function shuffleArrayInPlace(arr) {
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
  }

  function getState() { return state; }

  // ─── Public API ─────────────────────────────────────────────────
  return {
    newGame,
    getState,
    selectNode,
    startCombat,
    playCard,
    cardNeedsTarget,
    enemyTurn,
    endCombat,
    addCardToDeck,
    advanceSector,
    getRandomEvent,
    resolveEvent,
    generateShop,
    buyCard,
    removeCard,
    buyHeal,
    drawCards,
    generateRewardCards,
    saveRun,
    getSavedRunSummary,
    loadSavedRun,
    clearSavedRun,
    getCareer,
    recordCardDiscovered,
    recordRunEnd,
    getTotalUniqueCards,
  };
})();

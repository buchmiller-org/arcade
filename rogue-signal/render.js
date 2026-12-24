/* ============================================
   Rogue Signal — Renderer
   DOM rendering for all game screens
   ============================================ */

/* global RSData, RSEngine, RSAudio */

window.RSRender = (() => {
  'use strict';

  const { NODE_ICONS } = RSData;

  // ─── Cached DOM Refs ────────────────────────────────────────────
  const $ = id => document.getElementById(id);

  const screens = {};
  const els = {};

  function cacheRefs() {
    // Screens
    ['title', 'map', 'combat', 'reward', 'shop', 'event', 'gameover', 'victory'].forEach(s => {
      screens[s] = $('screen-' + s);
    });

    // Header & Title
    els.btnMute = $('btn-mute');
    els.btnResume = $('btn-resume');
    els.btnStart = $('btn-start');
    els.resumeMeta = $('resume-meta');
    els.titleCareer = $('title-career');

    // HUD
    els.hudHp = $('hud-hp');
    els.hudSector = $('hud-sector');
    els.hudCredits = $('hud-credits');
    els.hudDeck = $('hud-deck');
    els.btnInspectDeck = $('btn-inspect-deck');
    els.hud = $('hud');

    // Combat
    els.combatContainer = $('combat-container');
    els.combatVfxLayer = $('combat-vfx-layer');
    els.vfxSvg = $('vfx-svg');
    els.enemyArea = $('enemy-area');
    els.handArea = $('hand-area');
    els.combatEnergy = $('combat-energy');
    els.energyCurrent = $('energy-current');
    els.energyMax = $('energy-max');
    els.energyJamBadge = $('energy-jam-badge');
    els.drawPileInfo = $('draw-pile-info');
    els.discardPileInfo = $('discard-pile-info');
    els.drawCount = $('draw-count');
    els.discardCount = $('discard-count');
    els.btnEndTurn = $('btn-end-turn');
    els.probeHpFill = $('probe-hp-fill');
    els.probeHpText = $('probe-hp-text');
    els.probeBlock = $('probe-block');
    els.blockAmount = $('block-amount');
    els.probeStatus = $('probe-status');

    // Map
    els.mapGraph = $('map-graph');
    els.mapTitle = $('map-title');

    // Reward
    els.rewardCards = $('reward-cards');

    // Shop
    els.shopCards = $('shop-cards');
    els.shopServices = $('shop-services');
    els.shopCredits = $('shop-credits');

    // Event
    els.eventIcon = $('event-icon');
    els.eventTitle = $('event-title');
    els.eventDesc = $('event-desc');
    els.eventChoices = $('event-choices');

    // Game over
    els.goSector = $('go-sector');
    els.goNodes = $('go-nodes');
    els.goCards = $('go-cards');

    // Victory
    els.vicHp = $('vic-hp');
    els.vicNodes = $('vic-nodes');
    els.vicCards = $('vic-cards');
    els.vicCredits = $('vic-credits');
  }

  // ─── Screen Management ─────────────────────────────────────────
  function showScreen(name) {
    Object.values(screens).forEach(s => s.classList.remove('screen--active'));
    if (screens[name]) {
      screens[name].classList.add('screen--active');
    }

    // Show/hide HUD based on screen
    const showHud = ['map', 'combat', 'reward', 'shop', 'event'].includes(name);
    els.hud.classList.toggle('hud--visible', showHud);
  }

  // ─── Title Meta (Resume + Career) ────────────────────────────
  function renderTitleMeta(savedSummary, career, totalUniqueCards) {
    if (savedSummary) {
      els.btnResume.style.display = '';
      els.btnResume.textContent = `Resume Transmission (Sector ${savedSummary.sector + 1})`;
      els.btnStart.classList.remove('btn--primary');
      els.btnStart.classList.add('btn--secondary');
      els.btnStart.textContent = 'New Transmission';
      els.resumeMeta.style.display = '';
      els.resumeMeta.textContent = `Sector ${savedSummary.sector + 1} (${savedSummary.sectorName}) · HP ${savedSummary.hp}/${savedSummary.maxHp} · ${savedSummary.deckSize} Cards`;
    } else {
      els.btnResume.style.display = 'none';
      els.btnStart.classList.remove('btn--secondary');
      els.btnStart.classList.add('btn--primary');
      els.btnStart.textContent = 'Begin Transmission';
      els.resumeMeta.style.display = 'none';
    }

    if (career && career.runs > 0) {
      els.titleCareer.style.display = 'flex';
      const mastered = Array.isArray(career.discoveredCards) ? career.discoveredCards.length : 0;
      els.titleCareer.innerHTML = `
        <span class="career-chip">🏆 Wins <strong>${career.wins}</strong></span>
        <span class="career-chip">📡 Runs <strong>${career.runs}</strong></span>
        <span class="career-chip">🌌 Best Sector <strong>${career.bestSector || 1}/3</strong></span>
        <span class="career-chip">🃏 Signals <strong>${mastered}/${totalUniqueCards}</strong></span>
      `;
    } else {
      els.titleCareer.style.display = 'none';
      els.titleCareer.innerHTML = '';
    }
  }

  function updateMuteButton(isMuted) {
    if (!els.btnMute) return;
    els.btnMute.textContent = isMuted ? '🔇 Muted' : '🔊 SFX';
    els.btnMute.setAttribute('aria-pressed', isMuted ? 'true' : 'false');
    els.btnMute.classList.toggle('rs-mute-btn--muted', Boolean(isMuted));
  }

  // ─── HUD ────────────────────────────────────────────────────────
  function updateHUD() {
    const s = RSEngine.getState();
    els.hudHp.textContent = `${s.hp}/${s.maxHp}`;
    els.hudSector.textContent = `${s.sector + 1}/3`;
    els.hudCredits.textContent = s.credits;
    els.hudDeck.textContent = s.deck.length;

    // HP color
    const hpRatio = s.hp / s.maxHp;
    if (hpRatio > 0.6) els.hudHp.style.color = '';
    else if (hpRatio > 0.3) els.hudHp.style.color = '#facc15';
    else els.hudHp.style.color = '#ef4444';
  }

  // ─── Map Rendering ─────────────────────────────────────────────
  function renderMap(onNodeClick) {
    const s = RSEngine.getState();
    const map = s.currentMap;
    els.mapTitle.textContent = `Sector ${s.sector + 1} — ${map.name}`;
    els.mapGraph.innerHTML = '';

    // Create SVG for connection lines
    const svgNS = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(svgNS, 'svg');
    svg.classList.add('map-lines');
    svg.setAttribute('preserveAspectRatio', 'none');
    els.mapGraph.appendChild(svg);

    // Create node layers
    const nodePositions = {};
    const layerEls = [];

    map.layers.forEach((layer, lIdx) => {
      const layerDiv = document.createElement('div');
      layerDiv.className = 'map-layer';
      els.mapGraph.appendChild(layerDiv);
      layerEls.push(layerDiv);

      layer.forEach((node, nIdx) => {
        const btn = document.createElement('button');
        btn.className = 'map-node';
        btn.dataset.nodeId = node.id;
        btn.dataset.type = node.type;

        // State classes
        if (node.visited) btn.classList.add('map-node--visited');
        else if (node.available) btn.classList.add('map-node--available');
        else btn.classList.add('map-node--locked');

        // Icon
        const icon = document.createElement('span');
        icon.className = 'map-node__icon';
        icon.textContent = NODE_ICONS[node.type] || '?';
        btn.appendChild(icon);

        // Label
        const label = document.createElement('span');
        label.className = 'map-node__label';
        label.textContent = node.type === 'start' ? 'Start'
          : node.type === 'boss' ? 'Boss'
          : capitalise(node.type);
        btn.appendChild(label);

        if (node.available && !node.visited) {
          btn.addEventListener('click', () => onNodeClick(node.id));
        } else {
          btn.disabled = true;
        }

        layerDiv.appendChild(btn);

        // Store position for SVG lines — we'll calc after layout
        nodePositions[node.id] = { layerIdx: lIdx, nodeIdx: nIdx, el: btn };
      });
    });

    // Draw connection lines after a frame (so layout is computed)
    requestAnimationFrame(() => {
      const graphRect = els.mapGraph.getBoundingClientRect();
      svg.setAttribute('width', graphRect.width);
      svg.setAttribute('height', graphRect.height);
      svg.style.width = graphRect.width + 'px';
      svg.style.height = graphRect.height + 'px';

      map.layers.forEach((layer, lIdx) => {
        if (lIdx >= map.layers.length - 1) return;
        layer.forEach(node => {
          const fromPos = nodePositions[node.id];
          if (!fromPos) return;
          const fromRect = fromPos.el.getBoundingClientRect();
          const fromX = fromRect.left + fromRect.width / 2 - graphRect.left;
          const fromY = fromRect.top + fromRect.height / 2 - graphRect.top;

          node.connections.forEach(connIdx => {
            const nextNode = map.layers[lIdx + 1][connIdx];
            if (!nextNode) return;
            const toPos = nodePositions[nextNode.id];
            if (!toPos) return;
            const toRect = toPos.el.getBoundingClientRect();
            const toX = toRect.left + toRect.width / 2 - graphRect.left;
            const toY = toRect.top + toRect.height / 2 - graphRect.top;

            const line = document.createElementNS(svgNS, 'line');
            line.setAttribute('x1', fromX);
            line.setAttribute('y1', fromY);
            line.setAttribute('x2', toX);
            line.setAttribute('y2', toY);

            // Style based on visited
            if (node.visited && nextNode.visited) {
              line.classList.add('map-line--visited');
            } else if (node.visited && nextNode.available) {
              line.classList.add('map-line--available');
            } else {
              line.classList.add('map-line--locked');
            }

            svg.appendChild(line);
          });
        });
      });
    });
  }

  // ─── Combat Rendering ──────────────────────────────────────────
  function renderEnemies(onEnemyClick) {
    const s = RSEngine.getState();
    els.enemyArea.innerHTML = '';

    s.enemies.forEach(enemy => {
      if (enemy.hp <= 0) return;

      const div = document.createElement('div');
      div.className = 'enemy';
      if (enemy.boss) div.classList.add('enemy--boss');
      div.dataset.uid = enemy.uid;

      // Intent indicator with plain-English tooltip
      const intent = document.createElement('button');
      intent.type = 'button';
      intent.className = 'enemy__intent';
      const intentInfo = formatIntent(enemy.intent, enemy);
      intent.innerHTML = intentInfo.html;
      intent.classList.add('enemy__intent--' + enemy.intent.type);
      if (intentInfo.heavy) intent.classList.add('enemy__intent--heavy');
      intent.dataset.tooltip = intentInfo.tooltip;
      intent.title = intentInfo.tooltip;
      intent.addEventListener('click', e => {
        e.stopPropagation();
        toggleTooltipPill(intent);
      });
      div.appendChild(intent);

      // Sprite
      const sprite = document.createElement('div');
      sprite.className = 'enemy__sprite';
      sprite.textContent = enemy.sprite;
      div.appendChild(sprite);

      // Name + HP bar + status chips
      const info = document.createElement('div');
      info.className = 'enemy__info';

      const name = document.createElement('div');
      name.className = 'enemy__name';
      name.textContent = enemy.name;
      info.appendChild(name);

      const hpBar = document.createElement('div');
      hpBar.className = 'enemy__hp-bar';
      const hpFill = document.createElement('div');
      hpFill.className = 'enemy__hp-fill';
      hpFill.style.width = Math.max(0, (enemy.hp / enemy.maxHp) * 100) + '%';
      hpBar.appendChild(hpFill);
      info.appendChild(hpBar);

      const hpText = document.createElement('div');
      hpText.className = 'enemy__hp-text';
      hpText.textContent = `${enemy.hp}/${enemy.maxHp}`;
      info.appendChild(hpText);

      if (enemy.block > 0 || enemy.weak > 0 || enemy.buffStacks > 0) {
        const statuses = document.createElement('div');
        statuses.className = 'enemy__statuses';

        if (enemy.block > 0) {
          statuses.appendChild(createStatusChip(
            'block',
            `🛡 ${enemy.block}`,
            `Shield Block (${enemy.block}): Absorbs incoming damage before HP.`
          ));
        }
        if (enemy.weak > 0) {
          statuses.appendChild(createStatusChip(
            'weak',
            `💫 ${enemy.weak}`,
            `Weak (${enemy.weak}t): Enemy attack damage reduced by 25%.`
          ));
        }
        if (enemy.buffStacks > 0) {
          statuses.appendChild(createStatusChip(
            'buff',
            `⚡ +${enemy.buffStacks * 2}`,
            `Charged (+${enemy.buffStacks * 2}): Adds +${enemy.buffStacks * 2} bonus damage to attacks.`
          ));
        }

        info.appendChild(statuses);
      }

      div.appendChild(info);

      // Click handler for targeting
      div.addEventListener('click', () => {
        clearOpenTooltips();
        if (onEnemyClick) onEnemyClick(enemy.uid);
      });

      els.enemyArea.appendChild(div);
    });
  }

  function createStatusChip(kind, text, tooltip) {
    const chip = document.createElement('button');
    chip.type = 'button';
    chip.className = `enemy-status enemy-status--${kind}`;
    chip.textContent = text;
    chip.dataset.tooltip = tooltip;
    chip.title = tooltip;
    chip.addEventListener('click', e => {
      e.stopPropagation();
      toggleTooltipPill(chip);
    });
    return chip;
  }

  function toggleTooltipPill(el) {
    const wasOpen = el.classList.contains('rs-tooltip-open');
    clearOpenTooltips();
    if (!wasOpen) {
      el.classList.add('rs-tooltip-open');
    }
  }

  function clearOpenTooltips() {
    document.querySelectorAll('.rs-tooltip-open').forEach(el => {
      el.classList.remove('rs-tooltip-open');
    });
  }

  function formatIntent(intent, enemy) {
    const weakMod = enemy.weak > 0 ? 0.75 : 1;
    switch (intent.type) {
      case 'attack': {
        const base = Math.round(intent.value * weakMod);
        const bonus = enemy.buffStacks * 2;
        const dmg = base + bonus;
        const notes = [];
        if (enemy.weak > 0) notes.push('Weak -25%');
        if (bonus > 0) notes.push(`+${bonus} Charge`);
        const suffix = notes.length ? ` (${notes.join(', ')})` : '';
        return {
          html: `<span class="intent-icon">⚔️</span> <span class="intent-val">${dmg}</span>`,
          heavy: dmg >= 14,
          tooltip: `Attacking for ${dmg} damage${suffix}.`,
        };
      }
      case 'defend':
        return {
          html: `<span class="intent-icon">🛡</span> <span class="intent-val">${intent.value}</span>`,
          heavy: false,
          tooltip: `Reinforcing shields for +${intent.value} Block.`,
        };
      case 'buff':
        return {
          html: `<span class="intent-icon">⬆️</span> <span class="intent-desc">${intent.desc || 'Buff'}</span>`,
          heavy: Boolean(enemy.boss),
          tooltip: `${intent.desc || 'Charging'}: Gains +2 bonus damage on future attacks.`,
        };
      case 'debuff':
        return {
          html: `<span class="intent-icon">⬇️</span> <span class="intent-desc">${intent.desc || 'Debuff'}</span>`,
          heavy: false,
          tooltip: `${intent.desc || 'Jamming'}: Drains ${intent.value || 1} Energy next turn.`,
        };
      default:
        return { html: '❓', heavy: false, tooltip: 'Unknown signal intent.' };
    }
  }

  function renderHand(onCardClick, getSelectedEnemyUid) {
    const s = RSEngine.getState();
    els.handArea.innerHTML = '';

    s.hand.forEach((card, idx) => {
      const playable = card.cost <= s.energy;
      const cardEl = createCardElement(card, {
        playable,
        inHand: true,
        index: idx,
        total: s.hand.length,
      });

      cardEl.dataset.uid = card.uid;
      cardEl.dataset.index = String(idx);

      cardEl.addEventListener('mouseenter', () => {
        if (playable && window.RSAudio) RSAudio.playHover();
        const targetUid = typeof getSelectedEnemyUid === 'function'
          ? getSelectedEnemyUid()
          : getSelectedEnemyUid;
        previewCardTargets(card, playable, targetUid);
      });

      cardEl.addEventListener('mouseleave', clearTargetPreviews);

      cardEl.addEventListener('click', () => {
        clearTargetPreviews();
        const targetUid = typeof getSelectedEnemyUid === 'function'
          ? getSelectedEnemyUid()
          : getSelectedEnemyUid;
        onCardClick(card.uid, targetUid, cardEl);
      });

      els.handArea.appendChild(cardEl);
    });
  }

  function previewCardTargets(card, playable, selectedEnemyUid) {
    clearTargetPreviews();
    if (!playable || !card || !card.effect) return;
    if (card.effect.aoe) {
      document.querySelectorAll('.enemy').forEach(el => el.classList.add('enemy--targeted-preview'));
    } else if (RSEngine.cardNeedsTarget(card)) {
      const targetEl = document.querySelector(`.enemy[data-uid="${selectedEnemyUid}"]`) || document.querySelector('.enemy');
      if (targetEl) targetEl.classList.add('enemy--targeted-preview');
    }
  }

  function clearTargetPreviews() {
    document.querySelectorAll('.enemy--targeted-preview').forEach(el => {
      el.classList.remove('enemy--targeted-preview');
    });
  }

  function createCardElement(card, opts = {}) {
    const div = document.createElement('div');
    div.className = 'card';
    div.classList.add('card--' + card.type);
    div.classList.add('card--' + card.rarity);
    if (opts.playable) div.classList.add('card--playable');
    else if (opts.inHand) div.classList.add('card--unplayable');
    if (opts.inHand) div.classList.add('card--in-hand');

    // Cost badge
    const cost = document.createElement('div');
    cost.className = 'card__cost';
    cost.textContent = card.cost;
    div.appendChild(cost);

    // Hotkey badge (1-9)
    if (opts.inHand && typeof opts.index === 'number' && opts.index < 9) {
      const hotkey = document.createElement('div');
      hotkey.className = 'card__hotkey';
      hotkey.textContent = String(opts.index + 1);
      div.appendChild(hotkey);
    }

    // Card name
    const name = document.createElement('div');
    name.className = 'card__name';
    name.textContent = card.name;
    div.appendChild(name);

    // Type indicator
    const typeEl = document.createElement('div');
    typeEl.className = 'card__type';
    typeEl.textContent = capitalise(card.type);
    div.appendChild(typeEl);

    // Description
    const desc = document.createElement('div');
    desc.className = 'card__desc';
    desc.textContent = card.desc;
    div.appendChild(desc);

    // Rarity pip
    const rarity = document.createElement('div');
    rarity.className = 'card__rarity';
    rarity.classList.add('card__rarity--' + card.rarity);
    div.appendChild(rarity);

    return div;
  }

  function updateCombatInfo() {
    const s = RSEngine.getState();
    els.energyCurrent.textContent = s.energy;
    els.energyMax.textContent = s.maxEnergy;
    els.drawCount.textContent = s.drawPile.length;
    els.discardCount.textContent = s.discardPile.length;

    const isJammed = (s.energyDrainedThisTurn || 0) > 0;
    els.combatEnergy.classList.toggle('combat-info__energy--jammed', isJammed);
    if (els.energyJamBadge) {
      els.energyJamBadge.style.display = isJammed ? '' : 'none';
      els.energyJamBadge.title = `Signal jammed: -${s.energyDrainedThisTurn} Energy this turn`;
    }

    updateProbeStatus(s.hp, s.maxHp, s.block);
  }

  function updateProbeStatus(hp, maxHp, block) {
    const pct = Math.max(0, (hp / Math.max(1, maxHp)) * 100);
    els.probeHpFill.style.width = pct + '%';

    if (pct > 60) els.probeHpFill.className = 'probe-hp-fill';
    else if (pct > 30) els.probeHpFill.className = 'probe-hp-fill probe-hp-fill--mid';
    else els.probeHpFill.className = 'probe-hp-fill probe-hp-fill--low';

    els.probeHpText.textContent = `${hp}/${maxHp}`;

    if (block > 0) {
      els.probeBlock.style.display = '';
      els.probeBlock.title = 'Shield Block: Absorbs incoming damage this turn.';
      els.blockAmount.textContent = block;
    } else {
      els.probeBlock.style.display = 'none';
    }
  }

  // ─── Reward Screen ─────────────────────────────────────────────
  function renderReward(cardChoices, onCardPick) {
    els.rewardCards.innerHTML = '';

    cardChoices.forEach(card => {
      const cardEl = createCardElement(card, { playable: true });
      cardEl.addEventListener('click', () => onCardPick(card));
      els.rewardCards.appendChild(cardEl);
    });
  }

  // ─── Shop Screen ───────────────────────────────────────────────
  function renderShop(shopData, callbacks) {
    const s = RSEngine.getState();
    els.shopCredits.textContent = s.credits;
    els.shopCards.innerHTML = '';
    els.shopServices.innerHTML = '';

    // Cards for sale
    shopData.cards.forEach(card => {
      if (card.sold) return;
      const wrap = document.createElement('div');
      wrap.className = 'shop-item';

      const cardEl = createCardElement(card, { playable: s.credits >= card.price });
      wrap.appendChild(cardEl);

      const price = document.createElement('div');
      price.className = 'shop-item__price';
      price.textContent = card.price + ' credits';
      if (s.credits < card.price) price.classList.add('shop-item__price--unaffordable');
      wrap.appendChild(price);

      wrap.addEventListener('click', () => {
        if (callbacks.onBuyCard(card)) {
          card.sold = true;
          renderShop(shopData, callbacks);
        }
      });

      els.shopCards.appendChild(wrap);
    });

    // Services
    // Remove card
    const removeItem = document.createElement('div');
    removeItem.className = 'shop-service';
    removeItem.innerHTML = `
      <span class="shop-service__icon">✂️</span>
      <span class="shop-service__text">Remove a card</span>
      <span class="shop-service__price">${shopData.removePrice} credits</span>
    `;
    if (s.credits >= shopData.removePrice) {
      removeItem.classList.add('shop-service--affordable');
      removeItem.addEventListener('click', () => callbacks.onRemoveCard(shopData.removePrice));
    }
    els.shopServices.appendChild(removeItem);

    // Heal
    const healItem = document.createElement('div');
    healItem.className = 'shop-service';
    healItem.innerHTML = `
      <span class="shop-service__icon">💚</span>
      <span class="shop-service__text">Repair probe (+${shopData.healAmount} HP)</span>
      <span class="shop-service__price">${shopData.healPrice} credits</span>
    `;
    if (s.credits >= shopData.healPrice && s.hp < s.maxHp) {
      healItem.classList.add('shop-service--affordable');
      healItem.addEventListener('click', () => {
        if (callbacks.onHeal(shopData.healPrice, shopData.healAmount)) {
          renderShop(shopData, callbacks);
        }
      });
    }
    els.shopServices.appendChild(healItem);
  }

  // ─── Event Screen ──────────────────────────────────────────────
  function renderEvent(event, onChoice) {
    els.eventIcon.textContent = event.icon;
    els.eventTitle.textContent = event.title;
    els.eventDesc.textContent = event.desc;
    els.eventChoices.innerHTML = '';

    event.choices.forEach((choice, idx) => {
      const btn = document.createElement('button');
      btn.className = 'btn btn--event-choice';
      btn.textContent = choice.text;
      btn.addEventListener('click', () => onChoice(idx));
      els.eventChoices.appendChild(btn);
    });
  }

  function renderEventResult(resultText) {
    els.eventChoices.innerHTML = '';
    const msg = document.createElement('p');
    msg.className = 'event-result';
    msg.textContent = resultText;
    els.eventChoices.appendChild(msg);

    const btn = document.createElement('button');
    btn.className = 'btn btn--secondary';
    btn.textContent = 'Continue';
    btn.addEventListener('click', () => {
      window.RSGame.returnToMap();
    });
    els.eventChoices.appendChild(btn);
  }

  // ─── Game Over / Victory ───────────────────────────────────────
  function renderGameOver() {
    const s = RSEngine.getState();
    els.goSector.textContent = s.sector + 1;
    els.goNodes.textContent = s.nodesCleared;
    els.goCards.textContent = s.deck.length;
  }

  function renderVictory() {
    const s = RSEngine.getState();
    els.vicHp.textContent = `${s.hp}/${s.maxHp}`;
    els.vicNodes.textContent = s.nodesCleared;
    els.vicCards.textContent = s.deck.length;
    els.vicCredits.textContent = s.totalCreditsEarned;
  }

  // ─── Combat Animations & Signal VFX ────────────────────────────
  function flashScreen(color, duration) {
    const flash = document.createElement('div');
    flash.className = 'screen-flash';
    flash.style.background = color;
    document.getElementById('game-container').appendChild(flash);
    requestAnimationFrame(() => flash.classList.add('screen-flash--active'));
    setTimeout(() => flash.remove(), duration || 300);
  }

  function shakeElement(el, intensity, duration) {
    if (!el) return;
    el.classList.remove('shake');
    void el.offsetWidth;
    el.classList.add('shake');
    el.style.setProperty('--shake-intensity', (intensity || 4) + 'px');
    setTimeout(() => el.classList.remove('shake'), duration || 300);
  }

  function floatingText(parent, text, color) {
    if (!parent) return;
    const span = document.createElement('span');
    span.className = 'floating-text';
    span.textContent = text;
    span.style.color = color || '#fff';
    parent.appendChild(span);
    setTimeout(() => span.remove(), 1000);
  }

  function getCombatPoint(el) {
    if (!el || !els.combatContainer) return null;
    const base = els.combatContainer.getBoundingClientRect();
    const r = el.getBoundingClientRect();
    if (!base.width || !r.width) return null;
    return {
      cx: r.left + r.width / 2 - base.left,
      cy: r.top + r.height / 2 - base.top,
      top: r.top - base.top,
      bottom: r.bottom - base.top,
      width: r.width,
      height: r.height,
    };
  }

  function getEnemyRectMap() {
    const map = {};
    document.querySelectorAll('.enemy').forEach(el => {
      const pt = getCombatPoint(el);
      if (pt && el.dataset.uid) {
        map[el.dataset.uid] = pt;
      }
    });
    return map;
  }

  function spawnSignalBeam(from, to, style) {
    if (!els.vfxSvg || !els.combatContainer || !from || !to) return;
    const rect = els.combatContainer.getBoundingClientRect();
    els.vfxSvg.setAttribute('viewBox', `0 0 ${Math.max(1, rect.width)} ${Math.max(1, rect.height)}`);

    const svgNS = 'http://www.w3.org/2000/svg';
    const x1 = from.cx;
    const y1 = from.cy;
    const x2 = to.cx;
    const y2 = to.cy;

    if (style === 'emp') {
      const ring = document.createElementNS(svgNS, 'circle');
      ring.setAttribute('cx', x2);
      ring.setAttribute('cy', y2);
      ring.setAttribute('r', '14');
      ring.setAttribute('class', 'vfx-ring vfx-ring--emp');
      els.vfxSvg.appendChild(ring);
      setTimeout(() => ring.remove(), 460);
      return;
    }

    if (style === 'lightning') {
      const pts = [];
      const segments = 5;
      for (let i = 0; i <= segments; i++) {
        const t = i / segments;
        const jitter = (i === 0 || i === segments) ? 0 : (Math.random() - 0.5) * 34;
        pts.push(`${(x1 + (x2 - x1) * t + jitter).toFixed(1)},${(y1 + (y2 - y1) * t + jitter * 0.4).toFixed(1)}`);
      }
      const poly = document.createElementNS(svgNS, 'polyline');
      poly.setAttribute('points', pts.join(' '));
      poly.setAttribute('class', 'vfx-beam vfx-beam--lightning');
      els.vfxSvg.appendChild(poly);
      setTimeout(() => poly.remove(), 340);
      return;
    }

    if (style === 'jam' || style === 'enemy-debuff') {
      const mx = (x1 + x2) / 2;
      const my = (y1 + y2) / 2;
      const dx = x2 - x1;
      const dy = y2 - y1;
      const nx = -dy * 0.2;
      const ny = dx * 0.2;
      const path = document.createElementNS(svgNS, 'path');
      path.setAttribute('d', `M ${x1} ${y1} Q ${mx + nx} ${my + ny}, ${x2} ${y2}`);
      path.setAttribute('class', 'vfx-beam vfx-beam--jam');
      els.vfxSvg.appendChild(path);
      setTimeout(() => path.remove(), 440);
      return;
    }

    const cls = style === 'enemy-attack' ? 'vfx-beam vfx-beam--enemy' : 'vfx-beam vfx-beam--laser';
    const glow = document.createElementNS(svgNS, 'line');
    glow.setAttribute('x1', x1);
    glow.setAttribute('y1', y1);
    glow.setAttribute('x2', x2);
    glow.setAttribute('y2', y2);
    glow.setAttribute('class', cls + ' vfx-beam--glow');

    const core = document.createElementNS(svgNS, 'line');
    core.setAttribute('x1', x1);
    core.setAttribute('y1', y1);
    core.setAttribute('x2', x2);
    core.setAttribute('y2', y2);
    core.setAttribute('class', cls);

    els.vfxSvg.appendChild(glow);
    els.vfxSvg.appendChild(core);
    setTimeout(() => {
      glow.remove();
      core.remove();
    }, 340);
  }

  function spawnImpactBurst(x, y, color, count) {
    if (!els.combatVfxLayer) return;
    const total = count || 8;
    for (let i = 0; i < total; i++) {
      const angle = (Math.PI * 2 * i) / total + (Math.random() - 0.5) * 0.45;
      const dist = 22 + Math.random() * 26;
      const dot = document.createElement('span');
      dot.className = 'vfx-spark';
      dot.style.left = x + 'px';
      dot.style.top = y + 'px';
      dot.style.background = color || '#fb923c';
      dot.style.setProperty('--dx', (Math.cos(angle) * dist).toFixed(1) + 'px');
      dot.style.setProperty('--dy', (Math.sin(angle) * dist).toFixed(1) + 'px');
      els.combatVfxLayer.appendChild(dot);
      setTimeout(() => dot.remove(), 480);
    }
  }

  function spawnProbePulse(color) {
    if (!els.combatVfxLayer || !els.probeStatus) return;
    const pt = getCombatPoint(els.probeStatus);
    if (!pt) return;
    const pulse = document.createElement('span');
    pulse.className = 'vfx-probe-pulse';
    pulse.style.left = pt.cx + 'px';
    pulse.style.top = pt.cy + 'px';
    pulse.style.borderColor = color || '#38bdf8';
    els.combatVfxLayer.appendChild(pulse);
    setTimeout(() => pulse.remove(), 520);
  }

  function spawnFloatingPopup(x, y, text, variant) {
    if (!els.combatVfxLayer) return;
    const span = document.createElement('span');
    span.className = `floating-popup floating-popup--${variant || 'damage'}`;
    span.textContent = text;
    span.style.left = x + 'px';
    span.style.top = y + 'px';
    els.combatVfxLayer.appendChild(span);
    setTimeout(() => span.remove(), 950);
  }

  function markEnemyHit(uid) {
    const el = document.querySelector(`.enemy[data-uid="${uid}"]`);
    if (!el) return;
    el.classList.remove('enemy--hit');
    void el.offsetWidth;
    el.classList.add('enemy--hit');
    shakeElement(el, 5, 220);
    setTimeout(() => el.classList.remove('enemy--hit'), 260);
  }

  function markEnemyActing(uid) {
    const el = document.querySelector(`.enemy[data-uid="${uid}"]`);
    if (!el) return;
    el.classList.remove('enemy--acting');
    void el.offsetWidth;
    el.classList.add('enemy--acting');
    setTimeout(() => el.classList.remove('enemy--acting'), 360);
  }

  // ─── Modals (Deck Inspector & Shop Remove Card Picker) ──────────
  function hasOpenModal() {
    return Boolean(document.querySelector('#game-container .modal-overlay'));
  }

  function closeModals() {
    document.querySelectorAll('#game-container .modal-overlay').forEach(m => m.remove());
  }

  function showDeckInspector(initialTab) {
    closeModals();
    const s = RSEngine.getState();
    const inCombat = s.screen === 'combat';
    let activeTab = initialTab || 'deck';
    if (!inCombat && activeTab !== 'deck') activeTab = 'deck';

    const modal = document.createElement('div');
    modal.className = 'modal-overlay deck-inspector-modal';

    const content = document.createElement('div');
    content.className = 'modal-content deck-inspector-content';

    const header = document.createElement('div');
    header.className = 'inspector-header';

    const title = document.createElement('h3');
    title.className = 'modal-title';
    title.textContent = 'Signal Deck Telemetry';
    header.appendChild(title);

    const closeX = document.createElement('button');
    closeX.type = 'button';
    closeX.className = 'inspector-close';
    closeX.setAttribute('aria-label', 'Close');
    closeX.textContent = '×';
    closeX.addEventListener('click', () => {
      if (window.RSAudio) RSAudio.playClick();
      modal.remove();
    });
    header.appendChild(closeX);
    content.appendChild(header);

    const tabs = document.createElement('div');
    tabs.className = 'inspector-tabs';

    const tabDefs = [{ id: 'deck', label: `Full Deck (${s.deck.length})` }];
    if (inCombat) {
      tabDefs.push({ id: 'draw', label: `Draw Pile (${s.drawPile.length})` });
      tabDefs.push({ id: 'discard', label: `Discard (${s.discardPile.length})` });
    }

    const meta = document.createElement('div');
    meta.className = 'inspector-meta';

    const note = document.createElement('p');
    note.className = 'inspector-note';

    const cardGrid = document.createElement('div');
    cardGrid.className = 'modal-cards';

    const renderTab = tabId => {
      activeTab = tabId;
      tabs.querySelectorAll('.inspector-tab').forEach(btn => {
        btn.classList.toggle('inspector-tab--active', btn.dataset.tab === tabId);
      });

      let list;
      if (tabId === 'draw') {
        list = [...s.drawPile].sort((a, b) => a.cost - b.cost || a.name.localeCompare(b.name));
        note.style.display = '';
        note.textContent = 'Draw pile order is randomized — shown sorted by cost.';
      } else if (tabId === 'discard') {
        list = [...s.discardPile];
        note.style.display = 'none';
      } else {
        list = [...s.deck].sort((a, b) => a.cost - b.cost || a.name.localeCompare(b.name));
        note.style.display = 'none';
      }

      const attacks = list.filter(c => c.type === 'attack').length;
      const skills = list.filter(c => c.type === 'skill').length;
      const avgCost = list.length
        ? (list.reduce((sum, c) => sum + (c.cost || 0), 0) / list.length).toFixed(1)
        : '0.0';
      meta.textContent = `${list.length} cards · ${attacks} Attacks · ${skills} Skills · Avg Cost ${avgCost}⚡`;

      cardGrid.innerHTML = '';
      if (list.length === 0) {
        const empty = document.createElement('p');
        empty.className = 'inspector-empty';
        empty.textContent = 'No signals in this pile.';
        cardGrid.appendChild(empty);
      } else {
        list.forEach(card => {
          cardGrid.appendChild(createCardElement(card, { playable: false }));
        });
      }
    };

    tabDefs.forEach(t => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'inspector-tab';
      btn.dataset.tab = t.id;
      btn.textContent = t.label;
      btn.addEventListener('click', () => {
        if (window.RSAudio) RSAudio.playClick();
        renderTab(t.id);
      });
      tabs.appendChild(btn);
    });

    content.appendChild(tabs);
    content.appendChild(meta);
    content.appendChild(note);
    content.appendChild(cardGrid);

    const footerBtn = document.createElement('button');
    footerBtn.type = 'button';
    footerBtn.className = 'btn btn--secondary btn--small';
    footerBtn.textContent = 'Close (Esc)';
    footerBtn.addEventListener('click', () => {
      if (window.RSAudio) RSAudio.playClick();
      modal.remove();
    });
    content.appendChild(footerBtn);

    modal.addEventListener('click', e => {
      if (e.target === modal) modal.remove();
    });

    modal.appendChild(content);
    document.getElementById('game-container').appendChild(modal);
    renderTab(activeTab);
  }

  // ─── Remove Card Picker (for shop) ─────────────────────────────
  function showRemoveCardPicker(cards, onPick) {
    closeModals();
    const modal = document.createElement('div');
    modal.className = 'modal-overlay';

    const content = document.createElement('div');
    content.className = 'modal-content';

    const title = document.createElement('h3');
    title.className = 'modal-title';
    title.textContent = 'Choose a card to remove';
    content.appendChild(title);

    const cardGrid = document.createElement('div');
    cardGrid.className = 'modal-cards';

    cards.forEach(card => {
      const cardEl = createCardElement(card, { playable: true });
      cardEl.addEventListener('click', () => {
        onPick(card);
        modal.remove();
      });
      cardGrid.appendChild(cardEl);
    });

    content.appendChild(cardGrid);

    const cancelBtn = document.createElement('button');
    cancelBtn.type = 'button';
    cancelBtn.className = 'btn btn--secondary';
    cancelBtn.textContent = 'Cancel';
    cancelBtn.addEventListener('click', () => modal.remove());
    content.appendChild(cancelBtn);

    modal.addEventListener('click', e => {
      if (e.target === modal) modal.remove();
    });

    modal.appendChild(content);
    document.getElementById('game-container').appendChild(modal);
  }

  // ─── Utility ────────────────────────────────────────────────────
  function capitalise(str) {
    return str.charAt(0).toUpperCase() + str.slice(1);
  }

  // ─── Public API ─────────────────────────────────────────────────
  return {
    cacheRefs,
    showScreen,
    renderTitleMeta,
    updateMuteButton,
    updateHUD,
    renderMap,
    renderEnemies,
    renderHand,
    updateCombatInfo,
    updateProbeStatus,
    renderReward,
    renderShop,
    renderEvent,
    renderEventResult,
    renderGameOver,
    renderVictory,
    flashScreen,
    shakeElement,
    floatingText,
    getCombatPoint,
    getEnemyRectMap,
    spawnSignalBeam,
    spawnImpactBurst,
    spawnProbePulse,
    spawnFloatingPopup,
    markEnemyHit,
    markEnemyActing,
    clearOpenTooltips,
    hasOpenModal,
    closeModals,
    showDeckInspector,
    showRemoveCardPicker,
    createCardElement,
  };
})();

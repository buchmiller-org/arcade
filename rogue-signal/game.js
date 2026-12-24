/* ============================================
   Rogue Signal — Main Game Controller
   Initialization, event wiring, screen flow,
   keyboard shortcuts, audio & VFX playback
   ============================================ */

/* global RSData, RSEngine, RSRender, RSAudio */

window.RSGame = (() => {
  'use strict';

  let currentEvent = null;
  let currentShopData = null;
  let rewardChoices = null;
  let selectedEnemyUid = null;
  let isEnemyTurnInProgress = false;
  let isCombatLocked = false;
  let resizeTimer = null;

  // ─── Initialization ─────────────────────────────────────────────
  function init() {
    RSRender.cacheRefs();
    bindButtons();
    syncMuteUI();
    bindGlobalEvents();
    showTitleScreen();
  }

  function bindButtons() {
    document.getElementById('btn-resume').addEventListener('click', resumeSavedRun);
    document.getElementById('btn-start').addEventListener('click', startGame);
    document.getElementById('btn-retry').addEventListener('click', startGame);
    document.getElementById('btn-play-again').addEventListener('click', startGame);
    document.getElementById('btn-end-turn').addEventListener('click', endTurn);
    document.getElementById('btn-skip-reward').addEventListener('click', skipReward);
    document.getElementById('btn-leave-shop').addEventListener('click', leaveShop);
    document.getElementById('btn-mute').addEventListener('click', toggleMute);

    document.getElementById('btn-inspect-deck').addEventListener('click', () => openInspector('deck'));
    document.getElementById('draw-pile-info').addEventListener('click', () => openInspector('draw'));
    document.getElementById('discard-pile-info').addEventListener('click', () => openInspector('discard'));
  }

  function bindGlobalEvents() {
    const unlockOnce = () => {
      RSAudio.unlock();
    };
    window.addEventListener('pointerdown', unlockOnce, { passive: true });
    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('click', () => {
      RSRender.clearOpenTooltips();
    });
    window.addEventListener('resize', () => {
      const s = RSEngine.getState();
      if (s && s.screen === 'map') {
        clearTimeout(resizeTimer);
        resizeTimer = setTimeout(() => RSRender.renderMap(handleNodeClick), 120);
      }
    });
  }

  function showTitleScreen() {
    RSRender.renderTitleMeta(
      RSEngine.getSavedRunSummary(),
      RSEngine.getCareer(),
      RSEngine.getTotalUniqueCards()
    );
    RSRender.showScreen('title');
  }

  function syncMuteUI() {
    RSRender.updateMuteButton(RSAudio.isMuted());
  }

  function toggleMute() {
    RSAudio.unlock();
    const muted = RSAudio.toggleMute();
    syncMuteUI();
    if (!muted) RSAudio.playClick();
  }

  function openInspector(tab) {
    RSAudio.unlock();
    RSAudio.playClick();
    RSRender.showDeckInspector(tab);
  }

  // ─── Keyboard Shortcuts ─────────────────────────────────────────
  function handleKeyDown(e) {
    RSAudio.unlock();
    if (e.metaKey || e.ctrlKey || e.altKey) return;

    const key = e.key;
    if (key === 'm' || key === 'M') {
      e.preventDefault();
      toggleMute();
      return;
    }

    if (key === 'Escape') {
      if (RSRender.hasOpenModal()) {
        e.preventDefault();
        RSAudio.playClick();
        RSRender.closeModals();
      }
      return;
    }

    const s = RSEngine.getState();
    if (!s || !s.screen) return;

    if (key === 'd' || key === 'D') {
      if (['map', 'combat', 'reward', 'shop', 'event'].includes(s.screen)) {
        e.preventDefault();
        if (RSRender.hasOpenModal()) {
          RSAudio.playClick();
          RSRender.closeModals();
        } else {
          openInspector('deck');
        }
      }
      return;
    }

    if (s.screen !== 'combat' || RSRender.hasOpenModal() || isEnemyTurnInProgress || isCombatLocked) {
      return;
    }

    if (key >= '1' && key <= '9') {
      const idx = Number(key) - 1;
      const card = s.hand[idx];
      if (!card) return;
      e.preventDefault();
      const cardEl = document.querySelector(`#hand-area .card[data-uid="${card.uid}"]`);
      if (card.cost > s.energy) {
        RSAudio.playError();
        RSRender.shakeElement(document.getElementById('combat-energy'), 4, 220);
        if (cardEl) RSRender.shakeElement(cardEl, 4, 220);
        return;
      }
      onCardClick(card.uid, selectedEnemyUid, cardEl);
      return;
    }

    if (key === 'e' || key === 'E') {
      e.preventDefault();
      endTurn();
      return;
    }

    if (key === 'Tab' || key === 'ArrowLeft' || key === 'ArrowRight') {
      const alive = s.enemies.filter(en => en.hp > 0);
      if (alive.length > 1) {
        e.preventDefault();
        const curIdx = alive.findIndex(en => en.uid === selectedEnemyUid);
        const dir = key === 'ArrowLeft' ? -1 : 1;
        const nextIdx = (Math.max(0, curIdx) + dir + alive.length) % alive.length;
        selectedEnemyUid = alive[nextIdx].uid;
        s.selectedEnemyUid = selectedEnemyUid;
        RSAudio.playHover();
        highlightSelectedEnemy();
      }
    }
  }

  // ─── Game Flow ──────────────────────────────────────────────────
  function startGame() {
    RSAudio.unlock();
    RSAudio.playClick();
    RSEngine.clearSavedRun();
    RSEngine.newGame();
    RSRender.updateHUD();
    goToMap();
  }

  function resumeSavedRun() {
    RSAudio.unlock();
    RSAudio.playClick();
    const s = RSEngine.loadSavedRun();
    if (!s) {
      showTitleScreen();
      return;
    }

    rewardChoices = s.rewardChoices || null;
    currentShopData = s.currentShopData || null;
    currentEvent = s.currentEvent || null;
    selectedEnemyUid = s.selectedEnemyUid || null;
    isEnemyTurnInProgress = false;
    isCombatLocked = false;

    RSRender.updateHUD();

    switch (s.screen) {
      case 'combat':
        RSRender.showScreen('combat');
        if (!selectedEnemyUid && s.enemies.length > 0) {
          selectedEnemyUid = s.enemies[0].uid;
        }
        refreshCombat();
        break;
      case 'reward':
        if (Array.isArray(rewardChoices) && rewardChoices.length > 0) {
          RSRender.showScreen('reward');
          RSRender.renderReward(rewardChoices, onRewardPick);
        } else {
          goToMap();
        }
        break;
      case 'shop':
        if (currentShopData) {
          RSRender.showScreen('shop');
          RSRender.renderShop(currentShopData, {
            onBuyCard: handleBuyCard,
            onRemoveCard: handleRemoveCard,
            onHeal: handleShopHeal,
          });
        } else {
          goToMap();
        }
        break;
      case 'event':
        if (currentEvent) {
          RSRender.showScreen('event');
          RSRender.renderEvent(currentEvent, handleEventChoice);
          if (s.eventResultText) {
            RSRender.renderEventResult(s.eventResultText);
          }
        } else {
          goToMap();
        }
        break;
      default:
        goToMap();
        break;
    }
  }

  function goToMap() {
    const s = RSEngine.getState();
    s.screen = 'map';
    s.rewardChoices = null;
    s.currentShopData = null;
    s.currentEvent = null;
    s.eventResultText = null;
    RSRender.showScreen('map');
    RSRender.renderMap(handleNodeClick);
    RSRender.updateHUD();
    RSEngine.saveRun();
  }

  function handleNodeClick(nodeId) {
    RSAudio.unlock();
    const node = RSEngine.selectNode(nodeId);
    if (!node) return;
    RSAudio.playClick();

    const type = node.type;

    switch (type) {
      case RSData.NODE_TYPES.START:
        goToMap();
        break;

      case RSData.NODE_TYPES.COMBAT:
      case RSData.NODE_TYPES.ELITE:
      case RSData.NODE_TYPES.BOSS:
        RSEngine.startCombat(type);
        enterCombat();
        break;

      case RSData.NODE_TYPES.EVENT:
        enterEvent();
        break;

      case RSData.NODE_TYPES.SHOP:
        enterShop();
        break;

      default:
        goToMap();
    }
  }

  // ─── Combat Flow ───────────────────────────────────────────────
  function enterCombat() {
    selectedEnemyUid = null;
    isEnemyTurnInProgress = false;
    isCombatLocked = false;
    RSRender.showScreen('combat');

    const s = RSEngine.getState();
    if (s.enemies.length > 0) {
      selectedEnemyUid = s.enemies[0].uid;
      s.selectedEnemyUid = selectedEnemyUid;
    }
    refreshCombat();
    RSAudio.playDraw(s.hand.length);

    if (hasHeavyIntent(s.enemies)) {
      setTimeout(() => RSAudio.playEnemyIntentWarning(), 180);
    }

    RSEngine.saveRun();
  }

  function hasHeavyIntent(enemies) {
    return enemies.some(en => {
      if (en.hp <= 0 || !en.intent) return false;
      if (en.intent.type === 'attack') {
        const weakMod = en.weak > 0 ? 0.75 : 1;
        const dmg = Math.round(en.intent.value * weakMod) + en.buffStacks * 2;
        return dmg >= 14;
      }
      return Boolean(en.boss && en.intent.type === 'buff');
    });
  }

  function refreshCombat() {
    RSRender.renderEnemies(onEnemyClick);
    RSRender.renderHand(onCardClick, () => selectedEnemyUid);
    RSRender.updateCombatInfo();
    RSRender.updateHUD();
    highlightSelectedEnemy();
  }

  function onEnemyClick(enemyUid) {
    selectedEnemyUid = enemyUid;
    RSEngine.getState().selectedEnemyUid = enemyUid;
    RSAudio.playHover();
    highlightSelectedEnemy();
  }

  function highlightSelectedEnemy() {
    document.querySelectorAll('.enemy').forEach(el => {
      el.classList.toggle('enemy--selected', el.dataset.uid === selectedEnemyUid);
    });
  }

  function onCardClick(cardUid, _enemyUid, sourceCardEl) {
    if (isEnemyTurnInProgress || isCombatLocked) return;

    const s = RSEngine.getState();
    const card = s.hand.find(c => c.uid === cardUid);
    if (!card) return;

    if (card.cost > s.energy) {
      RSAudio.playError();
      RSRender.shakeElement(document.getElementById('combat-energy'), 4, 220);
      if (sourceCardEl) RSRender.shakeElement(sourceCardEl, 4, 220);
      return;
    }

    // Snapshot DOM coordinates before state mutates
    const enemyRects = RSRender.getEnemyRectMap();
    const probePoint = RSRender.getCombatPoint(document.getElementById('probe-status'));
    const cardPoint = sourceCardEl ? RSRender.getCombatPoint(sourceCardEl) : null;
    const originPoint = cardPoint || probePoint;
    const bossUids = new Set(s.enemies.filter(en => en.boss).map(en => en.uid));

    const targetUid = RSEngine.cardNeedsTarget(card)
      ? (selectedEnemyUid || (s.enemies[0] && s.enemies[0].uid))
      : selectedEnemyUid;

    const result = RSEngine.playCard(cardUid, targetUid);
    if (!result.success) return;

    RSAudio.playCard(card);

    // Trigger directional signal VFX & floating popups
    const damagedUids = new Set();
    let hitIndex = 0;

    (result.events || []).forEach(ev => {
      if (ev.kind === 'damage') {
        const pt = enemyRects[ev.targetUid];
        const delay = hitIndex * 85;
        hitIndex++;
        if (ev.amount > 0) damagedUids.add(ev.targetUid);

        setTimeout(() => {
          if (pt && originPoint) {
            const beamStyle = card.effect.random ? 'lightning' : (card.effect.aoe ? 'emp' : 'laser');
            RSRender.spawnSignalBeam(originPoint, pt, beamStyle);
            const sparkColor = card.effect.random ? '#38bdf8' : '#fb923c';
            RSRender.spawnImpactBurst(pt.cx, pt.cy, sparkColor, 8);
            if (ev.amount > 0) {
              RSRender.spawnFloatingPopup(pt.cx, pt.top + 8, `-${ev.amount}`, 'damage');
            } else if (ev.blocked > 0) {
              RSRender.spawnFloatingPopup(pt.cx, pt.top + 8, 'BLOCKED', 'blocked');
            }
          }
          if (ev.killed) {
            RSAudio.playEnemyDefeat(bossUids.has(ev.targetUid));
            if (pt) RSRender.spawnImpactBurst(pt.cx, pt.cy, '#facc15', 12);
          }
        }, delay);
      } else if (ev.kind === 'weak') {
        const pt = enemyRects[ev.targetUid];
        if (pt && originPoint) {
          RSRender.spawnSignalBeam(originPoint, pt, 'jam');
          RSRender.spawnImpactBurst(pt.cx, pt.cy, '#a855f7', 6);
          RSRender.spawnFloatingPopup(pt.cx, pt.top + 10, `WEAK +${ev.amount}`, 'weak');
        }
      } else if (ev.kind === 'block' && ev.amount > 0) {
        RSRender.spawnProbePulse('#38bdf8');
        if (probePoint) {
          RSRender.spawnFloatingPopup(probePoint.cx, probePoint.top, `+${ev.amount} 🛡`, 'block');
        }
      } else if (ev.kind === 'heal' && ev.amount > 0) {
        RSRender.spawnProbePulse('#06d6a0');
        if (probePoint) {
          RSRender.spawnFloatingPopup(probePoint.cx, probePoint.top - 8, `+${ev.amount} ❤️`, 'heal');
        }
      } else if (ev.kind === 'energy' && ev.amount > 0) {
        RSRender.spawnProbePulse('#facc15');
        if (probePoint) {
          RSRender.spawnFloatingPopup(probePoint.cx, probePoint.top - 10, `+${ev.amount} ⚡`, 'energy');
        }
      } else if (ev.kind === 'draw' && ev.count > 0) {
        setTimeout(() => RSAudio.playDraw(ev.count), 70);
      }
    });

    // Combat ended? Lock immediately so extra clicks/hotkeys cannot double-trigger
    if (result.combatEnd && result.victory) {
      isCombatLocked = true;
      document.getElementById('btn-end-turn').disabled = true;
      RSRender.renderEnemies(onEnemyClick);
      RSRender.renderHand(() => {}, () => null);
      RSRender.updateCombatInfo();
      RSRender.updateHUD();
      const victoryDelay = Math.max(460, hitIndex * 85 + 260);
      setTimeout(() => combatVictory(), victoryDelay);
      return;
    }

    // Re-select enemy if current one died
    const alive = RSEngine.getState().enemies.filter(e => e.hp > 0);
    if (alive.length > 0 && !alive.find(e => e.uid === selectedEnemyUid)) {
      selectedEnemyUid = alive[0].uid;
      RSEngine.getState().selectedEnemyUid = selectedEnemyUid;
    }

    refreshCombat();

    damagedUids.forEach(uid => {
      if (alive.find(e => e.uid === uid)) {
        RSRender.markEnemyHit(uid);
      }
    });

    RSEngine.saveRun();
  }

  function endTurn() {
    if (isEnemyTurnInProgress || isCombatLocked) return;
    isEnemyTurnInProgress = true;
    RSAudio.playEndTurn();

    document.getElementById('btn-end-turn').disabled = true;

    // Snapshot enemy & probe positions before enemyTurn updates intents/state
    const enemyRects = RSRender.getEnemyRectMap();
    const probeEl = document.getElementById('probe-status');
    const probePoint = RSRender.getCombatPoint(probeEl);
    const energyEl = document.getElementById('combat-energy');
    const energyPoint = RSRender.getCombatPoint(energyEl);

    const result = RSEngine.enemyTurn();

    let delay = 140;
    result.results.forEach(res => {
      setTimeout(() => {
        const pt = enemyRects[res.enemyUid];
        RSRender.markEnemyActing(res.enemyUid);

        if (res.type === 'attack') {
          if (pt && probePoint) {
            RSRender.spawnSignalBeam(pt, probePoint, 'enemy-attack');
          }
          RSAudio.playEnemyAttack(res.actualDamage, res.blockedDamage);

          if (res.actualDamage > 0) {
            RSRender.flashScreen('rgba(239, 68, 68, 0.18)', 220);
            RSRender.shakeElement(probeEl, 6, 260);
            if (probePoint) {
              RSRender.spawnImpactBurst(probePoint.cx, probePoint.cy, '#ef4444', 9);
              RSRender.spawnFloatingPopup(probePoint.cx, probePoint.top, `-${res.actualDamage}`, 'damage');
            }
          } else if (res.blockedDamage > 0) {
            RSRender.spawnProbePulse('#38bdf8');
            if (probePoint) {
              RSRender.spawnFloatingPopup(probePoint.cx, probePoint.top, '🛡 BLOCKED', 'blocked');
            }
          }
          const st = RSEngine.getState();
          RSRender.updateProbeStatus(res.probeHpAfter, st.maxHp, res.probeBlockAfter);
        } else if (res.type === 'defend') {
          RSAudio.playEnemyDefend();
          if (pt) {
            RSRender.spawnFloatingPopup(pt.cx, pt.top + 8, `+${res.value} 🛡`, 'block');
          }
        } else if (res.type === 'buff') {
          RSAudio.playEnemyBuff();
          if (pt) {
            RSRender.spawnFloatingPopup(pt.cx, pt.top + 8, '⚡ CHARGED', 'buff');
          }
        } else if (res.type === 'debuff') {
          RSAudio.playEnemyDebuff();
          RSRender.flashScreen('rgba(168, 85, 247, 0.16)', 240);
          if (pt && energyPoint) {
            RSRender.spawnSignalBeam(pt, energyPoint, 'enemy-debuff');
            RSRender.spawnFloatingPopup(energyPoint.cx, energyPoint.top, `-${res.value} ⚡ JAM`, 'jam');
          }
        }
      }, delay);
      delay += 420;
    });

    setTimeout(() => {
      isEnemyTurnInProgress = false;
      document.getElementById('btn-end-turn').disabled = false;

      if (result.playerDead) {
        gameOver();
        return;
      }

      const st = RSEngine.getState();
      refreshCombat();
      if (result.drawnCount > 0) RSAudio.playDraw(result.drawnCount);
      if (hasHeavyIntent(st.enemies)) {
        setTimeout(() => RSAudio.playEnemyIntentWarning(), 180);
      }
      RSEngine.saveRun();
    }, delay + 180);
  }

  function combatVictory() {
    isCombatLocked = false;
    document.getElementById('btn-end-turn').disabled = false;

    const reward = RSEngine.endCombat();
    rewardChoices = reward.cardChoices;

    const s = RSEngine.getState();
    s.rewardChoices = rewardChoices;

    if (reward.wasBoss) {
      const won = RSEngine.advanceSector();
      if (won) {
        RSEngine.clearSavedRun();
        RSEngine.recordRunEnd({ won: true, sector: s.sector, nodesCleared: s.nodesCleared });
        RSAudio.playVictory();
        RSRender.renderVictory();
        RSRender.showScreen('victory');
        return;
      }
      RSAudio.playSectorClear();
    } else {
      RSAudio.playReward();
    }

    s.screen = 'reward';
    RSRender.showScreen('reward');
    RSRender.renderReward(rewardChoices, onRewardPick);
    RSRender.updateHUD();
    RSEngine.saveRun();
  }

  function onRewardPick(card) {
    RSAudio.playClick();
    RSEngine.addCardToDeck(card);
    RSRender.updateHUD();
    goToMap();
  }

  function skipReward() {
    RSAudio.playClick();
    goToMap();
  }

  // ─── Event Flow ────────────────────────────────────────────────
  function enterEvent() {
    currentEvent = RSEngine.getRandomEvent();
    const s = RSEngine.getState();
    s.screen = 'event';
    s.currentEvent = currentEvent;
    s.eventResultText = null;
    RSRender.showScreen('event');
    RSRender.renderEvent(currentEvent, handleEventChoice);
    RSRender.updateHUD();
    RSEngine.saveRun();
  }

  function handleEventChoice(choiceIdx) {
    RSAudio.playClick();
    const result = RSEngine.resolveEvent(choiceIdx, currentEvent);

    const parts = [];
    if (result.credits) parts.push(`Gained ${result.credits} credits.`);
    if (result.heal) parts.push(`Healed ${result.heal} HP.`);
    if (result.damage) parts.push(`Took ${result.damage} damage.`);
    if (result.card) parts.push(`Got card: ${result.card.name}.`);
    if (result.duplicated) parts.push(`Duplicated: ${result.duplicated}.`);
    if (result.removed) parts.push(`Removed: ${result.removed}.`);
    if (parts.length === 0) parts.push('Nothing happened.');

    RSRender.updateHUD();

    if (result.playerDead) {
      setTimeout(() => gameOver(), 800);
      RSRender.renderEventResult(parts.join(' ') + ' The probe is destroyed!');
      return;
    }

    const msg = parts.join(' ');
    RSEngine.getState().eventResultText = msg;
    RSEngine.saveRun();
    RSRender.renderEventResult(msg);
  }

  function returnToMap() {
    RSAudio.playClick();
    goToMap();
  }

  // ─── Shop Flow ─────────────────────────────────────────────────
  function enterShop() {
    currentShopData = RSEngine.generateShop();
    const s = RSEngine.getState();
    s.screen = 'shop';
    s.currentShopData = currentShopData;
    RSRender.showScreen('shop');
    RSRender.renderShop(currentShopData, {
      onBuyCard: handleBuyCard,
      onRemoveCard: handleRemoveCard,
      onHeal: handleShopHeal,
    });
    RSRender.updateHUD();
    RSEngine.saveRun();
  }

  function handleBuyCard(card) {
    const success = RSEngine.buyCard(card);
    if (success) {
      RSAudio.playBuy();
      RSRender.updateHUD();
      RSEngine.saveRun();
    } else {
      RSAudio.playError();
    }
    return success;
  }

  function handleRemoveCard(price) {
    const s = RSEngine.getState();
    if (s.credits < price) {
      RSAudio.playError();
      return;
    }

    RSRender.showRemoveCardPicker(s.deck, (card) => {
      if (RSEngine.removeCard(card.uid)) {
        s.credits -= price;
        RSAudio.playBuy();
        RSRender.updateHUD();
        RSEngine.saveRun();
        RSRender.renderShop(currentShopData, {
          onBuyCard: handleBuyCard,
          onRemoveCard: handleRemoveCard,
          onHeal: handleShopHeal,
        });
      }
    });
  }

  function handleShopHeal(price, amount) {
    const success = RSEngine.buyHeal(price, amount);
    if (success) {
      RSAudio.playBuy();
      RSRender.updateHUD();
      RSEngine.saveRun();
    } else {
      RSAudio.playError();
    }
    return success;
  }

  function leaveShop() {
    RSAudio.playClick();
    goToMap();
  }

  // ─── Game Over ─────────────────────────────────────────────────
  function gameOver() {
    const s = RSEngine.getState();
    RSEngine.clearSavedRun();
    RSEngine.recordRunEnd({ won: false, sector: s.sector, nodesCleared: s.nodesCleared });
    RSAudio.playGameOver();
    RSRender.renderGameOver();
    RSRender.showScreen('gameover');
  }

  // ─── Public API ─────────────────────────────────────────────────
  return {
    init,
    returnToMap,
  };
})();

// Boot on DOM ready
document.addEventListener('DOMContentLoaded', () => RSGame.init());

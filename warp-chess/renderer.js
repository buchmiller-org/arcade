/**
 * Warp Chess — Board, Portal Preview, SVG Warp Beam & Material Renderer
 * Exposed as window.WC.Renderer.
 */
(function () {
  'use strict';

  const WC = (window.WC = window.WC || {});
  const { Portals } = WC;

  const SVG_NS = 'http://www.w3.org/2000/svg';
  let activeWarpTimer = 0;

  function squareCenter(sq) {
    const c = Portals.squareToCoords(sq);
    if (!c) return { x: 400, y: 400 };
    return { x: c.f * 100 + 50, y: c.r * 100 + 50 };
  }

  function curvedArcPath(p1, p2, bendSign) {
    const mx = (p1.x + p2.x) * 0.5;
    const my = (p1.y + p2.y) * 0.5;
    const dx = p2.x - p1.x;
    const dy = p2.y - p1.y;
    const len = Math.hypot(dx, dy) || 1;
    const nx = -dy / len;
    const ny = dx / len;
    const curve = Math.min(110, Math.max(40, len * 0.24)) * (bendSign || 1);
    const cx = mx + nx * curve;
    const cy = my + ny * curve;
    return { d: `M ${p1.x} ${p1.y} Q ${cx} ${cy} ${p2.x} ${p2.y}`, cx, cy };
  }

  function svgEl(tag, attrs) {
    const el = document.createElementNS(SVG_NS, tag);
    for (const k in attrs) {
      el.setAttribute(k, String(attrs[k]));
    }
    return el;
  }

  function renderSvgOverlay(svgElNode, portals, previewMoves) {
    if (!svgElNode) return;
    svgElNode.innerHTML = '';
    if (!portals || !portals.A || !portals.B) return;

    const pA = squareCenter(portals.A);
    const pB = squareCenter(portals.B);

    // Subtle ambient quantum tether linking Portal A and Portal B
    const linkCurve = curvedArcPath(pA, pB, 1);
    svgElNode.appendChild(svgEl('path', {
      d: linkCurve.d,
      fill: 'none',
      stroke: 'rgba(76, 29, 149, 0.6)',
      'stroke-width': 4,
      'stroke-dasharray': '8 8',
      'stroke-linecap': 'round',
    }));

    // Portal-exit preview arcs for selected piece
    if (previewMoves && previewMoves.length) {
      for (let i = 0; i < previewMoves.length; i++) {
        const m = previewMoves[i];
        const entryPt = squareCenter(m.originPortal);
        const exitTarget = m.willWarp
          ? m.exitSquare
          : (m.originPortal === portals.A ? portals.B : portals.A);
        const exitPt = squareCenter(exitTarget);
        const sign = m.originPortal === portals.A ? 1 : -1;
        const arc = curvedArcPath(entryPt, exitPt, sign);

        let strokeColor = '#38bdf8';
        if (m.willTelefrag) strokeColor = '#f472b6';
        else if (m.willFizzle) strokeColor = '#94a3b8';

        svgElNode.appendChild(svgEl('path', {
          d: arc.d,
          fill: 'none',
          stroke: strokeColor,
          'stroke-opacity': 0.28,
          'stroke-width': 10,
          'stroke-linecap': 'round',
        }));

        svgElNode.appendChild(svgEl('path', {
          d: arc.d,
          class: 'wc-preview-arc',
          fill: 'none',
          stroke: strokeColor,
          'stroke-width': 3.5,
          'stroke-dasharray': m.willFizzle ? '4 8' : '10 6',
          'stroke-linecap': 'round',
        }));

        // Exit beacon ring
        svgElNode.appendChild(svgEl('circle', {
          cx: exitPt.x,
          cy: exitPt.y,
          r: 36,
          fill: 'none',
          stroke: strokeColor,
          'stroke-width': 3,
          'stroke-dasharray': m.willFizzle ? '4 6' : 'none',
          opacity: 0.85,
        }));
      }
    }
  }

  function renderBoard(boardEl, svgElNode, state) {
    const {
      parsed,
      portals,
      selectedSquare,
      legalMovesForSelection,
      hoveredSquare,
      lastMove,
      inCheckColor,
      kbCursor,
      onSquareClick,
      onSquareHover,
    } = state;

    const legalByDest = new Map();
    if (legalMovesForSelection) {
      for (let i = 0; i < legalMovesForSelection.length; i++) {
        const m = legalMovesForSelection[i];
        if (!legalByDest.has(m.to)) {
          legalByDest.set(m.to, m);
        }
      }
    }

    // Determine which portal-exit previews to display
    const portalCandidates = [];
    legalByDest.forEach((m) => {
      if (m.willWarp || m.willFizzle) portalCandidates.push(m);
    });

    let previewMoves = portalCandidates;
    if (hoveredSquare && legalByDest.has(hoveredSquare)) {
      const hm = legalByDest.get(hoveredSquare);
      if (hm.willWarp || hm.willFizzle) {
        previewMoves = [hm];
      }
    }

    const exitPreviewMap = new Map();
    for (let i = 0; i < previewMoves.length; i++) {
      const m = previewMoves[i];
      const targetSq = m.willWarp
        ? m.exitSquare
        : (m.originPortal === portals.A ? portals.B : portals.A);
      exitPreviewMap.set(targetSq, m);
    }

    boardEl.innerHTML = '';
    const board = parsed.board;

    for (let r = 0; r < 8; r++) {
      for (let f = 0; f < 8; f++) {
        const sqId = Portals.coordsToSquare(f, r);
        const sqEl = document.createElement('div');
        sqEl.className = 'square ' + ((f + r) % 2 === 0 ? 'light' : 'dark');
        sqEl.dataset.square = sqId;
        sqEl.setAttribute('role', 'gridcell');

        // Edge coordinate labels
        if (r === 7) {
          const fileLbl = document.createElement('span');
          fileLbl.className = 'sq-coord sq-coord--file';
          fileLbl.textContent = Portals.FILES[f];
          sqEl.appendChild(fileLbl);
        }
        if (f === 0) {
          const rankLbl = document.createElement('span');
          rankLbl.className = 'sq-coord sq-coord--rank';
          rankLbl.textContent = String(8 - r);
          sqEl.appendChild(rankLbl);
        }

        // Portals
        let portalLabel = '';
        if (portals && sqId === portals.A) {
          const pEl = document.createElement('div');
          pEl.className = 'portal portal-a';
          pEl.setAttribute('aria-hidden', 'true');
          sqEl.appendChild(pEl);
          const tagEl = document.createElement('span');
          tagEl.className = 'portal-tag portal-tag--a';
          tagEl.setAttribute('aria-hidden', 'true');
          tagEl.textContent = 'A';
          sqEl.appendChild(tagEl);
          portalLabel = ', Portal A';
        } else if (portals && sqId === portals.B) {
          const pEl = document.createElement('div');
          pEl.className = 'portal portal-b';
          pEl.setAttribute('aria-hidden', 'true');
          sqEl.appendChild(pEl);
          const tagEl = document.createElement('span');
          tagEl.className = 'portal-tag portal-tag--b';
          tagEl.setAttribute('aria-hidden', 'true');
          tagEl.textContent = 'B';
          sqEl.appendChild(tagEl);
          portalLabel = ', Portal B';
        }

        // Last move trail
        if (lastMove) {
          if (lastMove.from === sqId) sqEl.classList.add('last-from');
          if (lastMove.to === sqId) sqEl.classList.add('last-to');
          if (lastMove.willWarp && lastMove.exitSquare === sqId) sqEl.classList.add('last-warp');
          if ((lastMove.capturedDirect && !lastMove.willWarp && lastMove.to === sqId) ||
              (lastMove.willTelefrag && lastMove.exitSquare === sqId)) {
            sqEl.classList.add('last-capture');
          }
        }

        // Selected square
        if (selectedSquare === sqId) {
          sqEl.classList.add('selected');
        }

        // Keyboard cursor
        if (kbCursor === sqId) {
          sqEl.classList.add('kb-cursor');
        }

        // Legal destinations
        const legalMove = legalByDest.get(sqId);
        if (legalMove) {
          if (legalMove.willWarp || legalMove.willFizzle) {
            sqEl.classList.add('highlight-warp');
            if (legalMove.willTelefrag) sqEl.classList.add('highlight-telefrag');
          } else if (legalMove.capturedDirect) {
            sqEl.classList.add('highlight-capture');
          } else {
            sqEl.classList.add('highlight');
          }
        }

        // Portal-exit preview indicators
        const preview = exitPreviewMap.get(sqId);
        if (preview) {
          if (preview.willTelefrag) {
            sqEl.classList.add('warp-preview-telefrag');
          } else if (preview.willFizzle) {
            sqEl.classList.add('warp-preview-fizzle');
          } else {
            sqEl.classList.add('warp-preview-exit');
          }
          const badge = document.createElement('span');
          badge.className = 'warp-badge';
          badge.textContent = preview.willTelefrag ? 'TELEFRAG' : preview.willFizzle ? 'BLOCKED' : 'EXIT';
          sqEl.appendChild(badge);
        }

        // Piece
        const piece = board[r][f];
        let pieceLabel = '';
        if (piece) {
          if (piece.type === 'k' && piece.color === inCheckColor) {
            sqEl.classList.add('in-check');
          }
          const pieceEl = document.createElement('div');
          pieceEl.className = 'piece ' + (piece.color === 'w' ? 'white' : 'black');
          const symKey = piece.color === 'w' ? piece.type.toUpperCase() : piece.type;
          // Solid glyph for both colors (color/contrast handled in CSS); \uFE0E forces text presentation
          pieceEl.textContent = Portals.PIECE_SYMBOLS[piece.type] + '\uFE0E';
          sqEl.appendChild(pieceEl);
          pieceLabel = `, ${piece.color === 'w' ? 'White' : 'Black'} ${Portals.PIECE_NAMES[piece.type]}`;
        }

        sqEl.setAttribute('aria-label', `${sqId}${pieceLabel}${portalLabel}`);

        sqEl.addEventListener('click', () => {
          if (onSquareClick) onSquareClick(sqId);
        });
        sqEl.addEventListener('pointerenter', () => {
          if (onSquareHover) onSquareHover(sqId);
        });
        boardEl.appendChild(sqEl);
      }
    }

    renderSvgOverlay(svgElNode, portals, previewMoves);
  }

  function cancelWarpAnimation(svgElNode) {
    if (activeWarpTimer) {
      clearTimeout(activeWarpTimer);
      activeWarpTimer = 0;
    }
    if (svgElNode) {
      const beams = svgElNode.querySelectorAll('.wc-warp-fx');
      beams.forEach((b) => b.remove());
    }
  }

  /**
   * Play a crisp 460ms SVG energy beam + piece warp transition between portals.
   * Safe to cancel via cancelWarpAnimation().
   */
  function animateWarp(boardEl, svgElNode, entryPortal, exitPortal, opts, onComplete) {
    cancelWarpAnimation(svgElNode);

    const isTelefrag = !!(opts && opts.isTelefrag);
    const isFizzle = !!(opts && opts.isFizzle);

    const entrySqEl = boardEl.querySelector(`[data-square="${entryPortal}"]`);
    const entryPiece = entrySqEl ? entrySqEl.querySelector('.piece') : null;
    if (entryPiece) {
      entryPiece.classList.add(isFizzle ? 'fizzling' : 'teleporting');
    }

    if (svgElNode && !isFizzle) {
      const p1 = squareCenter(entryPortal);
      const p2 = squareCenter(exitPortal);
      const arc = curvedArcPath(p1, p2, 1);
      const beamColor = isTelefrag ? '#f472b6' : '#06d6a0';

      const g = svgEl('g', { class: 'wc-warp-fx' });

      // Wide outer bloom
      g.appendChild(svgEl('path', {
        d: arc.d,
        fill: 'none',
        stroke: beamColor,
        'stroke-opacity': 0.35,
        'stroke-width': 18,
        'stroke-linecap': 'round',
      }));

      // Animated bright core beam
      const core = svgEl('path', {
        d: arc.d,
        class: 'wc-beam-core',
        fill: 'none',
        stroke: '#ffffff',
        'stroke-width': 5,
        'stroke-linecap': 'round',
      });
      g.appendChild(core);

      // Exit shockwave ring
      g.appendChild(svgEl('circle', {
        cx: p2.x,
        cy: p2.y,
        r: 42,
        class: 'wc-exit-pulse',
        fill: 'none',
        stroke: beamColor,
        'stroke-width': 5,
      }));

      if (isTelefrag) {
        g.appendChild(svgEl('circle', {
          cx: p2.x,
          cy: p2.y,
          r: 28,
          class: 'wc-telefrag-ring',
          fill: 'rgba(244, 114, 182, 0.3)',
          stroke: '#facc15',
          'stroke-width': 3,
        }));
      }

      svgElNode.appendChild(g);
    }

    const duration = isFizzle ? 260 : 460;
    activeWarpTimer = setTimeout(() => {
      activeWarpTimer = 0;
      if (onComplete) onComplete();
    }, duration);
  }

  /** Slide a piece from -> to with a direction arrow so the move is easy to follow. */
  function animateMove(boardEl, svgElNode, move, durationMs, onComplete) {
    cancelWarpAnimation(svgElNode);
    const fromEl = boardEl.querySelector(`[data-square="${move.from}"]`);
    const toEl = boardEl.querySelector(`[data-square="${move.to}"]`);
    const pieceEl = fromEl ? fromEl.querySelector('.piece') : null;
    const isCapture = !!move.capturedDirect;

    if (fromEl) fromEl.classList.add('move-from');
    if (toEl) toEl.classList.add(isCapture ? 'move-capture-target' : 'move-to');

    if (svgElNode) {
      const p1 = squareCenter(move.from);
      const p2 = squareCenter(move.to);
      const dx = p2.x - p1.x;
      const dy = p2.y - p1.y;
      const len = Math.hypot(dx, dy) || 1;
      const ux = dx / len;
      const uy = dy / len;
      const nx = -uy;
      const ny = ux;
      const color = isCapture ? '#f43f5e' : '#facc15';
      const start = { x: p1.x + ux * 26, y: p1.y + uy * 26 };
      const tip = { x: p2.x - ux * 14, y: p2.y - uy * 14 };
      const base = { x: tip.x - ux * 30, y: tip.y - uy * 30 };

      const g = svgEl('g', { class: 'wc-warp-fx wc-move-arrow' });
      g.appendChild(svgEl('line', {
        x1: start.x, y1: start.y, x2: base.x, y2: base.y,
        stroke: color, 'stroke-width': 12, 'stroke-linecap': 'round', opacity: 0.85,
      }));
      g.appendChild(svgEl('polygon', {
        points: `${tip.x},${tip.y} ${base.x + nx * 20},${base.y + ny * 20} ${base.x - nx * 20},${base.y - ny * 20}`,
        fill: color, opacity: 0.9,
      }));
      svgElNode.appendChild(g);
    }

    const slideMs = Math.min(480, Math.round(durationMs * 0.55));
    if (pieceEl && fromEl && toEl) {
      const a = fromEl.getBoundingClientRect();
      const b = toEl.getBoundingClientRect();
      const tx = (b.left + b.width / 2) - (a.left + a.width / 2);
      const ty = (b.top + b.height / 2) - (a.top + a.height / 2);
      pieceEl.classList.add('sliding');
      pieceEl.style.transitionDuration = slideMs + 'ms';
      setTimeout(() => {
        pieceEl.style.transform = `translate(${tx}px, ${ty}px)`;
      }, 60);
      if (isCapture) {
        const victim = toEl.querySelector('.piece');
        if (victim) {
          setTimeout(() => victim.classList.add('captured-out'), slideMs * 0.7 + 60);
        }
      }
    }

    activeWarpTimer = setTimeout(() => {
      activeWarpTimer = 0;
      if (onComplete) onComplete();
    }, durationMs);
  }

  function fillCapturedPieces(el, list) {
    el.textContent = '';
    if (!list.length) {
      el.textContent = '—';
      return;
    }
    list.forEach((p) => {
      const s = document.createElement('span');
      s.className = 'cap-piece cap-piece--' + p.color;
      s.textContent = Portals.PIECE_SYMBOLS[p.type] + '\uFE0E';
      el.appendChild(s);
    });
  }

  function renderCaptured(capturedEl, material) {
    if (!capturedEl) return;
    capturedEl.innerHTML = '';

    const rowW = document.createElement('div');
    rowW.className = 'captured-row captured-row--w';
    const lblW = document.createElement('span');
    lblW.className = 'captured-row__label';
    lblW.textContent = 'W';
    rowW.title = 'White has captured these Black pieces' + (material.diff > 0 ? ` · White leads by ${material.diff} point${material.diff === 1 ? '' : 's'} of material` : '');
    rowW.setAttribute('aria-label', rowW.title);
    rowW.appendChild(lblW);
    const pcsW = document.createElement('span');
    pcsW.className = 'captured-row__pieces';
    fillCapturedPieces(pcsW, material.capturedByWhite);
    rowW.appendChild(pcsW);
    if (material.diff > 0) {
      const advW = document.createElement('span');
      advW.className = 'captured-row__adv';
      advW.textContent = '+' + material.diff;
      rowW.appendChild(advW);
    }

    const rowB = document.createElement('div');
    rowB.className = 'captured-row captured-row--b';
    const lblB = document.createElement('span');
    lblB.className = 'captured-row__label';
    lblB.textContent = 'B';
    rowB.title = 'Black has captured these White pieces' + (material.diff < 0 ? ` · Black leads by ${Math.abs(material.diff)} point${material.diff === -1 ? '' : 's'} of material` : '');
    rowB.setAttribute('aria-label', rowB.title);
    rowB.appendChild(lblB);
    const pcsB = document.createElement('span');
    pcsB.className = 'captured-row__pieces';
    fillCapturedPieces(pcsB, material.capturedByBlack);
    rowB.appendChild(pcsB);
    if (material.diff < 0) {
      const advB = document.createElement('span');
      advB.className = 'captured-row__adv';
      advB.textContent = '+' + Math.abs(material.diff);
      rowB.appendChild(advB);
    }

    capturedEl.appendChild(rowW);
    capturedEl.appendChild(rowB);
  }

  WC.Renderer = {
    renderBoard,
    animateWarp,
    animateMove,
    cancelWarpAnimation,
    renderCaptured,
  };
})();

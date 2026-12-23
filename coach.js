import { Chess } from 'https://cdn.jsdelivr.net/npm/chess.js@1.0.0/+esm';

const PIECE_VALUES = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 100 };
const FILES = 'abcdefgh';

function squareToCoords(sq, flipped) {
  const fileIdx = FILES.indexOf(sq[0]);
  const rankIdx = Number(sq[1]) - 1;
  const col = flipped ? 7 - fileIdx : fileIdx;
  const row = flipped ? rankIdx : 7 - rankIdx;
  return { x: (col + 0.5) * 12.5, y: (row + 0.5) * 12.5 };
}

export function drawBestMoveArrow(boardEl, uci, flipped) {
  let svg = boardEl.querySelector('svg.arrow-layer');
  if (!svg) {
    svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 0 100 100');
    svg.classList.add('arrow-layer');
    svg.style.cssText =
      'inset:0;width:100%;height:100%;pointer-events:none;position:absolute;top:0;left:0;z-index:5;';
    const defs = document.createElementNS('http://www.w3.org/2000/svg', 'defs');
    const marker = document.createElementNS('http://www.w3.org/2000/svg', 'marker');
    marker.setAttribute('id', 'arrowhead');
    marker.setAttribute('markerWidth', '4');
    marker.setAttribute('markerHeight', '4');
    marker.setAttribute('refX', '2.5');
    marker.setAttribute('refY', '2');
    marker.setAttribute('orient', 'auto');
    const poly = document.createElementNS('http://www.w3.org/2000/svg', 'polygon');
    poly.setAttribute('points', '0 0, 4 2, 0 4');
    poly.setAttribute('fill', 'rgba(46, 204, 113, 0.85)');
    marker.appendChild(poly);
    defs.appendChild(marker);
    svg.appendChild(defs);
    boardEl.style.position = 'relative';
    boardEl.appendChild(svg);
  }
  svg.querySelectorAll('line.best-arrow').forEach((el) => el.remove());
  if (!uci || uci.length < 4) return;

  const from = squareToCoords(uci.slice(0, 2), flipped);
  const to = squareToCoords(uci.slice(2, 4), flipped);
  const line = document.createElementNS('http://www.w3.org/2000/svg', 'line');
  line.classList.add('best-arrow');
  line.setAttribute('x1', from.x);
  line.setAttribute('y1', from.y);
  line.setAttribute('x2', to.x);
  line.setAttribute('y2', to.y);
  line.setAttribute('stroke', 'rgba(46, 204, 113, 0.85)');
  line.setAttribute('stroke-width', '1.4');
  line.setAttribute('marker-end', 'url(#arrowhead)');
  svg.appendChild(line);
}

export function drawEvalGraph(canvas, results, currentPly, onSelectPly) {
  const ctx = canvas.getContext('2d');
  const w = canvas.width;
  const h = canvas.height;
  ctx.clearRect(0, 0, w, h);

  ctx.fillStyle = '#16171a';
  ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = '#3b3d42';
  ctx.beginPath();
  ctx.moveTo(0, h / 2);
  ctx.lineTo(w, h / 2);
  ctx.stroke();

  if (!results.length) return;

  const points = results.map((res, idx) => {
    const winShare = 1 / (1 + Math.exp(-res.score / 250));
    const x = results.length === 1 ? w / 2 : (idx / (results.length - 1)) * w;
    const y = h - winShare * h;
    return { x, y, idx };
  });

  ctx.strokeStyle = '#9be59b';
  ctx.lineWidth = 2;
  ctx.beginPath();
  points.forEach((pt, i) => {
    if (i === 0) ctx.moveTo(pt.x, pt.y);
    else ctx.lineTo(pt.x, pt.y);
  });
  ctx.stroke();

  const active = points[currentPly];
  if (active) {
    ctx.fillStyle = '#ffd700';
    ctx.beginPath();
    ctx.arc(active.x, active.y, 4, 0, Math.PI * 2);
    ctx.fill();
  }

  canvas.onclick = (e) => {
    const rect = canvas.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const targetPly = Math.round(ratio * (results.length - 1));
    onSelectPly(targetPly);
  };
}

export function computeAccuracy(moves, results) {
  const totals = { w: { sum: 0, count: 0 }, b: { sum: 0, count: 0 } };
  for (let i = 0; i < moves.length; i++) {
    const before = results[i];
    const after = results[i + 1];
    if (!before || !after) continue;
    const move = moves[i];
    const cap = (s) => Math.max(-1000, Math.min(1000, s));
    const loss = Math.max(0, (move.color === 'w' ? 1 : -1) * (cap(before.score) - cap(after.score)));
    const moveAcc = Math.max(0, Math.min(100, 100 * Math.exp(-loss / 240)));
    totals[move.color].sum += moveAcc;
    totals[move.color].count += 1;
  }
  return {
    w: totals.w.count ? (totals.w.sum / totals.w.count).toFixed(1) : '—',
    b: totals.b.count ? (totals.b.sum / totals.b.count).toFixed(1) : '—',
  };
}

function getAttacksFromSquare(game, sq) {
  const piece = game.get(sq);
  if (!piece) return [];
  const enemy = piece.color === 'w' ? 'b' : 'w';
  const attacked = [];

  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const targetSq = FILES[c] + (r + 1);
      if (targetSq === sq) continue;
      const targetPiece = game.get(targetSq);
      if (targetPiece && targetPiece.color === enemy && game.isAttacked(targetSq, piece.color)) {
        const moves = game.moves({ square: sq, verbose: true });
        if (moves.some((m) => m.to === targetSq)) {
          attacked.push({ square: targetSq, piece: targetPiece });
        }
      }
    }
  }
  return attacked;
}

export function findTacticsInPosition(fen) {
  const game = new Chess(fen);
  const turn = game.turn();
  const enemy = turn === 'w' ? 'b' : 'w';
  const findings = [];

  const mateMoves = game.moves({ verbose: true }).filter((m) => {
    const copy = new Chess(fen);
    copy.move(m);
    return copy.isCheckmate();
  });
  if (mateMoves.length) {
    findings.push(`Checkmate available with ${mateMoves[0].san}.`);
  }

  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const sq = FILES[c] + (r + 1);
      const p = game.get(sq);
      if (!p || p.color !== turn) continue;
      const targets = getAttacksFromSquare(game, sq);
      const valuable = targets.filter(
        (t) => PIECE_VALUES[t.piece.type] >= PIECE_VALUES[p.type] || !game.isAttacked(t.square, enemy)
      );
      if (valuable.length >= 2) {
        const names = valuable.map((t) => `${t.piece.type.toUpperCase()} on ${t.square}`).join(' and ');
        findings.push(`Fork opportunity on ${sq}: attacking ${names}.`);
      }
    }
  }

  const dirs = [
    [1, 0], [-1, 0], [0, 1], [0, -1],
    [1, 1], [1, -1], [-1, 1], [-1, -1],
  ];
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const sq = FILES[c] + (r + 1);
      const p = game.get(sq);
      if (!p || p.color !== turn) continue;
      for (const [dc, dr] of dirs) {
        const isDiag = dc !== 0 && dr !== 0;
        const isOrtho = dc === 0 || dr === 0;
        if (isDiag && !['b', 'q'].includes(p.type)) continue;
        if (isOrtho && !['r', 'q'].includes(p.type)) continue;

        let pinnedPiece = null;
        for (let step = 1; step < 8; step++) {
          const nc = c + dc * step;
          const nr = r + dr * step;
          if (nc < 0 || nc > 7 || nr < 0 || nr > 7) break;
          const occ = game.get(FILES[nc] + (nr + 1));
          if (!occ) continue;
          if (occ.color === turn) break;
          if (!pinnedPiece) {
            pinnedPiece = { ...occ, sq: FILES[nc] + (nr + 1) };
          } else {
            if (occ.type === 'k' || PIECE_VALUES[occ.type] > PIECE_VALUES[pinnedPiece.type]) {
              findings.push(`Pin on ${pinnedPiece.sq} against ${occ.type === 'k' ? 'the king' : occ.type.toUpperCase() + ' on ' + (FILES[nc] + (nr + 1))}.`);
            }
            break;
          }
        }
      }
    }
  }

  return findings;
}

export function explainMove(move, before, after, labelName) {
  const parts = [];
  const afterGame = new Chess(move.after);
  const movedPiece = afterGame.get(move.to);
  const opponent = move.color === 'w' ? 'b' : 'w';

  if (movedPiece && !afterGame.isAttacked(move.to, opponent) && move.captured) {
    parts.push(`Captures on ${move.to} with the piece safe from immediate recapture.`);
  } else if (movedPiece && afterGame.isAttacked(move.to, opponent) && !afterGame.isAttacked(move.to, move.color)) {
    const pieceWord = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' }[move.piece];
    parts.push(`This leaves your ${pieceWord} on ${move.to} undefended.`);
  }

  if (['Inaccuracy', 'Mistake', 'Blunder'].includes(labelName) && before?.best) {
    const missed = findTacticsInPosition(move.before);
    if (missed.length) parts.push(`Missed chance: ${missed.join(' ')}`);
  }

  return parts.join(' ');
}

export function getCriticalPlies(moves, results) {
  const swings = [];
  for (let i = 1; i < results.length; i++) {
    const delta = Math.abs(results[i].score - results[i - 1].score);
    if (delta >= 120) swings.push({ ply: i, delta });
  }
  swings.sort((a, b) => b.delta - a.delta);
  return swings.slice(0, 6).map((s) => s.ply).sort((a, b) => a - b);
}

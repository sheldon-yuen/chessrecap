// Stockfish analysis for ChessRecap.
// Engine: Stockfish.js 10 (GPLv3), https://github.com/nmrugg/stockfish.js
import { Chess } from 'https://cdn.jsdelivr.net/npm/chess.js@1.0.0/+esm';
import {
  getBoardElement,
  getGraphCanvas,
  getMetaElement,
  getBaseFen,
  setInteractiveFen,
  setMoveBadge,
  renderBoard,
  go,
} from './index.html';
import { detectOpening } from './openings.js';
import {
  drawBestMoveArrow,
  drawEvalGraph,
  computeAccuracy,
  explainMove,
  getCriticalPlies,
} from './coach.js';

const ENGINE = 'https://cdnjs.cloudflare.com/ajax/libs/stockfish.js/10.0.2/stockfish.js';
const DEPTH = 12;

const BADGE_META = {
  Best: { symbol: '★', tier: 'best' },
  Good: { symbol: '✓', tier: 'good' },
  Inaccuracy: { symbol: '?!', tier: 'inaccuracy' },
  Mistake: { symbol: '?', tier: 'mistake' },
  Blunder: { symbol: '??', tier: 'blunder' },
};

let worker = null;
let moves = [];
let results = [];
let ply = 0;
let flipped = false;
let run = 0;
let mode = 'review'; // 'review' | 'retry' | 'sandbox'
let retryBeforeFen = null;
let retryBestUci = null;
let practiceNote = '';

const style = document.createElement('style');
style.textContent = `
  #info { text-align: center; min-height: 3.5em; white-space: pre-line; }
  #moves button[data-label]::after { content: attr(data-label); float: right; font-size: 0.8em; }
  #moves button[data-label="Best"]::after { color: #9be59b; }
  #moves button[data-label="Inaccuracy"]::after { color: #ffe27a; }
  #moves button[data-label="Mistake"]::after { color: #ffb066; }
  #moves button[data-label="Blunder"]::after { color: #ff8a80; }
`;
document.head.appendChild(style);

const board = getBoardElement();
const gridWrap = document.querySelector('.board-grid-wrap');
const row = document.createElement('div');
row.className = 'board-row';
gridWrap.before(row);

const bar = document.createElement('div');
bar.id = 'bar';
bar.innerHTML = '<div id="bar-midline"></div><div id="bar-score">0.0</div><div id="fill"></div>';
row.append(bar, gridWrap);

const info = document.createElement('p');
info.id = 'info';
document.querySelector('.controls').after(info);

function evaluate(engine, fen) {
  const position = new Chess(fen);
  const sign = position.turn() === 'w' ? 1 : -1;
  if (position.isCheckmate()) return Promise.resolve({ score: -sign * 10000, mate: 0 });
  if (position.isGameOver()) return Promise.resolve({ score: 0 });

  return new Promise((resolve, reject) => {
    let score = 0;
    let mate;
    engine.onerror = () => reject(new Error('engine failed'));
    engine.onmessage = (event) => {
      const line = String(event.data);
      const found = line.match(/ score (cp|mate) (-?\d+)/);
      if (found && !/bound/.test(line)) {
        const value = Number(found[2]);
        mate = found[1] === 'mate' ? sign * value : undefined;
        score = found[1] === 'cp' ? sign * value : sign * Math.sign(value) * 10000;
      }
      if (line.startsWith('bestmove')) resolve({ score, mate, best: line.split(' ')[1] });
    };
    engine.postMessage('position fen ' + fen);
    engine.postMessage('go depth ' + DEPTH);
  });
}

function label(move, before, after) {
  const played = move.from + move.to + (move.promotion || '');
  if (played === before.best) return 'Best';
  const cap = (s) => Math.max(-1000, Math.min(1000, s));
  const loss = (move.color === 'w' ? 1 : -1) * (cap(before.score) - cap(after.score));
  if (loss < 50) return 'Good';
  if (loss < 100) return 'Inaccuracy';
  if (loss < 250) return 'Mistake';
  return 'Blunder';
}

function bestName(fen, uci) {
  if (!uci || uci.length < 4) return '';
  const m = new Chess(fen).move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
  return m ? m.san : uci;
}

function formatShortEval(now) {
  if (now.mate === 0) return '#';
  if (now.mate !== undefined) return `M${Math.abs(now.mate)}`;
  const pawns = Math.abs(now.score / 100);
  return pawns >= 10 ? pawns.toFixed(0) : pawns.toFixed(1);
}

function updateMeta() {
  const metaEl = getMetaElement();
  if (!metaEl || !moves.length) {
    if (metaEl) metaEl.textContent = '';
    return;
  }
  const opening = detectOpening(moves.slice(0, ply));
  if (results.length === moves.length + 1) {
    const acc = computeAccuracy(moves, results);
    metaEl.textContent = `Opening: ${opening} · Accuracy — White: ${acc.w}% | Black: ${acc.b}%`;
  } else {
    metaEl.textContent = `Opening: ${opening}`;
  }
}

function render() {
  bar.classList.toggle('flipped', flipped);
  const now = results[ply];
  const fill = document.getElementById('fill');
  const scoreTag = document.getElementById('bar-score');
  const graphCanvas = getGraphCanvas();

  if (graphCanvas) {
    drawEvalGraph(graphCanvas, results, ply, (targetPly) => go(targetPly));
  }
  updateMeta();

  if (!now) {
    fill.style.height = '50%';
    if (scoreTag) scoreTag.textContent = '0.0';
    drawBestMoveArrow(board, null, flipped);
    setMoveBadge(null);
    info.textContent = moves.length ? `Analysing... ${results.length} of ${moves.length + 1} positions` : '';
    return;
  }

  fill.style.height = 100 / (1 + Math.exp(-now.score / 250)) + '%';
  if (scoreTag) scoreTag.textContent = formatShortEval(now);
  drawBestMoveArrow(board, mode === 'review' ? now.best : null, flipped);

  let text;
  if (now.mate === 0) text = 'Checkmate';
  else if (now.mate !== undefined) text = `${now.mate > 0 ? 'White' : 'Black'} has mate in ${Math.abs(now.mate)}`;
  else text = `Evaluation: ${now.score > 0 ? '+' : ''}${(now.score / 100).toFixed(1)}`;

  const previous = results[ply - 1];
  if (previous && previous.best && mode === 'review') {
    const move = moves[ply - 1];
    const moveLabel = label(move, previous, now);
    const meta = BADGE_META[moveLabel] || { symbol: '✓', tier: 'good' };
    setMoveBadge({
      symbol: meta.symbol,
      tier: meta.tier,
      label: moveLabel,
      title: `${move.san}: ${moveLabel}`,
    });
    text += `\n${move.san}: ${moveLabel}. Best was ${bestName(move.before, previous.best)}`;
    const coaching = explainMove(move, previous, now, moveLabel);
    if (coaching) text += `\n${coaching}`;
  } else {
    setMoveBadge(null);
  }

  if (practiceNote) {
    text += `\n${practiceNote}`;
  }

  info.textContent = text;
}

export function clearPractice() {
  mode = 'review';
  retryBeforeFen = null;
  retryBestUci = null;
  practiceNote = '';
}

export function startRetry() {
  if (!moves.length || ply < 1) {
    practiceNote = 'Step onto a move first to retry it.';
    render();
    return;
  }
  const move = moves[ply - 1];
  const prevRes = results[ply - 1];
  mode = 'retry';
  retryBeforeFen = move.before;
  retryBestUci = prevRes?.best || null;
  practiceNote = `Retry mode: click a piece on the board to try a better move than ${move.san}.`;
  setInteractiveFen(retryBeforeFen);
  renderBoard(retryBeforeFen);
  render();
}

export function startSandbox() {
  const fen = getBaseFen();
  mode = 'sandbox';
  practiceNote = 'Free-play mode: make any legal move to see the engine evaluation.';
  setInteractiveFen(fen);
  renderBoard(fen);
  render();
}

export async function evaluateCustomMove(moved, nextFen) {
  renderBoard(nextFen);
  if (!worker) return;

  if (mode === 'retry') {
    const playedUci = moved.from + moved.to + (moved.promotion || '');
    const afterEval = await evaluate(worker, nextFen);
    const beforeEval = results[ply - 1];
    const sign = moved.color === 'w' ? 1 : -1;
    const gain = beforeEval ? sign * (afterEval.score - beforeEval.score) : 0;

    if (retryBestUci && playedUci === retryBestUci) {
      practiceNote = `Great find! ${moved.san} is the engine's top move.`;
    } else if (gain >= 40) {
      practiceNote = `Nice improvement with ${moved.san} (eval: ${(afterEval.score / 100).toFixed(2)}). Best was ${bestName(retryBeforeFen, retryBestUci)}.`;
    } else {
      practiceNote = `${moved.san} does not improve much here (eval: ${(afterEval.score / 100).toFixed(2)}). Best was ${bestName(retryBeforeFen, retryBestUci)}.`;
    }
    render();
    return;
  }

  if (mode === 'sandbox') {
    const customEval = await evaluate(worker, nextFen);
    const turnText = new Chess(nextFen).turn() === 'w' ? 'White' : 'Black';
    practiceNote = `Custom position after ${moved.san}: eval ${(customEval.score / 100).toFixed(2)} (${turnText} to move).`;
    render();
  }
}

export function jumpCritical(direction) {
  if (!results.length) return;
  const crits = getCriticalPlies(moves, results);
  if (!crits.length) {
    practiceNote = 'No major evaluation swings found in this game.';
    render();
    return;
  }
  let target = crits[0];
  if (direction > 0) {
    target = crits.find((p) => p > ply) ?? crits[0];
  } else {
    const earlier = [...crits].reverse().find((p) => p < ply);
    target = earlier ?? crits[crits.length - 1];
  }
  go(target);
}

export function show(newPly, newFlipped) {
  ply = newPly;
  flipped = newFlipped;
  render();
}

export async function analyse(gameMoves) {
  const thisRun = ++run;
  moves = gameMoves;
  results = [];
  clearPractice();
  if (worker) worker.terminate();
  worker = new Worker(URL.createObjectURL(new Blob([`importScripts('${ENGINE}');`])));
  const engine = worker;
  render();

  const positions = [moves[0].before, ...moves.map((move) => move.after)];
  try {
    for (let i = 0; i < positions.length; i++) {
      const result = await evaluate(engine, positions[i]);
      if (thisRun !== run) return;
      results.push(result);
      if (i > 0) {
        const button = document.querySelectorAll('#moves button')[i - 1];
        button.dataset.label = label(moves[i - 1], results[i - 1], result);
      }
      render();
    }
  } catch {
    if (thisRun === run) info.textContent = "The engine couldn't start. Check your internet connection and reload.";
  }
}

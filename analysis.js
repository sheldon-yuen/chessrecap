// Stockfish analysis for ChessRecap.
// Engine: Stockfish.js 10 (GPLv3), https://github.com/nmrugg/stockfish.js
import { Chess } from 'https://cdn.jsdelivr.net/npm/chess.js@1.0.0/+esm';

const ENGINE = 'https://cdnjs.cloudflare.com/ajax/libs/stockfish.js/10.0.2/stockfish.js';
const DEPTH = 12; // higher is stronger but slower

let worker = null;
let moves = [];
let results = []; // results[i] = analysis of the position after i moves
let ply = 0;
let flipped = false;
let run = 0; // changes when a new game is loaded

const style = document.createElement('style');
style.textContent = `
  .board-row { display: flex; gap: 8px; }
  #board { width: min(84vw, 480px); }
  #bar { width: 18px; background: #111; display: flex; flex-direction: column; justify-content: flex-end; border: 1px solid #666; }
  #bar.flipped { justify-content: flex-start; }
  #fill { height: 50%; background: #fff; transition: height .2s; }
  #info { text-align: center; min-height: 3em; white-space: pre-line; }
  #moves button[data-label]::after { content: attr(data-label); float: right; font-size: 0.8em; }
  #moves button[data-label="Best"]::after { color: #9be59b; }
  #moves button[data-label="Inaccuracy"]::after { color: #ffe27a; }
  #moves button[data-label="Mistake"]::after { color: #ffb066; }
  #moves button[data-label="Blunder"]::after { color: #ff8a80; }
`;
document.head.appendChild(style);

const board = document.getElementById('board');
const row = document.createElement('div');
row.className = 'board-row';
board.before(row);
const bar = document.createElement('div');
bar.id = 'bar';
bar.innerHTML = '<div id="fill"></div>';
row.append(bar, board);
const info = document.createElement('p');
info.id = 'info';
document.querySelector('.controls').after(info);

// Scores are in centipawns (100 = one pawn), positive when White is better.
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
  // Cap scores so that moves in already decided positions aren't judged too harshly
  const cap = (s) => Math.max(-1000, Math.min(1000, s));
  const loss = (move.color === 'w' ? 1 : -1) * (cap(before.score) - cap(after.score));
  if (loss < 50) return 'Good';
  if (loss < 100) return 'Inaccuracy';
  if (loss < 250) return 'Mistake';
  return 'Blunder';
}

function bestName(fen, uci) {
  return new Chess(fen).move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] }).san;
}

function render() {
  bar.classList.toggle('flipped', flipped);
  const now = results[ply];
  const fill = document.getElementById('fill');
  if (!now) {
    fill.style.height = '50%';
    info.textContent = moves.length ? `Analysing... ${results.length} of ${moves.length + 1} positions` : '';
    return;
  }
  // Turn the score into White's share of the bar
  fill.style.height = 100 / (1 + Math.exp(-now.score / 250)) + '%';

  let text;
  if (now.mate === 0) text = 'Checkmate';
  else if (now.mate !== undefined) text = `${now.mate > 0 ? 'White' : 'Black'} has mate in ${Math.abs(now.mate)}`;
  else text = `Evaluation: ${now.score > 0 ? '+' : ''}${(now.score / 100).toFixed(1)}`;

  const previous = results[ply - 1];
  if (previous && previous.best) {
    const move = moves[ply - 1];
    text += `\n${move.san}: ${label(move, previous, now)}. Best was ${bestName(move.before, previous.best)}`;
  }
  info.textContent = text;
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
  if (worker) worker.terminate();
  // A small wrapper lets the browser run the engine from another website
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

const OPENINGS = [
  { name: "King's Pawn Game", san: ['e4'] },
  { name: "Queen's Pawn Game", san: ['d4'] },
  { name: 'English Opening', san: ['c4'] },
  { name: "Réti Opening", san: ['Nf3'] },
  { name: "Ruy Lopez", san: ['e4', 'e5', 'Nf3', 'Nc6', 'Bb5'] },
  { name: 'Italian Game', san: ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4'] },
  { name: "King's Gambit", san: ['e4', 'e5', 'f4'] },
  { name: 'Sicilian Defense', san: ['e4', 'c5'] },
  { name: 'French Defense', san: ['e4', 'e6'] },
  { name: 'Caro-Kann Defense', san: ['e4', 'c6'] },
  { name: 'Scandinavian Defense', san: ['e4', 'd5'] },
  { name: "Queen's Gambit", san: ['d4', 'd5', 'c4'] },
  { name: "Queen's Gambit Declined", san: ['d4', 'd5', 'c4', 'e6'] },
  { name: "Queen's Gambit Accepted", san: ['d4', 'd5', 'c4', 'dxc4'] },
  { name: 'Slav Defense', san: ['d4', 'd5', 'c4', 'c6'] },
  { name: "King's Indian Defense", san: ['d4', 'Nf6', 'c4', 'g6'] },
  { name: 'Nimzo-Indian Defense', san: ['d4', 'Nf6', 'c4', 'e6', 'Nc3', 'Bb4'] },
  { name: 'Dutch Defense', san: ['d4', 'f5'] },
];

export function detectOpening(moves) {
  const seq = moves.map((m) => m.san);
  let best = 'Starting Position';
  let bestLen = 0;

  for (const entry of OPENINGS) {
    if (entry.san.length <= seq.length && entry.san.length > bestLen) {
      const matches = entry.san.every((step, idx) => seq[idx] === step);
      if (matches) {
        best = entry.name;
        bestLen = entry.san.length;
      }
    }
  }
  return best;
}

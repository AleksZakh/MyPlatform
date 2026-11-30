// Original pairGame deck; game rules are independent of Vue and the clock.
export const BOARD_SIZES = Object.freeze([2, 4, 6, 8, 10]);
const RANKS = ['2', '3', '4', '5', '6', '7', '8', '9', 'V', 'D', 'K', 'T', '10'];
const SUITS = ['ch', 'bu', 'kr', 'pi'];
export const CARD_VALUES = Object.freeze(RANKS.flatMap(rank => SUITS.map(suit => `${rank}_${suit}`)));
const FACE_NAMES = { V: 'Валет', D: 'Дама', K: 'Король', T: 'Туз' };
const SUIT_NAMES = { ch: 'черви', bu: 'бубны', kr: 'трефы', pi: 'пики' };
export const FLIP_BACK_MS = 850;

function checkSize(size) {
  if (!BOARD_SIZES.includes(size)) throw new RangeError('Недопустимый размер поля');
}

export function secondsForSize(size) {
  checkSize(size);
  // Keep the original 4×4 = 60 s; allow 7.5 seconds per pair, at least 30 s.
  return Math.max(30, Math.ceil(size * size / 2 * 7.5));
}

export function formatTime(seconds) {
  const value = Math.max(0, Math.ceil(seconds));
  return `${String(Math.floor(value / 60)).padStart(2, '0')}:${String(value % 60).padStart(2, '0')}`;
}

export function cardName(value) {
  const [rank, suit] = value.split('_');
  return `${FACE_NAMES[rank] || rank}, ${SUIT_NAMES[suit] || suit}`;
}

export function buildDeck(size, random = Math.random) {
  checkSize(size);
  const shuffle = values => {
    for (let i = values.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [values[i], values[j]] = [values[j], values[i]];
    }
    return values;
  };
  const selected = shuffle([...CARD_VALUES]).slice(0, size * size / 2);
  return shuffle([...selected, ...selected]);
}

export function newRound(size, now, random = Math.random) {
  return {
    size, deck: buildDeck(size, random), status: 'playing',
    startedAt: now, deadline: now + secondsForSize(size) * 1000,
    endedAt: null, matched: [], open: [], resolveAt: null, moves: 0,
  };
}

export function remainingSeconds(round, now) {
  const at = round.endedAt ?? now;
  return Math.max(0, Math.ceil((round.deadline - at) / 1000));
}

export function advanceRound(round, now) {
  if (round.status !== 'playing') return round;
  if (now >= round.deadline) {
    return { ...round, status: 'lost', endedAt: round.deadline, open: [], resolveAt: null };
  }
  if (round.resolveAt !== null && now >= round.resolveAt) {
    return { ...round, open: [], resolveAt: null };
  }
  return round;
}

export function flipCard(round, index, now) {
  round = advanceRound(round, now);
  if (round.status !== 'playing' || round.resolveAt !== null ||
      !Number.isInteger(index) || index < 0 || index >= round.deck.length ||
      round.open.includes(index) || round.matched.includes(index)) return round;
  const open = [...round.open, index];
  if (open.length === 1) return { ...round, open };
  const moves = round.moves + 1;
  if (round.deck[open[0]] !== round.deck[open[1]]) {
    return { ...round, open, moves, resolveAt: now + FLIP_BACK_MS };
  }
  const matched = [...round.matched, ...open];
  const won = matched.length === round.deck.length;
  return { ...round, open: [], matched, moves, status: won ? 'won' : 'playing', endedAt: won ? now : null };
}

export type BoardSize = 2 | 4 | 6 | 8 | 10;
export interface PairRound {
  size: BoardSize;
  deck: string[];
  status: 'playing' | 'won' | 'lost';
  startedAt: number;
  deadline: number;
  endedAt: number | null;
  matched: number[];
  open: number[];
  resolveAt: number | null;
  moves: number;
}
export const BOARD_SIZES: readonly BoardSize[];
export const CARD_VALUES: readonly string[];
export const FLIP_BACK_MS: number;
export function secondsForSize(size: BoardSize): number;
export function formatTime(seconds: number): string;
export function cardName(value: string): string;
export function buildDeck(size: BoardSize, random?: () => number): string[];
export function newRound(size: BoardSize, now: number, random?: () => number): PairRound;
export function remainingSeconds(round: PairRound, now: number): number;
export function advanceRound(round: PairRound, now: number): PairRound;
export function flipCard(round: PairRound, index: number, now: number): PairRound;

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { BOARD_SIZES, CARD_VALUES, FLIP_BACK_MS, secondsForSize, formatTime, buildDeck, newRound, remainingSeconds, advanceRound, flipCard, cardName } from '../../app/lib/coming-soon/pairs.mjs';

test('time depends on board size; original 4×4 remains one minute', () => {
  assert.deepEqual(BOARD_SIZES.map(secondsForSize), [30,60,135,240,375]);
  assert.throws(() => secondsForSize(3), RangeError);
  assert.throws(() => buildDeck(12), RangeError);
});
test('minutes and seconds format across minute boundaries', () => {
  assert.deepEqual([0, 1, 59,60,61,135,375,-1].map(formatTime), ['00:00','00:01','00:59','01:00','01:01','02:15','06:15','00:00']);
});
for (const size of BOARD_SIZES) test(`${size}×${size}: every value appears exactly twice`, () => {
  const deck = buildDeck(size);
  assert.equal(deck.length, size * size);
  const counts = new Map();
  for (const value of deck) counts.set(value, (counts.get(value) || 0) + 1);
  assert.equal(counts.size, size * size / 2);
  assert.ok([...counts.values()].every(count => count === 2));
});
test('all original card images exist, including reverse', () => {
  assert.equal(CARD_VALUES.length, 52);
  for (const value of [...CARD_VALUES,'Revers']) assert.ok(existsSync(new URL(`../../public/games/pairs/cards/${value}.png`, import.meta.url)));
  assert.equal(cardName('K_ch'), 'Король, черви');
});
test('deadline works after long pauses and expires precisely', () => {
  const round = newRound(6,1000);
  assert.equal(remainingSeconds(round,1000),135);
  assert.equal(remainingSeconds(round,62001),74);
  assert.equal(advanceRound(round,135999).status,'playing');
  const lost = advanceRound(round,136000);
  assert.equal(lost.status,'lost');
  assert.equal(remainingSeconds(lost,999999),0);
  assert.equal(flipCard(lost,0,999999),lost);
});
test('mismatch blocks a third card and closes both after delay', () => {
  let r = newRound(4,1000);
  const second = r.deck.findIndex(v=>v!==r.deck[0]);
  const third = r.deck.findIndex((_,i)=>i!==0&&i!==second);
  r = flipCard(r,0,1100);
  assert.equal(flipCard(r,0,1150),r);
  r = flipCard(r,second,1200);
  assert.equal(r.moves,1);
  assert.equal(flipCard(r,third,1250),r);
  r = advanceRound(r,1200+FLIP_BACK_MS);
  assert.deepEqual(r.open,[]);
  assert.equal(r.resolveAt,null);
});
test('win stops clock; matched cards cannot be flipped again', () => {
  let r = newRound(2,1000);
  const a = r.deck.findIndex((v,i)=>i!==0&&v===r.deck[0]);
  r = flipCard(r,0,1500);
  r = flipCard(r,a,1600);
  assert.equal(r.matched.length,2);
  assert.equal(flipCard(r,a,1700),r);
  const rest = r.deck.map((_,i)=>i).filter(i=>!r.matched.includes(i));
  r = flipCard(r,rest[0],1800);
  r = flipCard(r,rest[1],1900);
  assert.equal(r.status,'won');
  assert.equal(r.moves,2);
  assert.equal(remainingSeconds(r,100000),30);
  assert.equal(advanceRound(r,100000),r);
});
test('click at deadline cannot complete a round', () => {
  const r = newRound(2,0);
  assert.equal(flipCard(r,0,r.deadline).status,'lost');
});
test('new round resets all state, timer, size and pending mismatch', () => {
  const r = newRound(10,4000);
  assert.equal(r.deadline,379000);
  assert.deepEqual(r.open,[]);assert.deepEqual(r.matched,[]);
  assert.equal(r.resolveAt,null);assert.equal(r.moves,0);
});

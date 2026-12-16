import test from 'node:test';
import assert from 'node:assert/strict';
import { recordStudyDay } from '../src/streak.mjs';

const state = (streakDays = 0, lastStudyDate = '') => ({ streakDays, lastStudyDate, keep: 'unchanged' });

test('first completed lesson starts a one-day streak', () => {
  assert.deepEqual(recordStudyDay(state(), new Date(2026, 11, 15, 12)), {
    streakDays: 1, lastStudyDate: '2026-12-15', keep: 'unchanged',
  });
});

test('repeated completions on the same local day do not inflate the streak', () => {
  const previous = state(4, '2026-12-15');
  assert.equal(recordStudyDay(previous, new Date(2026, 11, 15, 23)), previous);
});

test('a lesson on the next calendar day increments the streak across month and year boundaries', () => {
  const dec = recordStudyDay(state(4, '2026-12-31'), new Date(2027, 0, 1, 8));
  assert.equal(dec.streakDays, 5);
  assert.equal(dec.lastStudyDate, '2027-01-01');
});

test('a local calendar-day streak survives the spring daylight-saving transition', () => {
  const result = recordStudyDay(state(3, '2026-03-29'), new Date(2026, 2, 30, 0, 30));
  assert.equal(result.streakDays, 4);
  assert.equal(result.lastStudyDate, '2026-03-30');
});

test('a missed calendar day resets the streak to one', () => {
  const result = recordStudyDay(state(9, '2026-12-13'), new Date(2026, 11, 15, 8));
  assert.equal(result.streakDays, 1);
  assert.equal(result.lastStudyDate, '2026-12-15');
});

test('updating a new day does not mutate the saved progress object', () => {
  const previous = state(2, '2026-12-14');
  const next = recordStudyDay(previous, new Date(2026, 11, 15, 8));
  assert.notEqual(next, previous);
  assert.deepEqual(previous, state(2, '2026-12-14'));
});

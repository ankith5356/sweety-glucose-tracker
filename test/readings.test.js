import assert from 'node:assert/strict';
import test from 'node:test';
import { readingError, dateError, reportRanges } from '../shared/readings.js';

const today = '2026-10-15';
const reading = { date: today, slot: 2, value: 112 };

test('requires a value and accepts only integer glucose values within both limits', () => {
  for (const value of [null, undefined, '', ' ']) {
    assert.equal(readingError({ ...reading, value }, today), 'Please enter a glucose value.');
  }
  for (const value of [39, 601, 80.5, '110', true]) {
    assert.match(readingError({ ...reading, value }, today), /between 40 and 600/);
  }
  for (const value of [40, 600]) assert.equal(readingError({ ...reading, value }, today), undefined);
  assert.match(readingError({ ...reading, slot: 4 }, today), /time slot/);
});

test('rejects invalid calendar dates and future dates', () => {
  assert.match(dateError('2026-02-29', today), /valid date/);
  assert.match(dateError('2026-10-16', today), /future/);
  assert.equal(dateError('2024-02-29', today), undefined);
});

test('report ranges include the selected day and handle month and year changes', () => {
  assert.deepEqual(reportRanges(today), {
    daily: ['2026-10-15', '2026-10-15'],
    monthToDate: ['2026-10-01', '2026-10-15'],
    monthly: ['2026-09-01', '2026-09-30'],
  });
  assert.deepEqual(reportRanges('2026-01-01').monthly, ['2025-12-01', '2025-12-31']);
  assert.deepEqual(reportRanges('2024-03-01').monthly, ['2024-02-01', '2024-02-29']);
});

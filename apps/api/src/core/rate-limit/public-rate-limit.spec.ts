import { isLargeAdjustment } from '@stocklayer/shared';
import { tooManyRequestsMessage } from './public-rate-limit.guard.js';

describe('request limit message', () => {
  it('rounds up to whole minutes', () => {
    expect(tooManyRequestsMessage(5)).toContain('wait 1 minute and');
    expect(tooManyRequestsMessage(61)).toContain('wait 2 minutes and');
  });
});

describe('isLargeAdjustment (D83)', () => {
  it.each([
    [100, 10, false], [-100, 10, false], [100.0001, 0, true], [-101, 0, true],
    [50, 1000, false], [50, 1000.01, true], [-1, 50_001, true], [1, 50_000, false],
  ])('%d units at cost %d -> %s', (qty, cost, expected) => expect(isLargeAdjustment(qty, cost)).toBe(expected));
});

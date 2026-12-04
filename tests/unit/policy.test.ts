import { expect, test } from "vitest";
import { cancellationQuote } from "../../src/lib/cancellation-policy";

const policy = { fullHours: 24, partialHours: 2, partialPercent: 50, moveHours: 24, maxMoves: 1 };
const hour = 3600000;
test.each([[24 * hour + 1, 101], [24 * hour, 101], [24 * hour - 1, 51], [2 * hour + 1, 51], [2 * hour, 51], [2 * hour - 1, 0]])(
  "refund at %i milliseconds is %i minor units", (remaining, expected) => {
    expect(cancellationQuote(policy, 101, false, false, remaining, 0)).toEqual({ amount: expected, credits: 0 });
  });
test("mentor cancellation is full and package credits are indivisible", () => {
  expect(cancellationQuote(policy, 101, false, true, 0, 0).amount).toBe(101);
  expect(cancellationQuote(policy, 101, true, true, 0, 0)).toEqual({ amount: 0, credits: 1 });
  expect(cancellationQuote(policy, 101, true, false, 24 * hour, 0).credits).toBe(1);
  expect(cancellationQuote(policy, 101, true, false, 24 * hour - 1, 0).credits).toBe(0);
});

import { expect, test } from "vitest";
import fc from "fast-check";
import { availableStarts } from "../../src/server/scheduling/availability";

const ms = 60_000;
const instant = Date.parse;
const base = { now: instant("2026-10-31T00:00Z"), zone: "America/New_York", buffer: 0, duration: 15, notice: 0, horizon: 3,
  rules: [{ weekday: 7, startMinute: 60, endMinute: 120, isBreak: false }], busy: [] };

test("both occurrences of 01:30 survive the autumn clock change", () => {
  const slots = availableStarts(base);
  expect(slots).toContain(instant("2026-11-01T05:30Z"));
  expect(slots).toContain(instant("2026-11-01T06:30Z"));
  expect(slots).toHaveLength(8);
});

test("a window entirely within the spring gap yields no slots", () => {
  expect(availableStarts({ ...base, now: instant("2026-03-07T00:00Z"),
    rules: [{ weekday: 7, startMinute: 120, endMinute: 180, isBreak: false }] })).toEqual([]);
});

test("overnight hours include the next day and exclude a recurring break", () => {
  const slots = availableStarts({ ...base, zone: "UTC", rules: [
    { weekday: 6, startMinute: 1380, endMinute: 60, isBreak: false },
    { weekday: 7, startMinute: 0, endMinute: 30, isBreak: true },
  ] });
  expect(slots).toContain(instant("2026-11-01T00:30Z"));
  expect(slots).not.toContain(instant("2026-11-01T00:15Z"));
});

test("results exactly match allowed buffered intervals across random busy periods and notice cutoffs", () => {
  const now = instant("2026-11-02T00:00Z");
  fc.assert(fc.property(fc.integer({min: 540, max: 960}), fc.integer({min: 1, max: 60}), fc.integer({min: 0, max: 960}), (offset, length, notice) => {
    const busy = { start: now + offset * ms, end: now + (offset + length) * ms };
    const slots = availableStarts({ ...base, zone: "UTC", now, horizon: 1, notice, duration: 45, buffer: 15, busy: [busy],
      rules: [{ weekday: 1, startMinute: 540, endMinute: 1020, isBreak: false }] });
    const expected = [];
    for (let t = 555; t + 60 <= 1020; t += 15) {
      if (t >= notice && (t + 60 <= offset || t - 15 >= offset + length)) expected.push(now + t * ms);
    }
    expect(slots).toEqual(expected);
  }));
});

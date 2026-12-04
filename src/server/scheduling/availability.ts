import { DateTime } from "luxon";

export type WeeklyRule = { weekday: number; startMinute: number; endMinute: number; isBreak: boolean };
export type BusyInterval = { start: number; end: number };
type Availability = {
  now: number; zone: string; rules: WeeklyRule[]; busy: BusyInterval[];
  duration: number; buffer: number; notice: number; horizon: number;
};

const minute = 60_000;
const step = 15 * minute;

function contains(rule: WeeklyRule, day: number, clock: number) {
  if (rule.endMinute > rule.startMinute) {
    return rule.weekday === day && rule.startMinute <= clock && clock < rule.endMinute;
  }
  return (rule.weekday === day && clock >= rule.startMinute)
    || (rule.weekday % 7 + 1 === day && clock < rule.endMinute);
}

// Offers and recurring rules use quarter-hour units. Walk real instants so
// missing wall times disappear and both occurrences of a repeated time survive.
export function availableStarts(input: Availability, candidate?: number): number[] {
  const { now, zone, rules, busy, duration, buffer, notice, horizon } = input;
  const firstStart = Math.ceil((now + notice * minute) / step) * step;
  const end = now + horizon * 24 * 60 * minute;
  if (candidate !== undefined && (candidate < firstStart || candidate % step !== 0)) return [];
  const firstTick = (candidate ?? firstStart) - buffer * minute;
  const lastEnd = candidate === undefined ? end : Math.min(end, candidate + (duration + buffer) * minute);
  const occupiedMinutes = duration + 2 * buffer;
  const result: number[] = [];
  let freeMinutes = 0;

  for (let tick = Math.floor(lastEnd / step) * step - step; tick >= firstTick; tick -= step) {
    const local = DateTime.fromMillis(tick, { zone });
    const matching = rules.filter(rule => contains(rule, local.weekday, local.hour * 60 + local.minute));
    const open = matching.some(rule => !rule.isBreak) && !matching.some(rule => rule.isBreak);
    const blocked = busy.some(interval => tick < interval.end && tick + step > interval.start);
    freeMinutes = open && !blocked ? freeMinutes + 15 : 0;
    if (freeMinutes >= occupiedMinutes) result.push(tick + buffer * minute);
  }
  return result.reverse();
}

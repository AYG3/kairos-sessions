"use client";

import { SearchSelect } from "@/components/ui/search-select";

import { DateTime } from "luxon";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import type { WeeklyRule } from "@/server/scheduling/availability";
import type { Save, Space } from "./studio";

const days = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const newRule: WeeklyRule = { weekday: 1, startMinute: 540, endMinute: 1020, isBreak: false };

function timeOptions(end: boolean) {
  return Array.from({ length: end ? 97 : 96 }, (_, tick) => {
    const minutes = tick * 15;
    const label = String(Math.floor(minutes / 60)).padStart(2, "0") + ":" + String(minutes % 60).padStart(2, "0");
    return { value: String(minutes), label };
  });
}

export function ScheduleForm({ space, save, onboarding, finish }: { space: Space; save: Save; onboarding: boolean; finish: () => void }) {
  const mentor = space.mentor;
  const zone = space.organization.zone;
  const [rules, setRules] = useState<WeeklyRule[]>(mentor?.rules.length ? mentor.rules : []);
  const [leave, setLeave] = useState((mentor?.timeOff || []).map(range => ({
    first: DateTime.fromJSDate(range.start, { zone }).toISODate()!,
    last: DateTime.fromJSDate(range.end, { zone }).minus({ days: 1 }).toISODate()!,
  })));
  function change(index: number, patch: Partial<WeeklyRule>) {
    setRules(rules.map((rule, i) => i === index ? { ...rule, ...patch } : rule));
  }
  function intervals(weekday: number, isBreak: boolean) {
    return rules.flatMap((rule, index) => rule.weekday === weekday && rule.isBreak === isBreak ? [{ rule, index }] : []);
  }
  function interval(rule: WeeklyRule, index: number) {
    const day = days[rule.weekday - 1];
    return <div className="availability-interval" key={index}>
      <SearchSelect label={day + (rule.isBreak ? " break start" : " start")} value={String(rule.startMinute)} options={timeOptions(false)} onChange={v => change(index, { startMinute: Number(v) })} />
      <SearchSelect label={day + (rule.isBreak ? " break end" : " end")} value={String(rule.endMinute)} options={timeOptions(true)} onChange={v => change(index, { endMinute: Number(v) })} />
      <Button variant="outline" onClick={() => setRules(rules.filter((_, i) => i !== index))}>Remove interval</Button>
    </div>;
  }

  return <form className="panel availability-editor" onSubmit={async e => { e.preventDefault(); const values = new FormData(e.currentTarget);
    if (await save({ action: "schedule", orgId: space.organization.id, displayName: String(values.get("displayName")), rules, timeOff: leave }) && onboarding) finish();
  }}>
    <h2>Weekly availability</h2><p>Times repeat in {zone}. An earlier end time finishes the next day.</p>
    {onboarding && !rules.some(rule => !rule.isBreak) && <Button variant="outline" onClick={() =>
      setRules([...rules, ...days.slice(0, 5).map((_, index) => ({ ...newRule, weekday: index + 1 }))])}>Use weekdays, 09:00–17:00</Button>}
    {days.map((day, i) => {
      const weekday = i + 1;
      const hours = intervals(weekday, false);
      return <fieldset className="availability-day" key={day} aria-label={day}>
        <label className="availability-toggle"><input type="checkbox" checked={!!hours.length} onChange={e =>
          setRules(e.target.checked ? [...rules, { ...newRule, weekday }] : rules.filter(rule => rule.weekday !== weekday || rule.isBreak))} />{day}</label>
        <div>{hours.length ? hours.map(({ rule, index }) => interval(rule, index)) : <span className="note">Unavailable</span>}
          {!!hours.length && <div className="availability-actions">
            <button type="button" className="inline-link" onClick={() => setRules([...rules, { ...newRule, weekday }])}>Add hours</button>
            <button type="button" className="inline-link" onClick={() => setRules([...rules.filter(rule => rule.isBreak || rule.weekday >= 6),
              ...days.slice(0, 5).flatMap((_, dayIndex) => hours.map(({ rule }) => ({ ...rule, weekday: dayIndex + 1 })))])}>Copy to weekdays</button>
          </div>}
        </div>
      </fieldset>;
    })}
    <details><summary>Breaks</summary><div className="panel">
      {days.map((day, i) => <fieldset className="availability-day" key={day} aria-label={day + " breaks"}><span>{day}</span>
        <div>{intervals(i + 1, true).map(({ rule, index }) => interval(rule, index))}
          <Button variant="outline" onClick={() => setRules([...rules, { ...newRule, weekday: i + 1, startMinute: 720, endMinute: 780, isBreak: true }])}>Add break</Button></div></fieldset>)}
    </div></details>
    <details><summary>Time off</summary><div className="panel">
    {leave.map((range, index) => <fieldset key={index} className="rule"><legend>Time off {index + 1}</legend>
      {(["first", "last"] as const).map(key => <label key={key}>{key === "first" ? "First day" : "Last day (inclusive)"}
        <input type="date" required value={range[key]} onChange={e => setLeave(leave.map((r, i) => i === index ? { ...r, [key]: e.target.value } : r))} /></label>)}
      <Button variant="outline" onClick={() => setLeave(leave.filter((_, i) => i !== index))}>Remove time off</Button></fieldset>)}
    <Button variant="outline" onClick={() => setLeave([...leave, { first: "", last: "" }])}>Add time off</Button>
    </div></details>
    <details><summary>Booking display name</summary><div className="panel">
      <label>Mentor display name<input name="displayName" defaultValue={mentor?.displayName} required maxLength={80} /></label>
    </div></details>
    <Button type="submit">{onboarding ? "Save and continue" : "Save availability"}</Button>
    {onboarding && <Button variant="outline" onClick={async () => {
      if (await save({ action: "skipAvailability", orgId: space.organization.id })) finish();
    }}>Skip for now</Button>}
  </form>;
}

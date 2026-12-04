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

export function ScheduleForm({ space, save }: { space: Space; save: Save }) {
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

  return <form className="panel" onSubmit={e => { e.preventDefault(); const values = new FormData(e.currentTarget);
    void save({ action: "schedule", orgId: space.organization.id, displayName: String(values.get("displayName")), rules, timeOff: leave });
  }}>
    <h2>Weekly availability</h2><p>Times repeat in {zone}. An earlier end time finishes the next day.</p>
    <label>Mentor display name<input name="displayName" defaultValue={mentor?.displayName} required maxLength={80} /></label>
    {!rules.some(rule => !rule.isBreak) && <p>Add weekly hours to show available dates on your booking page.</p>}
    {rules.map((rule, index) => <fieldset className="rule" key={index}><legend>{rule.isBreak ? "Break" : "Hours"} {index + 1}</legend>
      <SearchSelect label="Weekday" value={String(rule.weekday)} options={days.map((label, i) => ({ label, value: String(i + 1) }))} onChange={v => change(index, { weekday: Number(v) })} />
      <div className="pair"><SearchSelect label="Start" value={String(rule.startMinute)} options={timeOptions(false)} onChange={v => change(index, { startMinute: Number(v) })} />
      <SearchSelect label="End" value={String(rule.endMinute)} options={timeOptions(true)} onChange={v => change(index, { endMinute: Number(v) })} /></div>
      <Button variant="outline" onClick={() => setRules(rules.filter((_, i) => i !== index))}>Remove interval</Button>
    </fieldset>)}
    <Button variant="outline" onClick={() => setRules([...rules, newRule])}>Add weekly hours</Button>
    <Button variant="outline" onClick={() => setRules([...rules, { ...newRule, startMinute: 720, endMinute: 780, isBreak: true }])}>Add break</Button>
    <h3>Time off</h3>
    {leave.map((range, index) => <fieldset key={index} className="rule"><legend>Time off {index + 1}</legend>
      {(["first", "last"] as const).map(key => <label key={key}>{key === "first" ? "First day" : "Last day (inclusive)"}
        <input type="date" required value={range[key]} onChange={e => setLeave(leave.map((r, i) => i === index ? { ...r, [key]: e.target.value } : r))} /></label>)}
      <Button variant="outline" onClick={() => setLeave(leave.filter((_, i) => i !== index))}>Remove time off</Button></fieldset>)}
    <Button variant="outline" onClick={() => setLeave([...leave, { first: "", last: "" }])}>Add time off</Button>
    <Button type="submit">Save availability</Button>
  </form>;
}

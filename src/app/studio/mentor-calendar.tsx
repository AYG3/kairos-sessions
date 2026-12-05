"use client";

import { toast } from "sonner";

import { useEffect, useState } from "react";
import { DateTime } from "luxon";
import { ChevronLeft, ChevronRight, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { BookingChanges } from "@/components/booking-changes";

type Session = { id: string; start: string; title: string; confirmed: number; capacity: number;
  google: { meetUrl: string | null; error: string | null; revision: number; syncedRevision: number } | null };
type Week = { week: string; asOf: string; sessions: Session[] };
type Learner = { id: string; name: string };

function useCalendarData<T>(url: string, version: number) {
  const [result, setResult] = useState<{ url: string; version: number; data?: T; failed?: boolean }>();
  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      try {
        const response = await fetch(url, { signal: controller.signal, cache: "no-store" });
        if (!response.ok) throw new Error();
        const data = await response.json();
        if (!controller.signal.aborted) setResult({ url, version, data });
      } catch {
        if (!controller.signal.aborted) { setResult({ url, version, failed: true }); toast.error("Could not load the session schedule."); }
      }
    }
    void load();
    return () => controller.abort();
  }, [url, version]);
  return result?.url === url && result.version === version ? result : undefined;
}

function Roster({ url, version, refresh, upcoming }: { url: string; version: number; refresh: () => void; upcoming: boolean }) {
  const result = useCalendarData<Learner[]>(url, version);
  if (!result?.data) return <p role="status">{result?.failed ? "Could not load learners. Refresh the schedule to retry." : "Loading learners…"}</p>;
  return result.data.length ? <ul>{result.data.map(person => <li key={person.id}><strong>{person.name}</strong>
    {upcoming && <BookingChanges identity={{ id: person.id }} onChange={refresh} />}</li>)}</ul> : <p>No confirmed learners yet.</p>;
}

export function MentorCalendar({ org, zone }: { org: string; zone: string }) {
  const [day, setDay] = useState("");
  const [list, setList] = useState(false);
  const [selected, select] = useState("");
  const [version, setVersion] = useState(0);
  const base = "/api/studio/calendar?org=" + org;
  const result = useCalendarData<Week>(base + (day ? "&day=" + day : ""), version);
  const refresh = () => setVersion(v => v + 1);
  const week = result?.data;
  const monday = DateTime.fromISO(week?.week || day, { zone });
  function showWeek(value: string) { setDay(value); select(""); }
  const days = Array.from({ length: 7 }, (_, i) => monday.plus({ days: i }));
  const active = week?.sessions.find(s => s.id === selected);
  function sessionRow(s: Session) {
    const when = DateTime.fromISO(s.start, { zone });
    return <li key={s.id}><button className="session-entry" aria-expanded={selected === s.id}
      onClick={() => select(selected === s.id ? "" : s.id)}><time dateTime={s.start}>{when.toFormat(list ? "ccc d LLL, HH:mm" : "HH:mm")}</time>
      <strong>{s.title}</strong><span>{s.confirmed} of {s.capacity} confirmed</span></button></li>;
  }
  return <section className="panel studio-card mentor-calendar">
    <p className="calendar-zone note">Session times in {zone}</p>
    <div className="calendar-toolbar">
    <div className="calendar-tools week-navigation"><Button variant="outline" className="calendar-icon" aria-label="Previous week" title="Previous week" disabled={!week} onClick={() => showWeek(monday.minus({ weeks: 1 }).toISODate()!)}><ChevronLeft size={19} aria-hidden="true" /></Button>
      <label>Week containing<input type="date" value={week?.week || day} onChange={e => showWeek(e.target.value)} /></label>
      <Button variant="outline" className="calendar-icon" aria-label="Next week" title="Next week" disabled={!week} onClick={() => showWeek(monday.plus({ weeks: 1 }).toISODate()!)}><ChevronRight size={19} aria-hidden="true" /></Button>
      <Button variant="outline" onClick={() => { showWeek(""); refresh(); }}>This week</Button></div>
    <div className="calendar-tools"><Button variant="outline" aria-pressed={!list} onClick={() => setList(false)}>Calendar</Button>
      <Button variant="outline" aria-pressed={list} onClick={() => setList(true)}>List</Button>
      <Button variant="outline" className="calendar-icon" aria-label="Refresh schedule" title="Refresh schedule" onClick={refresh}><RefreshCw size={17} aria-hidden="true" /></Button></div>
    </div>
    {!week ? <p role="status">{result?.failed ? "Schedule unavailable. Refresh the schedule to retry." : "Loading schedule…"}</p> :
      <><h3>{monday.toFormat("d LLL")} – {days[6].toFormat("d LLL yyyy")}</h3>
        {!week.sessions.length && <p>No sessions scheduled this week.</p>}
        {week.sessions.length > 0 && (list ? <ul>{week.sessions.map(sessionRow)}</ul> : <div className="calendar-week">{days.map(date => <section key={date.toISODate()}>
          <h4>{date.toFormat("ccc d")}</h4><ul>{week.sessions.filter(s => DateTime.fromISO(s.start, { zone }).hasSame(date, "day")).map(sessionRow)}</ul>
        </section>)}</div>)}
        {active && <section><h3>{active.title} · Confirmed learners</h3>
          {active.google?.meetUrl && <a className="inline-link" href={active.google.meetUrl} target="_blank" rel="noreferrer">Open Google Meet</a>}
          {active.google && active.google.revision !== active.google.syncedRevision &&
            <p role="status">{active.google.error ?? "Google Calendar sync pending."}</p>}
          <Roster key={active.id} url={base + "&session=" + active.id} version={version} refresh={refresh} upcoming={active.start > week.asOf} /></section>}</>}
  </section>;
}

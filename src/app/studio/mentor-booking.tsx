"use client";

import { SearchSelect } from "@/components/ui/search-select";

import { toast } from "sonner";

import { useRef, useState } from "react";
import type { Space } from "./studio";
import { Button } from "@/components/ui/button";

export function MentorBooking({ space }: { space: Space }) {
  const [manual, setManual] = useState(true);
  const [pending, setPending] = useState(false);
  const last = useRef<{ details: string; key: string } | null>(null);
  const offers = (space.mentor?.offers || []).filter(offer => manual || offer.capacity > 1);
  return <details open><summary>Manage session reservations</summary><form className="panel studio-form" onSubmit={async event => {
    event.preventDefault(); setPending(true); const data = new FormData(event.currentTarget);
    const start = new Date(String(data.get("start")) + "Z").toISOString();
    const command = { action: manual ? "manual" : "schedule", offerId: data.get("offerId"), start,
      name: data.get("name"), email: data.get("email"), zone: space.organization.zone };
    const details = JSON.stringify(command);
    if (last.current?.details !== details) last.current = { details, key: crypto.randomUUID() };
    try {
      const response = await fetch("/api/bookings", { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...command, key: last.current.key }) });
      const result = await response.json();
      if (response.ok) toast.success(manual ? "Manual booking confirmed." : "Group occurrence scheduled.");
      else toast.error(result.error || "Could not book the session.");
    } catch { toast.error("Could not verify the result. Retry with the same details."); } finally { setPending(false); }
  }}>
    <div className="studio-fields studio-fields-pair"><SearchSelect label="Action" value={manual ? "manual" : "schedule"} onChange={v => setManual(v === "manual")} options={[
      { value: "manual", label: "Confirm a manual booking" }, { value: "schedule", label: "Schedule a group occurrence" }]} />
    {!!offers.length && <SearchSelect label="Published offer" name="offerId" options={offers.map(o => ({ value: o.id, label: o.title }))} />}</div>
    {offers.length ? <>
      <label>Session start (UTC)<input type="datetime-local" name="start" step="900" required /></label>
      {manual && <div className="studio-fields studio-fields-pair"><label>Learner name<input name="name" required maxLength={120} /></label><label>Learner email<input type="email" name="email" required /></label></div>}
      <Button type="submit" disabled={pending}>{pending ? "Saving…" : manual ? "Confirm booking" : "Schedule occurrence"}</Button></> : <p>Publish an offer with at least two seats to schedule a group occurrence.</p>}
    </form></details>;
}

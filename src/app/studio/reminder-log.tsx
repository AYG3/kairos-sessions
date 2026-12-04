"use client";

import { toast } from "sonner";

import { useState } from "react";
import { Button } from "@/components/ui/button";

type Row = { id: string; kind: string; dueAt: string; status: string; booking: { name: string }; capture: { text: string } | null };

export function ReminderLog({ orgId }: { orgId: string }) {
  const [log, setLog] = useState<{ rows: Row[]; dead: number }>();
  const [busy, setBusy] = useState(false);
  async function refresh() {
    setBusy(true);
    try {
      const response = await fetch("/api/studio/reminders?orgId=" + orgId);
      if (!response.ok) throw new Error();
      setLog(await response.json());
    } catch { toast.error("Could not load reminders. Try again."); }
    finally { setBusy(false); }
  }
  return <details><summary>Confirmation and reminder log</summary><section className="panel">
    <p>Capture mode saves a preview of each message. Times below show when the job is due.</p>
    <Button type="button" disabled={busy} onClick={refresh}>{busy ? "Loading…" : "Load latest reminders"}</Button>
    {log && <p role="status">{log.dead} jobs exhausted their retries.</p>}
    {log && (log.rows.length ? <ul>{log.rows.map(row => <li key={row.id}>
      <strong>{row.booking.name}</strong> · {row.kind.replace("_", " ")} · {row.status} · {new Date(row.dueAt).toLocaleString()}
      {row.capture && <p>{row.capture.text}</p>}</li>)}</ul> : <p>No reminders for your bookings yet.</p>)}
  </section></details>;
}

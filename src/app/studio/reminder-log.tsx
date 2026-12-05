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
    <p>See which messages are queued, delivered or need attention.</p>
    <Button type="button" disabled={busy} onClick={refresh}>{busy ? "Loading…" : "Load latest reminders"}</Button>
    {log && <p role="status">{log.dead} jobs exhausted their retries.</p>}
    {log && (log.rows.length ? <ul>{log.rows.map(row => <li key={row.id}>
      <strong>{row.booking.name}</strong> · {row.kind.replace("_", " ")} · {row.status} · {new Date(row.dueAt).toLocaleString()}
      {row.capture && <p>{row.capture.text}</p>}
      {["confirmation", "moved"].includes(row.kind) && ["queued", "paused", "dead", "captured"].includes(row.status) &&
        <Button variant="outline" disabled={busy} onClick={async () => {
          setBusy(true);
          try {
            const response = await fetch("/api/studio/reminders", { method: "POST", headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ id: row.id }) });
            if (!response.ok) { toast.error((await response.json().catch(() => null))?.error ?? "Could not queue this email."); return; }
            toast.success("Confirmation queued."); await refresh();
          } catch { toast.error("Could not queue this email."); }
          finally { setBusy(false); }
        }}>Queue confirmation now</Button>}
      </li>)}</ul> : <p>No reminders for your bookings yet.</p>)}
  </section></details>;
}

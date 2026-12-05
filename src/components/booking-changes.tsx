"use client";

import { toast } from "sonner";

import { useState } from "react";
import { Button } from "./ui/button";
import { cancellationTerms, type Policy } from "@/lib/cancellation-policy";

type Quote = { currency: string; original: string; canMove: boolean; policy: Policy; amount: number; credits: number };

export function BookingChanges({ identity, onChange }: { identity: { key: string } | { id: string }; onChange?: () => void }) {
  const [quote, setQuote] = useState<Quote | null>(null);
  const [busy, setBusy] = useState(false);
  async function submit(action: string, values: Record<string, unknown> = {}) {
    setBusy(true);
    try {
      const response = await fetch("/api/bookings/manage", { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...identity, action, ...values }) });
      const result = await response.json();
      if (!response.ok) { setQuote(null); toast.error(result.error || "Could not change booking."); return; }
      if (action === "quote") { setQuote(result); }
      else { setQuote(null); toast.success(action === "move" ? "Session moved." : "Booking cancelled."); onChange?.(); }
    } catch { toast.error("Connection interrupted. Check the booking again."); }
    finally { setBusy(false); }
  }
  return <section><Button variant="outline" disabled={busy} onClick={() => submit("quote")}>Review booking changes</Button>
    {quote && <><p>Session · {new Date(quote.original).toUTCString()}</p><p>{cancellationTerms(quote.policy)}</p>
      <p>Refund if you cancel now · {new Intl.NumberFormat("en-NG", { style: "currency", currency: quote.currency }).format(quote.amount / 100)}
      {quote.credits > 0 && " and one package credit"}</p>
      <Button disabled={busy} onClick={() => submit("cancel", { amount: quote.amount, credits: quote.credits, original: quote.original })}>Confirm cancellation</Button>
      {quote.canMove && <form onSubmit={e => { e.preventDefault();
        const value = new FormData(e.currentTarget).get("start");
        void submit("move", { original: quote.original, start: new Date(value + "Z").toISOString() });
      }}><label>New session start (UTC)<input type="datetime-local" name="start" required step="900" /></label><Button variant="outline" disabled={busy} type="submit">Move for free</Button></form>}
    </>}
    </section>;
}

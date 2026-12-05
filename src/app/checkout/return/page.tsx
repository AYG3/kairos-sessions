"use client";

import { SiteHeader } from "@/components/site-header";
import { toast } from "sonner";

import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { BookingChanges } from "@/components/booking-changes";

type Status = { currency: string; reference: string; state: string; booking: string; refund: { state: string; amount: number } | null; balance: number | null; packageCode: string | null };

export default function CheckoutReturn() {
  const [status, setStatus] = useState<Status | null>(null);
  const [error, setError] = useState("");
  const lastNotice = useRef("");
  const [attempt, refresh] = useState(0);
  const [bookingKey, setBookingKey] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    async function check() {
      const ref = new URLSearchParams(window.location.search).get("reference");
      const key = ref && sessionStorage.getItem("kairos:payment:" + ref);
      if (!key) { setError("Open this receipt in the browser tab where you started checkout."); return; }
      try {
        const response = await fetch("/api/payments", { method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "status", key }), signal: controller.signal });
        const data = await response.json();
        if (!response.ok || data.reference !== ref) throw new Error();
        setStatus(data); setBookingKey(key); setError("");
        if (data.state === "PENDING" || ["PENDING", "SUBMITTING", "REQUESTED"].includes(data.refund?.state)) timer = setTimeout(check, 15000);
      } catch { if (!controller.signal.aborted) setError("Payment verification is unavailable. Check again shortly."); }
    }
    void check();
    return () => { controller.abort(); clearTimeout(timer); };
  }, [attempt]);
  let title = "Checking your test payment";
  let detail = "This receipt updates when verification finishes.";
  if (status?.state === "INCOMPLETE") { title = "Payment unfinished"; detail = "Paystack reports that this attempt did not complete. Check the receipt again if you were debited."; }
  if (status?.state === "REVIEW") { title = "Payment needs review"; detail = "Contact the mentor with your payment reference before paying again."; }
  if (status?.booking === "CANCELLED") { title = "Booking cancelled"; detail = "The session has been released."; }
  if (status?.state === "PAID" && status.refund) {
    const labels: Record<string,string> = { REQUESTED: "Refund requested", SUBMITTING: "Submitting refund", PENDING: "Refund processing", SETTLED: "Refund processed", FAILED: "Refund failed", REVIEW: "Refund needs review" };
    title = labels[status.refund.state];
    detail = "Test refund amount · " + new Intl.NumberFormat("en-NG", { style: "currency", currency: status.currency }).format(status.refund.amount / 100);
  } else if (status?.state === "PAID" && status.booking === "CONFIRMED") { title = "Booking confirmed"; detail = "Your test payment has been verified and your seat is reserved."; }
  useEffect(() => {
    if (!status && !error) return;
    const key = JSON.stringify([status?.reference, status?.state, status?.booking, status?.refund?.state, error]);
    if (lastNotice.current === key) return;
    lastNotice.current = key;
    const refund = status?.refund?.state;
    if (error || refund === "FAILED") toast.error(error || title, { id: "payment-receipt" });
    else if (refund === "REVIEW" || ["REVIEW", "INCOMPLETE"].includes(status?.state || "")) toast.warning(title, { id: "payment-receipt" });
    else if (refund === "SETTLED" || (!refund && status?.state === "PAID" && status.booking === "CONFIRMED")) toast.success(title, { id: "payment-receipt" });
    else toast.info(title, { id: "payment-receipt" });
  }, [status, error, title]);
  return <main><SiteHeader context="Test payment receipt" />
    <section className="studio narrow panel" aria-live="polite"><h1>{title}</h1><p>{error || detail}</p>
      {status && <p>Reference · {status.reference}</p>}
      {status?.packageCode && <><p>Available credits · {status.balance}</p><label>Private package code<input readOnly value={status.packageCode} onFocus={e => e.target.select()} /></label></>}
      {status?.booking === "CONFIRMED" && <BookingChanges identity={{ key: bookingKey }} onChange={() => refresh(n => n + 1)} />}
      {(error || !status || status.state === "PENDING" || status.state === "INCOMPLETE") && <Button variant="outline" onClick={() => refresh(n => n + 1)}>Check again</Button>}
    </section></main>;
}

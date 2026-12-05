"use client";

import { SearchSelect } from "@/components/ui/search-select";

import { toast } from "sonner";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ActionLink } from "@/components/ui/action-link";
import { Button } from "@/components/ui/button";
import { cancellationTerms, type Policy } from "@/lib/cancellation-policy";

type Receipt = { state: string; expiresAt: string };
type Saved = { key: string; start: number; paymentReference?: string };

export function Reservation({ currency, offerId, policy, bundleSize, bundlePrice, testCheckout, start, zone, clear }: { currency: string; offerId: string; policy: Policy; bundleSize: number; bundlePrice: number | null; testCheckout: boolean; start: number | null; zone: string; clear: () => void }) {
  const router = useRouter();
  const storage = "kairos:hold:" + offerId;
  const [held, setHeld] = useState<(Saved & Receipt) | null>(null);
  const [remaining, setRemaining] = useState(0);
  const [pending, setPending] = useState(false);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [receiptReference, setReceiptReference] = useState("");
  const [bundle, setBundle] = useState(false);
  const [manageKey, setManageKey] = useState("");
  const attempt = useRef<{ signature: string; key: string } | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    async function restore() {
      const raw = sessionStorage.getItem(storage);
      if (!raw) return;
      try {
        const saved: Saved = JSON.parse(raw);
        const response = await fetch("/api/bookings", { method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "status", key: saved.key }), signal: controller.signal });
        const data = await response.json();
        if (controller.signal.aborted) return;
        setReceiptReference(saved.paymentReference || "");
        if (response.ok && data.state === "HELD") setHeld({ ...saved, ...data });
        else if (response.ok || response.status === 404) {
          if (data.state === "CONFIRMED") setManageKey(saved.key);
          else sessionStorage.removeItem(storage);
          toast[data.state === "CONFIRMED" ? "success" : "info"](data.state === "CONFIRMED" ? "Your booking is confirmed." : "Choose an available time for a new hold.");
        }
      } catch { if (!controller.signal.aborted) toast.error("Could not retrieve your hold. Refresh to try again."); }
    }
    void restore();
    return () => controller.abort();
  }, [storage]);

  useEffect(() => {
    if (!held) return;
    function tick() {
      const seconds = Math.max(0, Math.ceil((Date.parse(held!.expiresAt) - Date.now()) / 1000));
      setRemaining(seconds);
      if (!seconds) {
        sessionStorage.removeItem(storage); setHeld(null); attempt.current = null;
        toast.warning(held?.paymentReference ? "The hold window ended. Check your payment receipt." : "Your hold expired. Select an available time."); router.refresh();
      }
    }
    tick(); const timer = window.setInterval(tick, 1000);
    return () => window.clearInterval(timer);
  }, [held, router, storage]);

  const format = (value: number) => new Intl.DateTimeFormat("en-GB", { timeZone: zone, dateStyle: "medium", timeStyle: "short" }).format(value);
  return <div>
    {(manageKey || receiptReference) && <div className="booking-links">
      {manageKey && <ActionLink href={"/booking/manage#" + manageKey}>Manage booking</ActionLink>}
      {receiptReference && <ActionLink href={"/checkout/return?reference=" + encodeURIComponent(receiptReference)}>View test payment receipt</ActionLink>}
    </div>}
    {held ? <section><h3>Time held</h3><p>{format(held.start)} · {zone}</p>
      <p>Time remaining · {Math.floor(remaining / 60)}:{String(remaining % 60).padStart(2, "0")}</p>
      <p className="note">{testCheckout ? "Use Paystack test payment details to confirm this booking." : "This hold expires automatically. Online checkout is unavailable for this offer."}</p>
      {testCheckout && bundlePrice && <><SearchSelect label="Checkout option" value={bundle ? "package" : "single"} onChange={v => setBundle(v === "package")}
        options={[{ value: "single", label: "Single session" }, { value: "package", label: bundleSize + " sessions · " + new Intl.NumberFormat("en-NG", { style: "currency", currency }).format(bundlePrice / 100) + " total" }]} />
        {bundle && "Includes this session. Credits never expire, apply to this email and offer, and return on mentor cancellation or within the full-refund window."}</>}
      {testCheckout && <Button disabled={pending} onClick={async () => {
        setPending(true);
        try {
          const response = await fetch("/api/payments", { method: "POST", headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ action: "checkout", key: held.key, bundle, accepted: bundle ? { amount: bundlePrice, units: bundleSize } : undefined }) });
          const data = await response.json();
          if (!response.ok) { toast.error(data.error); return; }
          sessionStorage.setItem("kairos:payment:" + data.reference, held.key);
          sessionStorage.setItem(storage, JSON.stringify({ key: held.key, start: held.start, paymentReference: data.reference }));
          setReceiptReference(data.reference);
          window.location.assign(data.url);
        } catch { toast.error("Could not open test checkout. Retry before the hold expires."); }
        finally { setPending(false); }
      }}>Open test checkout</Button>}
      <details><summary>Use a package credit</summary><form onSubmit={async e => {
        e.preventDefault(); setPending(true);
        const packageKey = String(new FormData(e.currentTarget).get("packageKey")).trim();
        try {
          const r = await fetch("/api/bookings/manage", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "redeem", key: held.key, packageKey }) });
          const data = await r.json(); if (!r.ok) { toast.error(data.error); return; }
          setManageKey(held.key); setHeld(null); clear(); toast.success("Booking confirmed. Remaining package credits: " + data.balance); router.refresh();
        } catch { toast.error("Could not verify your credit. Retry with the same hold."); } finally { setPending(false); }
      }}><label>Private package code<input name="packageKey" required /></label><Button type="submit" disabled={pending}>Redeem one credit</Button></form></details>
      <Button variant="outline" disabled={pending} onClick={async () => {
        setPending(true);
        try {
          const response = await fetch("/api/bookings", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "cancel", key: held.key }) });
          if (!response.ok) throw new Error();
          const result = await response.json();
          setHeld(null); clear(); attempt.current = null; sessionStorage.removeItem(storage);
          toast[result.state === "EXPIRED" ? "warning" : "success"](result.state === "CONFIRMED" ? "Your booking is already confirmed." : result.state === "EXPIRED" ? "Your hold expired." : "Hold released.");
          router.refresh();
        } catch { toast.error("Could not release the hold. Try again."); } finally { setPending(false); }
      }}>Release hold</Button></section> : start !== null && <form onSubmit={async event => {
        event.preventDefault(); if (pending) return;
        const details = { action: "hold", offerId, start: new Date(start).toISOString(), zone, name, email, acceptedPolicy: policy };
        const signature = JSON.stringify(details);
        if (attempt.current?.signature !== signature) attempt.current = { signature, key: crypto.randomUUID() };
        const saved = { key: attempt.current.key, start };
        sessionStorage.setItem(storage, JSON.stringify(saved)); setPending(true);
        try {
          const response = await fetch("/api/bookings", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...details, key: saved.key }) });
          const data = await response.json();
          if (response.ok && data.state === "HELD") { setReceiptReference(""); setHeld({ ...saved, ...data }); toast.success("Time held. Complete your booking before the hold expires."); clear(); }
          else if (response.status < 500) {
            sessionStorage.removeItem(storage); attempt.current = null; toast.error(data.error || "This hold ended. Select a time.");
            if (response.status === 409 || response.ok) { clear(); router.refresh(); }
          } else throw new Error();
        } catch { toast.error("Connection interrupted. Retry with the same details to check your hold."); } finally { setPending(false); }
      }}><p>{format(start)} · {zone}</p>
      <label>Your name<input name="name" autoComplete="name" value={name} onChange={e => setName(e.target.value)} required maxLength={120} /></label>
      <label>Email address<input name="email" type="email" autoComplete="email" value={email} onChange={e => setEmail(e.target.value)} required maxLength={254} /></label>
      <p className="note">Holding this time accepts these cancellation terms. {cancellationTerms(policy)}</p>
      <Button type="submit" disabled={pending}>Hold this time</Button></form>}
  </div>;
}

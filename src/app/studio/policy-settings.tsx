"use client";

import { PriceInput, priceMinor } from "@/components/ui/price-input";
import { SearchSelect } from "@/components/ui/search-select";

import { toast } from "sonner";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { BookingChanges } from "@/components/booking-changes";
import { policySchema, type Policy } from "@/lib/cancellation-policy";
import type { Space, Save } from "./studio";

export function PolicySettings({ space, save }: { space: Space; save: Save }) {
  const paidOffers = (space.mentor?.offers ?? []).filter(offer => offer.priceMinor > 0);
  const [offerId, setOfferId] = useState("");
  const selectedOffer = paidOffers.find(offer => offer.id === offerId) ?? paidOffers[0];
  const policy = policySchema.parse(space.organization.policy);
  const labels: Record<keyof Policy, string> = { fullHours: "Full refund cutoff (hours)", partialHours: "Partial refund cutoff (hours)",
    partialPercent: "Partial refund (%)", moveHours: "Reschedule cutoff (hours)", maxMoves: "Maximum learner reschedules" };
  return <details><summary>Cancellation policy and packages</summary><form className="panel studio-form" onSubmit={e => {
    e.preventDefault(); const data = new FormData(e.currentTarget);
    const updated = { ...policy }; for (const key of Object.keys(labels) as (keyof Policy)[]) updated[key] = Number(data.get(key));
    void save({ action: "policy", orgId: space.organization.id, policy: updated });
  }}><h3>Policy for new bookings</h3><div className="studio-fields studio-fields-pair">{(Object.keys(labels) as (keyof Policy)[]).map(key => <label key={key}>{labels[key]}
    <input name={key} type="number" min="0" required defaultValue={policy[key]} /></label>)}</div><Button type="submit">Save policy</Button></form>
  {selectedOffer && <form className="panel studio-form" onSubmit={e => {
    e.preventDefault(); const data = new FormData(e.currentTarget);
    void save({ action: "package", orgId: space.organization.id, offerId: String(data.get("offerId")), size: Number(data.get("units")),
      price: priceMinor(data), acceptTerms: true });
  }}><h3>Publish a test package</h3><SearchSelect label="Offer" name="offerId" value={selectedOffer.id} onChange={setOfferId} options={paidOffers.map(o => ({ value: o.id, label: o.title }))} />
  <div className="studio-fields studio-fields-pair"><label>Total sessions<input type="number" name="units" min="2" max="100" required /></label>
    <label>Total package price ({selectedOffer.currency})<PriceInput key={selectedOffer.id} positive /></label></div>
  <label className="studio-terms"><input type="checkbox" required /> <span>Accept test terms: credits never expire, apply to the same learner and offer, and return on mentor cancellation or within the full-refund window.</span></label>
  <Button type="submit">Publish test package</Button></form>}</details>;
}

export function MentorChanges({ orgId }: { orgId: string }) {
  type Item = { id: string; name: string; block: { start: string; offer: { title: string } } };
  const [rows, setRows] = useState<Item[]>([]);
  const [selected, select] = useState("");
  const [message, report] = useState("");
  async function load() {
    try {
      const r = await fetch("/api/bookings/manage?org=" + orgId); if (!r.ok) throw new Error();
      const items: Item[] = await r.json(); setRows(items); select(items[0]?.id || ""); report(items.length ? "" : "No upcoming confirmed bookings.");
    } catch { report(""); toast.error("Bookings could not be loaded."); }
  }
  return <details><summary>Change confirmed bookings</summary><div className="panel">
    <Button variant="outline" onClick={load}>Load my upcoming bookings</Button>
    {rows.length > 0 && <SearchSelect label="Booking" value={selected} onChange={select} options={rows.map(row => ({
      value: row.id, label: [row.name, row.block.offer.title, new Date(row.block.start).toUTCString()].join(" · ") }))} />}
    {selected && <BookingChanges key={selected} identity={{ id: selected }} onChange={load} />}{message && <p role="status">{message}</p>}</div></details>;
}

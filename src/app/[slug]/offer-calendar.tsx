"use client";

import { SearchSelect, zoneOptions } from "@/components/ui/search-select";

import { useMemo, useState, useSyncExternalStore } from "react";
import type { PublishedWorkspace } from "@/server/scheduling/public-offers";
import { Reservation } from "./reservation";

const subscribe = () => () => {};
const localZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;
const selectedOffer = () => window.location.hash.slice(1);
function subscribeOffer(listener: () => void) {
  window.addEventListener("hashchange", listener);
  return () => window.removeEventListener("hashchange", listener);
}

export function OfferCalendar({ workspace }: { workspace: PublishedWorkspace }) {
  const offerId = useSyncExternalStore(subscribeOffer, selectedOffer, () => "");
  const [chosenZone, setZone] = useState("");
  const [chosenDay, setDay] = useState("");
  const [selected, setSelected] = useState<number | null>(null);
  const detected = useSyncExternalStore(subscribe, localZone, () => workspace.zone);
  const zone = chosenZone || detected;
  const offer = workspace.offers.find(item => item.id === offerId) ?? workspace.offers[0];
  const days = useMemo(() => {
    const formatter = new Intl.DateTimeFormat("en-GB", { timeZone: zone, dateStyle: "full" });
    const grouped = new Map<string, number[]>();
    for (const instant of offer.starts) {
      const key = formatter.format(instant);
      if (!grouped.has(key)) grouped.set(key, []);
      grouped.get(key)!.push(instant);
    }
    return grouped;
  }, [offer.starts, zone]);
  const day = days.has(chosenDay) ? chosenDay : [...days.keys()][0];
  const clock = new Intl.DateTimeFormat("en-GB", { timeZone: zone, hour: "2-digit", minute: "2-digit", timeZoneName: "shortOffset" });
  return <div className="booking-grid"><section><p className="eyebrow">{workspace.name}</p><h1>{offer.title}</h1>
    <p className="intro">With {offer.mentor}</p><dl><dt>Session</dt><dd>{offer.capacity === 1 ? "One to one" : "Group · " + offer.capacity + " seats"}</dd><dt>Duration</dt><dd>{offer.duration} minutes</dd><dt>Total price</dt>
    <dd>{new Intl.NumberFormat("en-NG", { style: "currency", currency: offer.currency }).format(offer.priceMinor / 100)}</dd></dl></section>
    <section className="panel"><h2>Available times</h2>
    {workspace.offers.length > 1 && <SearchSelect label="Session" value={offer.id} onChange={v => { window.location.hash = v; setSelected(null); }}
      options={workspace.offers.map(item => ({ value: item.id, label: item.title + " · " + item.mentor }))} />}
    <SearchSelect label="Your time zone" value={zone} onChange={setZone} options={zoneOptions([zone, detected, workspace.zone, "UTC", ...Intl.supportedValuesOf("timeZone")])} />
    {day ? <><SearchSelect label="Available dates" value={day} onChange={v => { setDay(v); setSelected(null); }} options={[...days.keys()].map(value => ({ value, label: value }))} />
    <ul className="slots">{days.get(day)?.map(instant => <li key={instant}><button type="button" aria-pressed={selected === instant} onClick={() => setSelected(instant)}>
      <time dateTime={new Date(instant).toISOString()}>{clock.format(instant)}</time></button></li>)}</ul></> :
    <p>No dates are available in this offer’s booking window. Check back for new dates or contact {offer.mentor}.</p>}
    <Reservation currency={offer.currency} key={offer.id} offerId={offer.id} policy={workspace.policy} bundleSize={offer.bundleSize} bundlePrice={offer.bundlePrice} testCheckout={workspace.testCheckout && offer.priceMinor > 0} start={selected !== null && days.get(day)?.includes(selected) ? selected : null} zone={zone} clear={() => setSelected(null)} />
    </section></div>;
}

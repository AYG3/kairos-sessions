"use client";

import { SearchSelect, zoneOptions } from "@/components/ui/search-select";

import { toast } from "sonner";

import { useState } from "react";
import { Button } from "@/components/ui/button";

const slots = ["2027-01-12T09:00:00Z", "2027-01-12T15:00:00Z"];
const zones = ["Africa/Lagos", "Europe/London", "America/New_York", "Asia/Kolkata"];

export function BookingPreview() {
  const [zone, setZone] = useState(zones[0]);
  const [selected, setSelected] = useState("");
  const [taken, setTaken] = useState(false);
  const [confirmed, setConfirmed] = useState(false);
  const format = (instant: string) => new Intl.DateTimeFormat("en-GB", {
    timeZone: zone, hour: "2-digit", minute: "2-digit", timeZoneName: "short",
  }).format(new Date(instant));

  function review() {
    if (selected === slots[0]) {
      toast.warning("That sample time is already taken.");
      setTaken(true);
      setSelected("");
    } else {
      toast.success("Sample booking reviewed.");
      setConfirmed(true);
    }
  }

  return <div className="booking-grid">
    <section>
      <p className="eyebrow">Career mentoring</p>
      <h1>Portfolio review</h1>
      <p className="intro">Bring one project. Leave with a clearer story about the decisions behind your work.</p>
      <dl><dt>Format</dt><dd>1:1 video session</dd><dt>Duration</dt><dd>45 minutes</dd>
      <dt>Total price</dt><dd>₦15,000</dd></dl>
      <p className="note">Sample session for usability testing. No payment is collected.</p>
    </section>
    <section className="panel">
      <h2>{confirmed ? "Booking reviewed" : "Choose a time"}</h2>
      <p>Tuesday, 12 January 2027</p>
      <SearchSelect label="Your time zone" value={zone} onChange={setZone} options={zoneOptions(zones)} />
      {confirmed ? <div role="status"><p>{format(selected)} · 45 minutes · ₦15,000</p>
        <Button variant="outline" onClick={() => {setConfirmed(false); setTaken(false); setSelected("");}}>Restart preview</Button>
      </div> : <>
        <div className="slots" aria-label="Session times">{slots.map((slot, i) =>
          <Button key={slot} disabled={taken && i === 0} aria-pressed={selected === slot}
            variant={selected === slot ? "default" : "outline"} onClick={() => setSelected(slot)}>
            {format(slot)}{taken && i === 0 ? " · Taken" : ""}
          </Button>)}</div>
        {taken && <p role="status">The earlier slot was taken. The later time is available.</p>}
        <p className="note">Sample policy · Full refund when cancelled at least 24 hours before the session.</p>
        <Button disabled={!selected} onClick={review}>Review booking</Button>
      </>}
    </section>
  </div>;
}

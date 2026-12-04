"use client";

import { useSyncExternalStore } from "react";
import { BookingChanges } from "@/components/booking-changes";

function subscribe(listener: () => void) {
  window.addEventListener("hashchange", listener);
  return () => window.removeEventListener("hashchange", listener);
}
export default function Page() {
  const key = useSyncExternalStore(subscribe, () => window.location.hash.slice(1), () => "");
  return <main><header><strong>Kairos Sessions</strong></header><section className="studio narrow panel"><h1>Manage booking</h1>
    {key ? <BookingChanges key={key} identity={{ key }} /> : <p>Open the private link provided with your booking.</p>}</section></main>;
}

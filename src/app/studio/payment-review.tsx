"use client";

import { toast } from "sonner";

import { useState } from "react";
import { Button } from "@/components/ui/button";

type Item = { currency: string; reference: string; amount: number; reviewReason: string | null; refund: { amount: number; state: string } | null };

export function PaymentReview({ orgId }: { orgId: string }) {
  const [items, setItems] = useState<Item[] | null>(null);
  return <details><summary>Payments needing attention</summary><div className="panel">
    <Button variant="outline" onClick={async () => {
      try {
        const response = await fetch("/api/studio/payments?org=" + encodeURIComponent(orgId), { cache: "no-store" });
        if (!response.ok) throw new Error();
        setItems((await response.json()).items);
      } catch { toast.error("Could not load payment exceptions."); }
    }}>Check recent exceptions</Button>
    {items?.length === 0 && <p>No payment exceptions.</p>}
    {items && <ul>{items.map(item => <li key={item.reference}><code>{item.reference}</code> · {item.refund ? "Refund " + item.refund.state.toLowerCase() : item.reviewReason} · {
      new Intl.NumberFormat("en-NG", { style: "currency", currency: item.currency }).format((item.refund?.amount ?? item.amount) / 100)
    }</li>)}</ul>}
  </div></details>;
}

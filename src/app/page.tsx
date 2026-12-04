import { BookingPreview } from "./booking-preview";
import Link from "next/link";

export default function Home() {
  return <main>
    <header><strong>Kairos Sessions</strong><Link href="/studio">Mentor studio →</Link></header>
    <BookingPreview />
  </main>;
}

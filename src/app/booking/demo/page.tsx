import { BookingPreview } from "../../booking-preview";
import { SiteHeader } from "@/components/site-header";

export const metadata = { title: "Sample booking | Kairos Sessions" };

export default function BookingDemo() {
  return <main><SiteHeader context="Booking demo" /><BookingPreview /></main>;
}

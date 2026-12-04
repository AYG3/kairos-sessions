import type { Metadata } from "next";
import { Toaster } from "sonner";
import "sonner/dist/styles.css";
import "./globals.css";

export const metadata: Metadata = {
  title: "Kairos Sessions | Booking preview",
  description: "Explore a sample mentoring session and review your booking.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return <html lang="en"><body>
    <Toaster theme="light" richColors closeButton position="top-center" duration={7000} />
    {children}
  </body></html>;
}

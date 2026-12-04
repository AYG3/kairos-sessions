import type { Metadata } from "next";
import { AppearanceProvider } from "@/components/appearance";
import "sonner/dist/styles.css";
import "./globals.css";

export const metadata: Metadata = {
  title: "Kairos Sessions | Mentoring on your schedule",
  description: "Publish mentoring sessions, share one booking link, and see your confirmed learners in Studio.",
  openGraph: { title: "Kairos Sessions", description: "One booking link for your mentoring sessions." },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return <html lang="en" suppressHydrationWarning><body><AppearanceProvider>{children}</AppearanceProvider></body></html>;
}

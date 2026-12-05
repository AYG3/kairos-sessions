import Link from "next/link";
import { House } from "lucide-react";
import { AppearanceControl } from "./appearance";

export function SiteHeader({ context, showHome = true }: { context?: string; showHome?: boolean }) {
  return <header className="site-header"><Link className="wordmark" href="/" aria-label="Kairos Sessions home">
    <span aria-hidden="true" className="brand-mark">K</span>Kairos Sessions</Link>
    <nav aria-label="Site navigation">{context && <span className="header-context">{context}</span>}
      <AppearanceControl />
      {showHome && <Link href="/" className="home-link"><House aria-hidden="true" size={17} strokeWidth={1.8} />Home</Link>}
    </nav></header>;
}

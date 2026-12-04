import Link from "next/link";
import { AppearanceControl } from "./appearance";

export function SiteHeader({ home = false, context }: { home?: boolean; context?: string }) {
  return <header className="site-header"><Link className="wordmark" href="/" aria-label="Kairos Sessions home">
    <span aria-hidden="true" className="brand-mark">K</span>Kairos Sessions</Link>
    <nav aria-label="Site navigation">{context && <span className="header-context">{context}</span>}
      <AppearanceControl />
      {home ? <Link href="/studio">Sign in</Link> : <Link href="/">Home</Link>}
    </nav></header>;
}

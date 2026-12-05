import Link from "next/link";
import { AppearanceControl } from "./appearance";
import { NavigationDrawer } from "./navigation-drawer";

function HomeLinks() {
  return <><a href="#how-it-works">How it works</a><Link href="/booking/demo">Booking demo</Link></>;
}

export function HomeNavbar() {
  return <header className="site-header home-navbar">
    <Link href="/" aria-label="Kairos Sessions home" className="wordmark"><span className="brand-mark" aria-hidden="true">K</span>Kairos Sessions</Link>
    <nav aria-label="Explore Kairos" className="home-destinations"><HomeLinks /></nav>
    <div className="home-account"><AppearanceControl />
      <Link className="nav-signin" href="/studio">Sign in</Link><Link className="nav-cta" href="/studio?mode=signup">Get started</Link>
      <NavigationDrawer label="Site menu" desktopWidth={960}><nav aria-label="Explore Kairos"><HomeLinks />
        <Link href="/studio">Sign in</Link><Link href="/studio?mode=signup">Get started</Link></nav></NavigationDrawer>
    </div>
  </header>;
}

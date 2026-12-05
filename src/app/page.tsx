import Link from "next/link";
import { ActionLink } from "@/components/ui/action-link";
import { HomeNavbar } from "@/components/home-navbar";

const signup = "/studio?mode=signup";

function CalendarExample() {
  return <figure className="calendar-example" aria-label="Example mentor calendar">
    <figcaption>Mentor calendar <span>Example</span></figcaption>
    <div className="calendar-paper"><p className="sample-month">January 2027</p>
      <div className="sample-week" aria-hidden="true">{["Mon", "Tue", "Wed", "Thu", "Fri"].map((day, i) =>
        <div key={day} className={i === 1 ? "sample-active" : undefined}><small>{day}</small><b>{11 + i}</b></div>)}</div>
      <div className="sample-event"><div className="sample-time"><time dateTime="2027-01-12T10:00:00+01:00">Tue 12 · 10:00</time><span>Africa/Lagos</span></div>
        <h2>Portfolio review</h2><p>45 minutes · One-to-one session</p>
        <div className="sample-roster"><span aria-hidden="true">✓</span> 1 of 1 seat confirmed</div>
      </div>
    </div>
  </figure>;
}

export default function Home() {
  return <main className="landing"><HomeNavbar />
    <section className="landing-hero"><div><h1>One booking link for your <em>mentoring sessions.</em></h1>
      <p>Set your availability once. Learners choose a time in their own time zone, and you see every confirmed session in your studio.</p>
      <div className="landing-actions"><Link className="cta action-primary" href={signup}>Create your workspace <span aria-hidden="true">→</span></Link>
        <ActionLink href="/booking/demo">Try a sample booking</ActionLink></div>
    </div><CalendarExample /></section>
    <section className="how-it-works" id="how-it-works"><h2>How it works</h2><ol>
      <li><h3>Publish a session</h3><p>Set your hours, session length and seat count for a one-to-one or group session.</p></li>
      <li><h3>Share your link</h3><p>Send one booking page to your learners. Each person sees the available times in their own time zone.</p></li>
      <li><h3>See who’s booked</h3><p>Open a session in your Studio calendar to see its confirmed learners and manage changes.</p></li>
    </ol></section>
    <section className="landing-close"><div><h2>Still arranging sessions over chat?</h2>
      <p>Give learners a link they can come back to whenever they need another session.</p></div>
      <Link className="cta action-primary" href={signup}>Create your workspace <span aria-hidden="true">→</span></Link>
    </section>
  </main>;
}

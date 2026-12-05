"use client";

import { toast } from "sonner";

import { useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { ActionLink } from "@/components/ui/action-link";
import { Button } from "@/components/ui/button";
import type { workspaces } from "@/server/tenancy/studio";
import type { StudioCommand } from "@/server/tenancy/input";
import { authClient, showAuthSuccess } from "./login-form";
import { StudioNavigation, useStudioNavigation } from "./studio-navigation";
import { ScheduleForm } from "./weekly-form";
import { MentorBooking } from "./mentor-booking";
import { WorkspaceForm } from "./workspace-form";
import { PriceInput, priceMinor } from "@/components/ui/price-input";
import { SearchSelect } from "@/components/ui/search-select";
import { MentorCalendar } from "./mentor-calendar";
import { PaymentReview } from "./payment-review";
import { ReminderLog } from "./reminder-log";
import { MentorChanges, PolicySettings } from "./policy-settings";

export type Space = Awaited<ReturnType<typeof workspaces>>[number];
export type Save = (command: StudioCommand) => Promise<boolean>;

export function Studio({ userId, spaces, google, calendar, calendarConnected }: {
  userId: string; spaces: Space[]; google: boolean; calendar: boolean; calendarConnected: boolean;
}) {
  useEffect(() => {
    const frame = requestAnimationFrame(() => showAuthSuccess(userId));
    return () => cancelAnimationFrame(frame);
  }, [userId]);
  const [selected, select] = useState("");
  const [busy, setBusy] = useState(false);
  const router = useRouter();
  const space = spaces.find(item => item.organization.id === selected) || spaces[0];

  const onboarding = !!space?.mentor && !space.availabilitySetupComplete;
  const navigation = useStudioNavigation(!!space, space?.role === "OWNER", onboarding);
  const calendarOutcome = useSearchParams().get("calendar");
  useEffect(() => {
    if (!calendarOutcome) return;
    const frame = requestAnimationFrame(() => {
      if (calendarOutcome === "connected") toast.success("Google Calendar connected.");
      if (calendarOutcome === "disconnected") toast.success("Google Calendar disconnected.");
      if (calendarOutcome === "error") toast.error("Google Calendar could not be connected. Try again.");
      router.replace("/studio?section=workspace", { scroll: false });
    });
    return () => cancelAnimationFrame(frame);
  }, [calendarOutcome, router]);
  const section = navigation.active.id;
  const heading = useRef<HTMLHeadingElement>(null);
  const previousSection = useRef(section);
  const nextWorkspace = useRef("");
  useEffect(() => {
    if (nextWorkspace.current && spaces.some(item => item.organization.id === nextWorkspace.current)) {
      nextWorkspace.current = "";
      router.replace("/studio?section=availability", { scroll: false });
    }
  }, [spaces, router]);
  useEffect(() => {
    if (previousSection.current !== section) heading.current?.focus();
    previousSection.current = section;
  }, [section]);

  const save: Save = async command => {
    setBusy(true);
    try {
      const response = await fetch("/api/studio", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(command) });
      const data = await response.json();
      if (!response.ok) { toast.error(data.error || "Could not save changes."); return false; }
      select(data.orgId);
      if (command.action === "create") nextWorkspace.current = data.orgId;
      toast.success(command.action === "publish" ? "Offer published." : "Changes saved."); router.refresh(); return true;
    } catch { toast.error("Connection failed. Refresh to check your changes."); return false; }
    finally { setBusy(false); }
  };

  return <section className="studio dashboard"><StudioNavigation navigation={navigation} workspace={space?.organization.name}
    switcher={space && <fieldset disabled={busy}><SearchSelect label="Workspace" value={space.organization.id} onChange={select} options={spaces.map(item => ({ value: item.organization.id, label: item.organization.name }))} /></fieldset>} onSignOut={async () => { try {
      const result = await authClient.signOut();
      if (result.error) throw new Error();
      toast.success("Signed out."); router.refresh();
    } catch { toast.error("Could not sign out. Try again."); } }} />
    <div className="dashboard-content"><div className="studio-top"><h1 ref={heading} tabIndex={-1}>{navigation.active.label}</h1></div>

    <fieldset disabled={busy}>
    <div hidden={section !== "workspace"}>
    {(google || calendar) && <section className="panel studio-card studio-settings"><h2>Google account</h2>
      {google && <Button variant="outline" onClick={async () => {
        try {
          const outcome = await authClient.linkSocial({ provider: "google", callbackURL: "/studio?section=workspace" });
          if (outcome.error) toast.error("Could not link your Google sign-in.");
        } catch { toast.error("Could not link your Google sign-in."); }
      }}>Link Google sign-in</Button>}
      {calendar && <form method="post" action="/api/studio/google-calendar">
        <p>{calendarConnected ? "New sessions sync to your Google Calendar." : "Connect your calendar to create events and Google Meet links."}</p>
        <Button type="submit" name="intent" value="connect">{calendarConnected ? "Reconnect calendar" : "Connect Google Calendar"}</Button>
        {calendarConnected && <Button type="submit" variant="outline" name="intent" value="disconnect">Disconnect calendar</Button>}
      </form>}
    </section>}
    {space?.role === "OWNER" && <form className="panel studio-card studio-settings studio-form" key={space.organization.id + space.organization.currency} onSubmit={event => {
      event.preventDefault();
      const value = new FormData(event.currentTarget).get("currency");
      if (value === "USD" || value === "NGN") void save({ action: "currency", orgId: space.organization.id, currency: value });
    }}>
      <SearchSelect label="Currency for new offers" name="currency" defaultValue={space.organization.currency} options={[
        { value: "NGN", label: "Nigerian naira (NGN)" }, { value: "USD", label: "US dollar (USD)" }
      ]} />
      <p className="note">Published offers and their packages keep their original currency.</p>
      <Button type="submit">Save currency</Button>
    </form>}
    <p className="note">Your mentor account ID · <code>{userId}</code></p>
    <details open={!spaces.length || undefined}><summary>Create a workspace</summary>
      <WorkspaceForm save={save} /></details></div>
    {space && <div key={space.organization.id}>
      {section === "calendar" && <MentorCalendar org={space.organization.id} zone={space.organization.zone} />}
      <div hidden={section !== "availability"}><ScheduleForm space={space} save={save} onboarding={onboarding}
        finish={() => router.replace("/studio?section=calendar", { scroll: false })} /></div>
      <div hidden={section !== "offers"}><div className="offers-layout">
        <section className="panel studio-card"><h2>Publish an offer</h2>
        <form className="studio-form" onSubmit={async e => { e.preventDefault(); const form = e.currentTarget; const values = new FormData(form);
          if (await save({ action: "publish", orgId: space.organization.id, title: String(values.get("title")), priceMinor: priceMinor(values), currency: space.organization.currency === "USD" ? "USD" : "NGN",
            capacity: Number(values.get("capacity")), duration: Number(values.get("duration")), buffer: Number(values.get("buffer")), notice: Number(values.get("notice")), horizon: Number(values.get("horizon")) })) form.reset();
        }}>
          <label>Session name<input name="title" required maxLength={80} /></label>
          <div className="studio-fields">
            <label>Price in {space.organization.currency}<PriceInput key={space.organization.currency} /></label>
            <label>Duration (minutes)<input name="duration" type="number" min="15" max="480" step="15" defaultValue="45" required /></label>
            <label>Seats per session<input name="capacity" type="number" min="1" max="200" defaultValue="1" required /></label>
          </div>
          <details className="offer-options" onInvalid={event => { event.currentTarget.open = true; }}>
            <summary>Booking rules</summary>
            <div className="studio-fields panel">
              <label>Buffer per side (minutes)<input name="buffer" type="number" min="0" max="120" step="15" defaultValue="0" required /></label>
              <label>Minimum notice (minutes)<input name="notice" type="number" min="0" max="43200" step="15" defaultValue="60" required /></label>
              <label>Booking horizon (days)<input name="horizon" type="number" min="1" max="90" defaultValue="30" required /></label>
            </div>
          </details>
          <Button type="submit">Publish offer</Button>
        </form>
        </section>
        {!!space.mentor?.offers.length && <section className="panel studio-card published-offers"><h2>Published sessions</h2>
          <ul>{space.mentor.offers.map(offer => <li key={offer.id}><strong>{offer.title}</strong>
            <span className="note">{offer.duration} min · {offer.capacity === 1 ? "One to one" : offer.capacity + " seats"} · {offer.priceMinor === 0 ? "Free" :
              new Intl.NumberFormat("en-NG", { style: "currency", currency: offer.currency }).format(offer.priceMinor / 100)}</span>
          </li>)}</ul>
          <ActionLink href={"/" + space.organization.slug}>View shareable booking page</ActionLink>
        </section>}
      </div></div>
      <div hidden={section !== "bookings"}>
      {!space.mentor?.offers.length && <p className="note">To schedule your first booking, <Link className="inline-link" href="/studio?section=offers">publish a session offer</Link>.</p>}
      {!!space.mentor?.offers.length && <MentorBooking key={space.organization.id} space={space} />}
      <MentorChanges key={"changes-" + space.organization.id} orgId={space.organization.id} />
      </div><div hidden={section !== "reminders"}><ReminderLog orgId={space.organization.id} /></div>
      <div hidden={section !== "billing"}>
      {space.role === "OWNER" && <PolicySettings key={"policy-" + space.organization.id} space={space} save={save} />}
      {space.role === "OWNER" && <PaymentReview key={space.organization.id} orgId={space.organization.id} />}
      {space.role === "OWNER" && <details><summary>Test checkout settings</summary>
        <form key={space.organization.id} className="panel" onSubmit={e => {
          e.preventDefault();
          void save({ action: "payout", orgId: space.organization.id, code: String(new FormData(e.currentTarget).get("code")) });
        }}><label>Paystack test subaccount code<input name="code" placeholder="ACCT_…" defaultValue={space.organization.testSubaccount ?? ""} required /></label>
          <Button type="submit">Save test subaccount</Button></form></details>}
      </div><div hidden={section !== "workspace"}>{space.role === "OWNER" && <details><summary>Add a mentor</summary><form className="panel" onSubmit={async e => {
        e.preventDefault(); const form = e.currentTarget;
        if (await save({ action: "member", orgId: space.organization.id, memberId: String(new FormData(form).get("memberId")) })) form.reset();
      }}><label>Mentor’s account ID<input name="memberId" required /></label><Button type="submit">Add mentor</Button></form></details>}
    </div></div>}</fieldset></div></section>;
}

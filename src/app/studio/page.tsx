import { headers } from "next/headers";
import { Suspense } from "react";
import { SiteHeader } from "@/components/site-header";
import { auth } from "@/server/auth";
import { workspaces } from "@/server/tenancy/studio";
import { LoginForm } from "./login-form";
import { Studio } from "./studio";
import { db } from "@/server/db";
import { calendarConfigured, googleIdentityConfigured } from "@/server/google-calendar";

async function Workspace({ searchParams }: Pick<PageProps<"/studio">, "searchParams">) {
  const requestHeaders = await headers();
  if (!process.env.DATABASE_URL) return <><SiteHeader /><p>Mentor setup needs a connected PostgreSQL database. Follow the database setup in the project README.</p></>;
  const session = await auth().api.getSession({ headers: requestHeaders });
  const google = googleIdentityConfigured();
  if (!session) {
    const params = await searchParams;
    return <div className="studio-auth-shell"><SiteHeader showHome={false} />
      <LoginForm initialSignup={params.mode === "signup"} google={google} googleError={params.google === "error"} /></div>;
  }
  const calendar = calendarConfigured();
  const [spaces, connection, linked] = await Promise.all([workspaces(session.user.id),
    calendar ? db().googleCalendarConnection.findUnique({ where: { userId: session.user.id }, select: { userId: true } }) : null,
    google ? db().account.findFirst({ where: { userId: session.user.id, providerId: "google" }, select: { id: true } }) : null]);
  return <Studio userId={session.user.id} spaces={spaces} google={google && !linked} calendar={calendar} calendarConnected={!!connection} />;
}

export default function Page({ searchParams }: PageProps<"/studio">) {
  return <main className="studio-shell">
    <Suspense fallback={<p>Loading workspace…</p>}><Workspace searchParams={searchParams} /></Suspense></main>;
}

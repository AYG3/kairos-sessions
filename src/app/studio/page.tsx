import { headers } from "next/headers";
import { Suspense } from "react";
import Link from "next/link";
import { auth } from "@/server/auth";
import { workspaces } from "@/server/tenancy/studio";
import { LoginForm } from "./login-form";
import { Studio } from "./studio";

async function Workspace() {
  const requestHeaders = await headers();
  if (!process.env.DATABASE_URL) return <p>Mentor setup needs a connected PostgreSQL database. Follow the database setup in the project README.</p>;
  const session = await auth().api.getSession({ headers: requestHeaders });
  if (!session) return <LoginForm />;
  const spaces = await workspaces(session.user.id);
  return <Studio userId={session.user.id} spaces={spaces} />;
}

export default function Page() {
  return <main><header><strong>Kairos Sessions</strong><Link href="/">Booking prototype</Link></header>
    <Suspense fallback={<p>Loading workspace…</p>}><Workspace /></Suspense></main>;
}

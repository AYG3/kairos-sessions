import { headers } from "next/headers";
import { Suspense } from "react";
import { SiteHeader } from "@/components/site-header";
import { auth } from "@/server/auth";
import { workspaces } from "@/server/tenancy/studio";
import { LoginForm } from "./login-form";
import { Studio } from "./studio";

async function Workspace({ searchParams }: Pick<PageProps<"/studio">, "searchParams">) {
  const requestHeaders = await headers();
  if (!process.env.DATABASE_URL) return <><SiteHeader /><p>Mentor setup needs a connected PostgreSQL database. Follow the database setup in the project README.</p></>;
  const session = await auth().api.getSession({ headers: requestHeaders });
  if (!session) return <><SiteHeader showHome={false} /><LoginForm initialSignup={(await searchParams).mode === "signup"} /></>;
  const spaces = await workspaces(session.user.id);
  return <Studio userId={session.user.id} spaces={spaces} />;
}

export default function Page({ searchParams }: PageProps<"/studio">) {
  return <main className="studio-shell">
    <Suspense fallback={<p>Loading workspace…</p>}><Workspace searchParams={searchParams} /></Suspense></main>;
}

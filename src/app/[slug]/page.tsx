import { SiteHeader } from "@/components/site-header";
import { Suspense } from "react";
import { connection } from "next/server";
import { notFound } from "next/navigation";
import { publishedWorkspace } from "@/server/scheduling/public-offers";
import { OfferCalendar } from "./offer-calendar";

async function PublicWorkspace({ params }: PageProps<"/[slug]">) {
  await connection();
  const { slug } = await params;
  const workspace = await publishedWorkspace(slug);
  if (!workspace) notFound();
  return <OfferCalendar workspace={workspace} />;
}

export default function Page(props: PageProps<"/[slug]">) {
  return <main><SiteHeader context="Published availability" />
    <Suspense fallback={<p>Loading sessions…</p>}><PublicWorkspace {...props} /></Suspense>
  </main>;
}

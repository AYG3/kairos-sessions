"use client";

import { useState } from "react";
import { addressError, suggestAddress } from "@/lib/workspace-address";
import { Button } from "@/components/ui/button";
import { SearchSelect, zoneOptions } from "@/components/ui/search-select";
import type { Save } from "./studio";

export function WorkspaceForm({ save }: { save: Save }) {
  const [name, setName] = useState("");
  const [custom, setCustom] = useState<string | null>(null);
  const [touched, setTouched] = useState(false);
  const slug = custom ?? suggestAddress(name);
  const issue = addressError(slug);
  return <form className="panel workspace-form" onSubmit={async event => {
    event.preventDefault();
    const form = event.currentTarget;
    if (issue) {
      setTouched(true);
      form.querySelector<HTMLInputElement>('[name="slug"]')?.focus();
      return;
    }
    if (await save({ action: "create", name, slug, zone: String(new FormData(form).get("zone")) })) {
      form.reset(); setName(""); setCustom(null); setTouched(false);
    }
  }}>
    <label htmlFor="workspace-name">Organization name</label>
    <input id="workspace-name" name="name" value={name} onChange={e => setName(e.target.value)} placeholder="e.g. AYG3 Studio" required maxLength={80} />
    <label htmlFor="workspace-slug">Booking link address</label>
    <p id="slug-format" className="field-hint">Choose the last part of your public booking URL. Use 2–60 lowercase letters or numbers, with single hyphens between words.</p>
    <input id="workspace-slug" name="slug" value={slug} placeholder="ayg3-studio" autoComplete="off" autoCapitalize="none" spellCheck={false}
      aria-required="true" aria-invalid={touched && !!issue} aria-describedby={touched && issue ? "slug-format slug-error" : "slug-format"}
      onChange={e => { setCustom(e.target.value); setTouched(true); }} onBlur={() => setTouched(true)} />
    {touched && issue ? <p id="slug-error" className="field-error">{issue}</p> :
      <p className="field-hint">Booking page · <code>/{slug || "ayg3-studio"}</code></p>}
    <SearchSelect label="Schedule time zone" name="zone" defaultValue="Africa/Lagos" options={zoneOptions(["UTC", ...Intl.supportedValuesOf("timeZone")])} />
    <Button type="submit">Create workspace</Button>
  </form>;
}

const reserved = new Set(["api", "studio", "login", "admin", "status", "pricing", "changelog", "privacy", "terms", "how-it-works", "dashboard", "support"]);

export function addressError(value: string) {
  if (value.length < 2 || value.length > 60 || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value)) {
    return "Use 2–60 lowercase letters or numbers. Separate words with single hyphens.";
  }
  return reserved.has(value) ? "This address is reserved. Choose a different booking link." : "";
}

export function suggestAddress(name: string) {
  return name.toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-").slice(0, 60).replace(/^-|-$/g, "");
}

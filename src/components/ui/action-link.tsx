import Link from "next/link";
import { ArrowRight } from "lucide-react";

export function ActionLink({ href, children }: { href: string; children: React.ReactNode }) {
  return <Link href={href} className="secondary-link">
    {children}<ArrowRight aria-hidden="true" size={16} strokeWidth={1.8} />
  </Link>;
}

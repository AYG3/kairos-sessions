import type { ButtonHTMLAttributes } from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const styles = cva("rounded-lg px-5 py-3 font-semibold cursor-pointer", {
  variants: { variant: {
    default: "bg-teal-900 text-white hover:bg-teal-800",
    outline: "border border-stone-400 bg-white hover:bg-stone-100",
  } },
  defaultVariants: { variant: "default" },
});

export function Button({ variant, className, ...props }:
  ButtonHTMLAttributes<HTMLButtonElement> & VariantProps<typeof styles>) {
  return <button type="button" className={cn(styles({ variant }), className)} {...props} />;
}

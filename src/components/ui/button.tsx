import type { ButtonHTMLAttributes } from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const styles = cva("rounded-lg px-5 py-3 font-semibold cursor-pointer", {
  variants: { variant: {
    default: "action-primary",
    outline: "action-outline",
  } },
  defaultVariants: { variant: "default" },
});

export function Button({ variant, className, ...props }:
  ButtonHTMLAttributes<HTMLButtonElement> & VariantProps<typeof styles>) {
  return <button type="button" className={cn(styles({ variant }), className)} {...props} />;
}

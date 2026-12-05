"use client";

import { Dialog } from "@base-ui/react/dialog";
import { Menu, X } from "lucide-react";
import { useEffect, useState } from "react";

export function NavigationDrawer({ label, children, desktopWidth }: {
  label: string; children: React.ReactNode; desktopWidth: number;
}) {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!open) return;
    const media = window.matchMedia("(min-width: " + desktopWidth + "px)");
    const onResize = () => { if (media.matches) setOpen(false); };
    media.addEventListener("change", onResize);
    return () => media.removeEventListener("change", onResize);
  }, [open, desktopWidth]);

  return <Dialog.Root open={open} onOpenChange={setOpen}>
    <Dialog.Trigger className="drawer-trigger" aria-label={label}><Menu size={19} aria-hidden="true" />Menu</Dialog.Trigger>
    <Dialog.Portal><Dialog.Backdrop className="drawer-backdrop" /><Dialog.Popup className="nav-drawer">
      <div className="drawer-heading"><Dialog.Title>{label}</Dialog.Title>
        <Dialog.Close aria-label="Close menu"><X size={20} /></Dialog.Close></div>
      <div onClick={e => { if (e.target instanceof Element && e.target.closest("a[href]")) setOpen(false); }}>{children}</div>
    </Dialog.Popup></Dialog.Portal>
  </Dialog.Root>;
}

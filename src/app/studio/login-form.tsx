"use client";

import { toast } from "sonner";

import { useEffect, useState } from "react";
import { createAuthClient } from "better-auth/react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";

export const authClient = createAuthClient();
const noticeKey = "kairos:auth-success:";
let pendingSuccess: { userId: string; action: string } | undefined;

export function showAuthSuccess(userId: string) {
  let action = pendingSuccess?.userId === userId ? pendingSuccess.action : undefined;
  pendingSuccess = undefined;
  try {
    action ??= sessionStorage.getItem(noticeKey + userId) ?? undefined;
    sessionStorage.removeItem(noticeKey + userId);
  } catch { /* In-memory handoff supports browsers with storage disabled. */ }
  if (action === "signup" || action === "signin") {
    toast.dismiss("auth-error");
    toast.success(action === "signup" ? "Your mentor account is ready." : "Signed in successfully.", { id: "auth-success" });
  }
}

export function LoginForm({ initialSignup = false, google = false, googleError = false }: {
  initialSignup?: boolean; google?: boolean; googleError?: boolean;
}) {
  const router = useRouter();
  const [signup, setSignup] = useState(initialSignup);
  const setError = (message: string) => toast.error(message, { id: "auth-error" });
  const [pending, setPending] = useState(false);
  useEffect(() => {
    if (!googleError) return;
    const frame = requestAnimationFrame(() => {
      toast.error("Google sign-in failed. If you have a Kairos account, sign in with email and link Google in Workspace settings.");
      router.replace("/studio");
    });
    return () => cancelAnimationFrame(frame);
  }, [googleError, router]);
  return <section className="studio narrow"><h1>Mentor studio</h1><form className="panel" onSubmit={async event => {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    const credentials = { email: String(values.get("email")), password: String(values.get("password")) };
    setPending(true);
    try {
      const result = signup ? await authClient.signUp.email({ ...credentials, name: String(values.get("name")) })
        : await authClient.signIn.email(credentials);
      if (result.error && result.error.status >= 500) {
        setError(signup ? "Account creation is temporarily unavailable. Please try again later." : "Sign-in is temporarily unavailable. Please try again later.");
      } else if (result.error) setError(result.error.message || "Please check your details.");
      else {
        pendingSuccess = { userId: result.data.user.id, action: signup ? "signup" : "signin" };
        try { sessionStorage.setItem(noticeKey + pendingSuccess.userId, pendingSuccess.action); }
        catch { /* Studio also consumes the in-memory handoff. */ }
        router.refresh();
      }
    } catch { setError("The sign-in service is unavailable. Please try again."); }
    finally { setPending(false); }
  }}>
    <h2>{signup ? "Create your account" : "Sign in"}</h2>
    {signup && <label>Your name<input name="name" autoComplete="name" required maxLength={80} /></label>}
    <label>Email<input name="email" type="email" autoComplete="email" required /></label>
    <label>Password<input name="password" type="password" minLength={8} autoComplete={signup ? "new-password" : "current-password"} required /></label>
    <Button type="submit" disabled={pending}>{pending ? (signup ? "Creating account…" : "Signing in…") : (signup ? "Create account" : "Sign in")}</Button>
    <Button variant="outline" disabled={pending} onClick={() => { setSignup(!signup); toast.dismiss("auth-error"); }}>{signup ? "Use existing account" : "New mentor account"}</Button>
    {google && <Button variant="outline" disabled={pending} onClick={async () => {
      try {
        const result = await authClient.signIn.social({ provider: "google", callbackURL: "/studio", errorCallbackURL: "/studio?google=error" });
        if (result.error) toast.error("Google sign-in failed. Try again or sign in with email.");
      } catch { toast.error("Google sign-in failed. Try again or sign in with email."); }
    }}>Continue with Google</Button>}
  </form></section>;
}

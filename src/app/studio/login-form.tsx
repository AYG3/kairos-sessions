"use client";

import { toast } from "sonner";

import { useEffect, useState } from "react";
import { createAuthClient } from "better-auth/react";
import { useRouter } from "next/navigation";
import { Eye, EyeOff } from "lucide-react";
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
  const [showPassword, setShowPassword] = useState(false);
  const [googlePending, setGooglePending] = useState(false);
  const busy = pending || googlePending;
  useEffect(() => {
    if (!googleError) return;
    const frame = requestAnimationFrame(() => {
      toast.error("Google sign-in failed. If you have a Kairos account, sign in with email and link Google in Workspace settings.");
      router.replace("/studio");
    });
    return () => cancelAnimationFrame(frame);
  }, [googleError, router]);
  return <section className="panel studio-auth" aria-labelledby="studio-auth-title">
    <div className="auth-heading">
      <p className="auth-context">Mentor Studio</p>
      <h1 id="studio-auth-title">{signup ? "Create your account" : "Sign in"}</h1>
    </div>
    <form className="auth-form" onSubmit={async event => {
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
      {signup && <div><label htmlFor="auth-name">Your name</label><input id="auth-name" name="name" autoComplete="name" required maxLength={80} /></div>}
      <div><label htmlFor="auth-email">Email</label><input id="auth-email" name="email" type="email" autoComplete="email" required /></div>
      <div><label htmlFor="auth-password">Password</label>
        <div className="auth-password">
          <input id="auth-password" name="password" type={showPassword ? "text" : "password"} minLength={8}
            autoComplete={signup ? "new-password" : "current-password"} aria-describedby={signup ? "auth-password-hint" : undefined} required />
          <button type="button" className="password-toggle" aria-controls="auth-password" aria-label={showPassword ? "Hide password" : "Show password"}
            onClick={() => setShowPassword(visible => !visible)}>
            {showPassword ? <EyeOff size={18} aria-hidden="true" /> : <Eye size={18} aria-hidden="true" />}
          </button>
        </div>
        {signup && <p id="auth-password-hint" className="note">Use at least 8 characters.</p>}
      </div>
      <Button type="submit" disabled={busy}>{pending ? (signup ? "Creating account…" : "Signing in…") : (signup ? "Create account" : "Sign in")}</Button>
    </form>
    {google && <div className="auth-alternative"><div className="auth-divider">or</div><Button variant="outline" disabled={busy} onClick={async () => {
      setGooglePending(true);
      try {
        const result = await authClient.signIn.social({ provider: "google", callbackURL: "/studio", errorCallbackURL: "/studio?google=error" });
        if (result.error) setError("Google sign-in failed. Try again or sign in with email.");
      } catch { setError("Google sign-in failed. Try again or sign in with email."); }
      finally { setGooglePending(false); }
    }}>{googlePending ? "Opening Google…" : "Continue with Google"}</Button></div>}
    <div className="auth-switch">
      <span>{signup ? "Already registered?" : "New to Kairos?"}</span>
      <button className="inline-link" type="button" disabled={busy}
        onClick={() => { setSignup(!signup); setShowPassword(false); toast.dismiss("auth-error"); }}>
        {signup ? "Use existing account" : "New mentor account"}
      </button>
    </div>
  </section>;
}

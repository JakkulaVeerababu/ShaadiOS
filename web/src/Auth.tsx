import { useEffect, useState, type ReactNode } from "react";
import { ArrowRight, LogOut, ShieldCheck } from "lucide-react";
import { api, EVENT_ID } from "./api";
import { clearSession, loginUrl, logoutUrl, restoreSession, secureMode } from "./session";
import "./auth.css";

export type Role = "organizer" | "viewer" | "usher";
const roleNames = { organizer: "Organiser", viewer: "Read-only viewer", usher: "Usher" };

export function AuthGate({ children }: { children: (role: Role) => ReactNode }) {
  const [role, setRole] = useState<Role | null>(null);
  const [busy, setBusy] = useState(secureMode);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!secureMode) return;
    let active = true;
    let timeout: number | undefined;
    const end = () => {
      active = false;
      clearSession();
      setRole(null);
      setBusy(false);
      setError("Your access has expired or changed. Sign in with an invited account.");
    };
    window.addEventListener("shaadios:signout", end);
    async function open() {
      try {
        const expiry = await restoreSession();
        if (!active || !expiry) return;
        const access = await api.access();
        if (!active) return;
        if (access.eventId !== EVENT_ID || !Object.hasOwn(roleNames, access.role)) {
          end();
          return;
        }
        timeout = window.setTimeout(end, Math.max(0, expiry - Date.now()));
        setRole(access.role);
      } catch {
        if (active) setError("We couldn’t confirm access. Check the wedding link and sign in again.");
      } finally {
        if (active) setBusy(false);
      }
    }
    void open();
    return () => {
      active = false;
      window.clearTimeout(timeout);
      window.removeEventListener("shaadios:signout", end);
    };
  }, []);

  async function navigate(logout: boolean) {
    setBusy(true);
    setRole(null);
    try {
      location.assign(logout ? logoutUrl() : await loginUrl());
    } catch {
      setBusy(false);
      setError("Sign-in is unavailable. Check that this site allows session storage and has a valid Cognito configuration.");
    }
  }

  if (!secureMode) return <>{children("organizer")}</>;
  if (!role) return <main className="signin">
    <section className="card">
      <div className="wordmark"><img src={import.meta.env.BASE_URL + "lotus.svg"} alt=""/>ShaadiOS</div>
      <p className="kicker">Private wedding workspace</p>
      <h1>Welcome back</h1>
      <p>Sign in with your invitation email and authenticator app to open this wedding.</p>
      {error && <p className="banner warn" role="alert">{error}</p>}
      <button type="button" className="btn btn-primary" disabled={busy} onClick={()=>navigate(false)}>
        {busy ? "Checking access…" : "Sign in with Amazon Cognito"} <ArrowRight aria-hidden size={17}/>
      </button>
      {error && <button className="linkish" onClick={()=>navigate(true)}>Use another account</button>}
    </section>
  </main>;
  return <>
    <div className="account-bar no-print">
      <span><ShieldCheck aria-hidden size={16}/> {roleNames[role]}</span>
      <button type="button" onClick={()=>navigate(true)}>Sign out <LogOut aria-hidden size={15}/></button>
    </div>
    {children(role)}
  </>;
}

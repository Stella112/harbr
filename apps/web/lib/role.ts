"use client";
// Acting role shared by every page (remembered per browser) + Sign-In-With-QoreChain on each switch: the role's
// keys sign a SIWQ message in this browser; the server verifies it against the ML-DSA-87 key registered on chain.
import { useEffect, useState } from "react";
import { signIn } from "./siwq";
import { ROLES, type Role } from "./keys";

const KEY = "harbr-role";

export type Session = { role: Role; address: string } | { role: Role; error: string } | null;

export function useActingRole(initial: Role = "EXPORTER") {
  const [role, setRoleState] = useState<Role>(initial);
  const [session, setSession] = useState<Session>(null);
  useEffect(() => {
    try {
      const r = localStorage.getItem(KEY) as Role | null;
      if (r && (ROLES as readonly string[]).includes(r)) setRoleState(r);
    } catch {
      /* storage blocked: default role */
    }
  }, []);
  useEffect(() => {
    let live = true;
    setSession(null);
    signIn(role).then((s) => live && setSession({ role, address: s.address })).catch((e) => live && setSession({ role, error: (e as Error).message }));
    return () => {
      live = false;
    };
  }, [role]);
  const setRole = (r: Role) => {
    setRoleState(r);
    try {
      localStorage.setItem(KEY, r);
    } catch {
      /* ignore */
    }
  };
  const signedIn = !!session && session.role === role && "address" in session;
  return { role, setRole, session, signedIn };
}

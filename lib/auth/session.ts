import "server-only";

import { cache } from "react";
import { io } from "next/cache";
import { redirect } from "next/navigation";
import type { User } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";

export type SessionProfile = {
  id: string;
  full_name: string;
  email: string | null;
  avatar_url: string | null;
  is_active: boolean;
  must_change_password: boolean;
};

export type Session = {
  user: User;
  profile: SessionProfile;
  roles: string[];
  permissions: string[];
  mustChangePassword: boolean;
};

/**
 * Reads the signed-in user, profile, roles and permissions.
 * Returns null when there is no valid, active session.
 */
const readSession = cache(async (): Promise<Session | null> => {
  // Supabase reads the clock while checking the token. Defer to request time
  // so it never runs during prerendering.
  await io();
  const supabase = await createClient();
  // The proxy already verified and refreshed the auth token with getUser().
  // Reading the session here avoids a second auth request per page.
  const {
    data: { session },
  } = await supabase.auth.getSession();
  const user = session?.user;

  if (!user) return null;

  const [{ data: profile }, { data: access }] = await Promise.all([
    supabase
      .from("profiles")
      .select(
        "id, full_name, email, avatar_url, is_active, must_change_password",
      )
      .eq("id", user.id)
      .maybeSingle(),
    supabase.rpc("get_my_access"),
  ]);

  if (!profile || profile.is_active === false) return null;

  const parsed = (access ?? {}) as {
    roles?: string[];
    permissions?: string[];
  };

  return {
    user,
    profile,
    roles: parsed.roles ?? [],
    permissions: parsed.permissions ?? [],
    mustChangePassword: Boolean(profile.must_change_password),
  };
});

/**
 * Session for normal app pages and actions.
 * Users who must change their password get no session, so every protected
 * page and server action rejects them until the password is changed.
 */
export async function getSession(): Promise<Session | null> {
  const session = await readSession();
  if (session?.mustChangePassword) return null;
  return session;
}

/**
 * Session for the password-change page and action only.
 */
export async function getSessionForPasswordChange(): Promise<Session | null> {
  return readSession();
}

export async function requireSession(): Promise<Session> {
  const session = await readSession();
  if (!session) redirect("/login");
  if (session.mustChangePassword) redirect("/ganti-sandi");
  return session;
}

export async function requirePasswordSession(): Promise<Session> {
  const session = await readSession();
  if (!session) redirect("/login");
  return session;
}

export async function requirePermission(permission: string): Promise<Session> {
  const session = await requireSession();
  if (!session.permissions.includes(permission)) {
    redirect("/dashboard?denied=1");
  }
  return session;
}

import "server-only";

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
};

export type Session = {
  user: User;
  profile: SessionProfile;
  roles: string[];
  permissions: string[];
};

/**
 * Reads the signed-in user, profile, roles and permissions.
 * Returns null when there is no valid, active session.
 */
export async function getSession(): Promise<Session | null> {
  // Supabase reads the clock while checking the token. Defer to request time
  // so it never runs during prerendering.
  await io();
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) return null;

  const [{ data: profile }, { data: access }] = await Promise.all([
    supabase
      .from("profiles")
      .select("id, full_name, email, avatar_url, is_active")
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
  };
}

export async function requireSession(): Promise<Session> {
  const session = await getSession();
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

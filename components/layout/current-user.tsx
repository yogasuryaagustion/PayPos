import { getSession } from "@/lib/auth/session";
import { UserMenu } from "./user-menu";

export async function CurrentUser() {
  const session = await getSession();
  if (!session) return null;

  return (
    <UserMenu
      name={session.profile.full_name || "Pengguna"}
      email={session.profile.email ?? session.user.email ?? ""}
      roles={session.roles}
    />
  );
}

export function CurrentUserSkeleton() {
  return (
    <div className="flex items-center gap-3">
      <div className="hidden h-8 w-32 animate-pulse rounded-lg bg-ios-fill-strong sm:block" />
      <div className="h-9 w-9 animate-pulse rounded-full bg-ios-fill-strong" />
    </div>
  );
}

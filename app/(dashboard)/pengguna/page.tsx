import type { Metadata } from "next";
import { Suspense } from "react";
import { CircleAlert, CircleCheck } from "lucide-react";
import { CreateUserForm } from "@/components/users/create-user-form";
import { UserRow, type UserRowData } from "@/components/users/user-row";
import { Card, CardDescription, CardTitle } from "@/components/ui/card";
import { PERMISSIONS } from "@/lib/auth/permissions";
import { requirePermission } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = {
  title: "Pengguna",
};

export default function UsersPage({ searchParams }: PageProps<"/pengguna">) {
  return (
    <Suspense fallback={<UsersSkeleton />}>
      <UsersContent searchParams={searchParams} />
    </Suspense>
  );
}

async function UsersContent({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [session, params] = await Promise.all([
    requirePermission(PERMISSIONS.usersManage),
    searchParams,
  ]);

  const supabase = await createClient();

  const [{ data: profiles }, { data: rolesData }, { data: userRoles }] =
    await Promise.all([
      supabase
        .from("profiles")
        .select(
          "id, full_name, email, is_active, must_change_password, created_at",
        )
        .order("created_at", { ascending: true }),
      supabase.from("roles").select("id, name, description").order("id"),
      supabase.from("user_roles").select("user_id, role_id"),
    ]);

  const roles = (rolesData ?? []).map((role) => ({
    id: role.id as string,
    name: role.name as string,
    description: role.description as string | null,
  }));

  const roleByUser = new Map<string, string>();
  for (const row of userRoles ?? []) {
    // One primary role per user, so the first row wins.
    if (!roleByUser.has(row.user_id as string)) {
      roleByUser.set(row.user_id as string, row.role_id as string);
    }
  }

  const users: UserRowData[] = (profiles ?? []).map((profile) => ({
    id: profile.id as string,
    name: (profile.full_name as string) || "Tanpa nama",
    email: (profile.email as string) || "",
    isActive: Boolean(profile.is_active),
    roleId: roleByUser.get(profile.id as string) ?? null,
    isSelf: profile.id === session.profile.id,
    mustChangePassword: Boolean(profile.must_change_password),
  }));

  const ok = typeof params.ok === "string" ? params.ok : null;
  const error = typeof params.error === "string" ? params.error : null;

  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-[34px] leading-tight font-bold tracking-[-0.035em]">
          Pengguna &amp; peran
        </h1>
        <p className="mt-1.5 text-[15px] text-ios-secondary">
          Tambah akun staf dan atur hak aksesnya. Setiap peran membuka menu
          yang berbeda.
        </p>
      </header>

      {ok ? (
        <div
          role="status"
          className="flex items-start gap-2 rounded-2xl bg-ios-green/15 px-4 py-3.5 text-[14px] font-medium text-[#1f8f3f]"
        >
          <CircleCheck className="mt-0.5 h-[18px] w-[18px] shrink-0" />
          <span>{ok}</span>
        </div>
      ) : null}

      {error ? (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-2xl bg-ios-red/10 px-4 py-3.5 text-[14px] font-medium text-ios-red"
        >
          <CircleAlert className="mt-0.5 h-[18px] w-[18px] shrink-0" />
          <span>{error}</span>
        </div>
      ) : null}

      <CreateUserForm
        roles={roles.map((role) => ({ id: role.id, name: role.name }))}
      />

      <Card className="p-0">
        <div className="px-5 pt-5 pb-4">
          <CardTitle>Daftar pengguna</CardTitle>
          <CardDescription>
            {users.length} akun terdaftar di toko ini.
          </CardDescription>
        </div>
        <ul className="divide-y divide-ios-separator/70 border-t border-ios-separator/70">
          {users.map((user) => (
            <UserRow
              key={user.id}
              user={user}
              roles={roles.map((role) => ({ id: role.id, name: role.name }))}
            />
          ))}
          {users.length === 0 ? (
            <li className="px-5 py-8 text-center text-[14px] text-ios-secondary">
              Belum ada pengguna.
            </li>
          ) : null}
        </ul>
      </Card>

      <div className="grid gap-4 sm:grid-cols-2">
        {roles.map((role) => (
          <Card key={role.id}>
            <CardTitle>{role.name}</CardTitle>
            <CardDescription>
              {role.description ?? "Peran pengguna."}
            </CardDescription>
          </Card>
        ))}
      </div>
    </div>
  );
}

function UsersSkeleton() {
  return (
    <div className="space-y-6">
      <div className="h-9 w-64 animate-pulse rounded-xl bg-ios-fill-strong" />
      <div className="h-[268px] animate-pulse rounded-[22px] bg-white/70" />
      <div className="h-[320px] animate-pulse rounded-[22px] bg-white/70" />
    </div>
  );
}

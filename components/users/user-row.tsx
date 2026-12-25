import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/input";
import { toggleUserActive, setUserRole } from "@/app/actions/users";
import { ROLE_BADGE, roleLabel } from "@/lib/auth/permissions";
import { ResetPasswordDialog } from "./reset-password-dialog";

export type UserRowData = {
  id: string;
  name: string;
  email: string;
  isActive: boolean;
  roleId: string | null;
  isSelf: boolean;
  mustChangePassword: boolean;
};

export function UserRow({
  user,
  roles,
}: {
  user: UserRowData;
  roles: { id: string; name: string }[];
}) {
  const initials = user.name
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join("");

  return (
    <li className="flex flex-col gap-4 px-5 py-4 sm:flex-row sm:items-center">
      <div className="flex min-w-0 flex-1 items-center gap-3">
        <div
          className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-[13px] font-semibold ${
            user.isActive
              ? "bg-gradient-to-b from-[#2f9bff] to-[#0071eb] text-white"
              : "bg-ios-fill-strong text-ios-gray"
          }`}
        >
          {initials || "U"}
        </div>
        <div className="min-w-0">
          <p className="flex flex-wrap items-center gap-2 text-[15px] font-semibold">
            <span className="truncate">{user.name || "Tanpa nama"}</span>
            {user.isSelf ? (
              <Badge className="bg-ios-blue-soft text-ios-blue">Anda</Badge>
            ) : null}
            <Badge
              className={
                user.isActive
                  ? "bg-ios-green/15 text-[#1f8f3f]"
                  : "bg-ios-red/10 text-ios-red"
              }
            >
              {user.isActive ? "Aktif" : "Nonaktif"}
            </Badge>
            {user.mustChangePassword ? (
              <Badge className="bg-ios-orange/15 text-[#b25e00]">
                Wajib ganti sandi
              </Badge>
            ) : null}
          </p>
          <p className="truncate text-[13px] text-ios-secondary">{user.email}</p>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2 sm:justify-end">
        {user.roleId ? (
          <Badge className={ROLE_BADGE[user.roleId]}>
            {roleLabel(user.roleId)}
          </Badge>
        ) : (
          <Badge>Tanpa peran</Badge>
        )}

        <form action={setUserRole} className="flex items-center gap-2">
          <input type="hidden" name="userId" value={user.id} />
          <Select
            name="roleId"
            defaultValue={user.roleId ?? roles[0]?.id}
            disabled={user.isSelf}
            aria-label={`Peran untuk ${user.name}`}
            className="h-9 w-[132px] rounded-xl text-[13px]"
          >
            {roles.map((role) => (
              <option key={role.id} value={role.id}>
                {role.name}
              </option>
            ))}
          </Select>
          <Button
            type="submit"
            variant="secondary"
            size="sm"
            disabled={user.isSelf}
          >
            Simpan
          </Button>
        </form>

        {!user.isSelf ? (
          <ResetPasswordDialog
            userId={user.id}
            userName={user.name}
            email={user.email}
            isActive={user.isActive}
          />
        ) : null}

        <form action={toggleUserActive}>
          <input type="hidden" name="userId" value={user.id} />
          <input
            type="hidden"
            name="active"
            value={user.isActive ? "false" : "true"}
          />
          <Button
            type="submit"
            variant={user.isActive ? "danger" : "secondary"}
            size="sm"
            disabled={user.isSelf}
          >
            {user.isActive ? "Nonaktifkan" : "Aktifkan"}
          </Button>
        </form>
      </div>
    </li>
  );
}

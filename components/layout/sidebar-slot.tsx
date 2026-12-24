import { getSession } from "@/lib/auth/session";
import { Sidebar } from "./sidebar";

export async function SidebarSlot() {
  const session = await getSession();
  return <Sidebar permissions={session?.permissions ?? []} />;
}

export function SidebarFallback() {
  return <Sidebar permissions={[]} />;
}

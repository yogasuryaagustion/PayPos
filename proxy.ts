import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import {
  TABLET_LOCK_COOKIE,
  isTabletLocked,
} from "./lib/auth/lock-state";

export async function proxy(request: NextRequest) {
  let response = NextResponse.next({ request });

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) =>
            request.cookies.set(name, value),
          );
          response = NextResponse.next({ request });
          cookiesToSet.forEach(({ name, value, options }) =>
            response.cookies.set(name, value, options),
          );
        },
      },
    },
  );

  // Refresh the auth token. Do not run code between createServerClient and getUser.
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const pathname = request.nextUrl.pathname;
  const isLogin = pathname === "/login";
  const isLockScreen = pathname === "/kunci";
  const locked = isTabletLocked(
    request.cookies.get(TABLET_LOCK_COOKIE)?.value,
  );

  function redirectTo(target: string) {
    const url = request.nextUrl.clone();
    url.pathname = target;
    url.search = "";
    return NextResponse.redirect(url);
  }

  if (!user && !isLogin) {
    return redirectTo("/login");
  }

  if (user && isLogin) {
    return redirectTo(locked ? "/kunci" : "/dashboard");
  }

  // While the tablet is locked, only the lock screen and its actions are
  // reachable. The lock cookie is cleared by unlock, cashier switch, and logout.
  if (user && locked && !isLockScreen) {
    return redirectTo("/kunci");
  }

  if (user && !locked && isLockScreen) {
    return redirectTo("/kasir");
  }

  return response;
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)",
  ],
};

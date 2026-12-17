import { NextRequest } from "next/server";
import { handlers } from "@/auth";

const { GET: authGET, POST: authPOST } = handlers;

const SESSION_COOKIE_REGEX = /(?:authjs|next-auth)\.session-token=/;

function syncSessionHintCookie(res: Response, pathname: string, hasSessionBody?: boolean): Response {
  const setCookieHeader = res.headers.get("set-cookie") || "";
  const isCallback = pathname.includes("/callback/");
  const isSignOut = pathname.endsWith("/signout");

  // Clone headers so we can append a non-HttpOnly hint cookie safely
  const headers = new Headers(res.headers);

  if (isSignOut || hasSessionBody === false) {
    headers.append("Set-Cookie", "el_has_session=; Path=/; Max-Age=0; SameSite=Lax");
  } else if (
    hasSessionBody === true ||
    (isCallback && SESSION_COOKIE_REGEX.test(setCookieHeader))
  ) {
    headers.append("Set-Cookie", "el_has_session=1; Path=/; Max-Age=2592000; SameSite=Lax");
  } else {
    return res;
  }

  return new Response(res.body, {
    status: res.status,
    statusText: res.statusText,
    headers,
  });
}

export async function GET(req: NextRequest) {
  const res = await authGET(req);
  const pathname = req.nextUrl.pathname;

  if (pathname.endsWith("/session")) {
    let hasSession = false;
    try {
      const cloned = res.clone();
      const data = await cloned.json();
      hasSession = Boolean(data && typeof data === "object" && data.user);
    } catch {
      return res;
    }
    return syncSessionHintCookie(res, pathname, hasSession);
  }

  return syncSessionHintCookie(res, pathname);
}

export async function POST(req: NextRequest) {
  const res = await authPOST(req);
  return syncSessionHintCookie(res, req.nextUrl.pathname);
}

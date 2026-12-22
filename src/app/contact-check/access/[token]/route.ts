import { cookies } from "next/headers";
import { CONTACT_CHECK_GRANT_COOKIE, getActiveContactCheckGrant } from "@/lib/contact-check-access";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ token: string }> },
) {
  const { token } = await params;
  const grant = await getActiveContactCheckGrant(token);
  if (!grant) {
    return new Response("This contact link is invalid or expired.", {
      status: 404,
      headers: { "Cache-Control": "no-store" },
    });
  }

  const appUrl = process.env.BETTER_AUTH_URL?.trim();
  if (!appUrl) {
    return new Response("Contact access links are not configured.", {
      status: 500,
      headers: { "Cache-Control": "no-store" },
    });
  }

  const cookieStore = await cookies();
  cookieStore.set(CONTACT_CHECK_GRANT_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/contact-check/",
    maxAge: Math.max(
      1,
      Math.floor((grant.expiresAt.getTime() - Date.now()) / 1000),
    ),
  });

  const response = Response.redirect(
    new URL("/contact-check/confirm", appUrl),
    303,
  );
  response.headers.set("Cache-Control", "no-store");
  return response;
}

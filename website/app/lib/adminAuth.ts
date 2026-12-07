import { NextRequest, NextResponse } from "next/server";

/**
 * Admin guard. When OMNISAVER_ADMIN_TOKEN is configured (Cloudflare secret),
 * admin/config-write requests must send it as `x-admin-token` or Bearer.
 * When unset, legacy behaviour is kept so production does not break before
 * the secret is provisioned — set the secret to enforce auth.
 */
export function requireAdmin(req: NextRequest): NextResponse | null {
  const expected = process.env.OMNISAVER_ADMIN_TOKEN;
  if (!expected) return null;
  const provided =
    req.headers.get("x-admin-token") ||
    (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
  let diff = provided.length ^ expected.length;
  const len = Math.max(provided.length, expected.length);
  for (let i = 0; i < len; i++) {
    diff |= (provided.charCodeAt(i) || 0) ^ (expected.charCodeAt(i) || 0);
  }
  if (diff !== 0) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  return null;
}

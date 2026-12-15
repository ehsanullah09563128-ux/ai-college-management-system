/**
 * Session authentication (signed JWT in an httpOnly cookie) + RBAC guards.
 * The user row is re-read on every request so disabled accounts lose access
 * immediately.
 */
import { SignJWT, jwtVerify } from "jose";
import { cookies, headers } from "next/headers";
import { cache } from "react";
import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { users } from "@/db/schema";
import { can, type Permission } from "./rbac";
import type { Role } from "./types";

const COOKIE = "ilc_session";
const MAX_AGE = 60 * 60 * 12;
const secret = () =>
  new TextEncoder().encode(process.env.SESSION_SECRET ?? "dev-only-secret-change-me-in-production-0123456789");

export async function createSession(userId: number, role: Role) {
  const token = await new SignJWT({ uid: userId, role })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(`${MAX_AGE}s`)
    .sign(secret());
  const h = await headers();
  const secure = h.get("x-forwarded-proto") === "https";
  (await cookies()).set(COOKIE, token, { httpOnly: true, sameSite: "lax", secure, path: "/", maxAge: MAX_AGE });
}

export async function destroySession() {
  (await cookies()).delete(COOKIE);
}

export type SessionUser = typeof users.$inferSelect;

export const getCurrentUser = cache(async (): Promise<SessionUser | null> => {
  const token = (await cookies()).get(COOKIE)?.value;
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, secret());
    const [user] = await db.select().from(users).where(eq(users.id, Number(payload.uid))).limit(1);
    if (!user || user.status !== "active") return null;
    return user;
  } catch {
    return null;
  }
});

export async function requireUser() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  return user;
}

/** Page / action guard. Redirects to the dashboard when the role lacks the permission. */
export async function requirePerm(perm: Permission) {
  const user = await requireUser();
  if (!can(user.role, perm)) redirect("/dashboard?error=You+do+not+have+access+to+that+area");
  return user;
}

export async function requireLearner() {
  const user = await requirePerm("learn.access");
  return user;
}

export async function getIp() {
  const h = await headers();
  return h.get("x-forwarded-for")?.split(",")[0]?.trim() ?? h.get("x-real-ip") ?? "local";
}

export async function getOrigin() {
  if (process.env.APP_URL) return process.env.APP_URL.replace(/\/$/, "");
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3000";
  const proto = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https");
  return `${proto}://${host}`;
}

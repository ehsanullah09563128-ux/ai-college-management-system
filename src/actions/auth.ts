"use server";

import bcrypt from "bcryptjs";
import { createHash, randomBytes } from "crypto";
import { and, eq, isNull, gt } from "drizzle-orm";
import { redirect } from "next/navigation";
import { db } from "@/db";
import { users, registrationTokens, passwordResets, enrolments, leads, qualifications, leadContacts } from "@/db/schema";
import { createSession, destroySession, getIp, getOrigin } from "@/lib/auth";
import { rateLimit, resetLimit } from "@/lib/ratelimit";
import { audit, activity, notifyRole } from "@/lib/notify";
import { queueEmail } from "@/lib/emails";
import { str } from "@/lib/utils";

const sha = (t: string) => createHash("sha256").update(t).digest("hex");

function validatePassword(pw: string) {
  if (pw.length < 8) return "Password must be at least 8 characters.";
  if (!/[A-Za-z]/.test(pw) || !/\d/.test(pw)) return "Password must contain letters and numbers.";
  return null;
}

const back = (path: string, error: string): never => redirect(`${path}?error=${encodeURIComponent(error)}`);

export async function login(fd: FormData) {
  const email = str(fd, "email").toLowerCase();
  const password = String(fd.get("password") ?? "");
  const ip = await getIp();
  const key = `login:${ip}:${email}`;
  const rl = rateLimit(key, 8, 15 * 60_000);
  if (!rl.ok) back("/login", `Too many attempts. Try again in ${Math.ceil(rl.retryInSec / 60)} minute(s).`);
  const [user] = await db.select().from(users).where(eq(users.email, email)).limit(1);
  const ok = user?.passwordHash ? await bcrypt.compare(password, user.passwordHash) : await bcrypt.compare(password, "$2a$10$invalidinvalidinvalidinvalidinvalidinvalidinvalidinvalidinv");
  if (!user || !ok) {
    await audit(user?.id ?? null, "auth.login_failed", "user", user?.id, { email }, ip);
    back("/login", "Invalid email or password.");
  }
  if (user.status === "invited") back("/login", "Your account is not active yet. Please use the registration link in your welcome email.");
  if (user.status !== "active") back("/login", "This account has been disabled.");
  resetLimit(key);
  await db.update(users).set({ lastLoginAt: new Date() }).where(eq(users.id, user.id));
  await createSession(user.id, user.role);
  await audit(user.id, "auth.login", "user", user.id, undefined, ip);
  redirect("/dashboard");
}

export async function logout() {
  await destroySession();
  redirect("/login");
}

export async function requestPasswordReset(fd: FormData) {
  const email = str(fd, "email").toLowerCase();
  const ip = await getIp();
  if (!rateLimit(`reset:${ip}`, 5, 15 * 60_000).ok) back("/forgot-password", "Too many requests. Please try later.");
  const [user] = await db.select().from(users).where(eq(users.email, email)).limit(1);
  let devLink = "";
  if (user && user.status === "active") {
    const token = randomBytes(32).toString("hex");
    await db.insert(passwordResets).values({ tokenHash: sha(token), userId: user.id, expiresAt: new Date(Date.now() + 3600_000) });
    const link = `${await getOrigin()}/reset-password/${token}`;
    await queueEmail("password_reset", { email: user.email, id: user.id }, { name: user.name, link });
    await audit(user.id, "auth.reset_requested", "user", user.id, undefined, ip);
    if (!process.env.RESEND_API_KEY) devLink = link;
  }
  const msg = "If that email exists, a reset link has been sent." + (devLink ? ` (Dev mode – no email provider configured: ${devLink})` : "");
  redirect(`/forgot-password?ok=${encodeURIComponent(msg)}`);
}

export async function resetPassword(fd: FormData) {
  const token = str(fd, "token");
  const pw = String(fd.get("password") ?? "");
  const path = `/reset-password/${token}`;
  const bad = validatePassword(pw);
  if (bad) back(path, bad);
  if (pw !== String(fd.get("confirm") ?? "")) back(path, "Passwords do not match.");
  const [row] = await db.select().from(passwordResets).where(and(eq(passwordResets.tokenHash, sha(token)), isNull(passwordResets.usedAt), gt(passwordResets.expiresAt, new Date()))).limit(1);
  if (!row) back(path, "This reset link is invalid or has expired.");
  await db.update(users).set({ passwordHash: await bcrypt.hash(pw, 10) }).where(eq(users.id, row.userId));
  await db.update(passwordResets).set({ usedAt: new Date() }).where(eq(passwordResets.id, row.id));
  await audit(row.userId, "auth.password_reset", "user", row.userId);
  redirect("/login?ok=Password+updated.+You+can+now+sign+in.");
}

/** Learner (or staff invitee) completes registration from a secure link. */
export async function completeRegistration(fd: FormData) {
  const token = str(fd, "token");
  const path = `/register/${token}`;
  const pw = String(fd.get("password") ?? "");
  const bad = validatePassword(pw);
  if (bad) back(path, bad);
  if (pw !== String(fd.get("confirm") ?? "")) back(path, "Passwords do not match.");
  if (fd.get("consent") !== "on") back(path, "You must accept the privacy notice to continue.");
  const [row] = await db.select().from(registrationTokens).where(and(eq(registrationTokens.token, token), isNull(registrationTokens.usedAt))).limit(1);
  if (!row || row.expiresAt < new Date()) back(path, "This registration link is invalid or has expired.");
  const [user] = await db.select().from(users).where(eq(users.id, row.userId));
  await db.update(users).set({
    passwordHash: await bcrypt.hash(pw, 10), status: "active", phone: str(fd, "phone") || user.phone, lastLoginAt: new Date(),
    profile: { dob: str(fd, "dob"), address: str(fd, "address"), emergencyContact: str(fd, "emergency"), consentAt: new Date().toISOString() },
  }).where(eq(users.id, user.id));
  await db.update(registrationTokens).set({ usedAt: new Date() }).where(eq(registrationTokens.id, row.id));

  if (row.enrolmentId) {
    const [enr] = await db.update(enrolments).set({ registrationStatus: "completed", status: "active", startedAt: new Date() }).where(eq(enrolments.id, row.enrolmentId)).returning();
    const [q] = await db.select().from(qualifications).where(eq(qualifications.id, enr.qualificationId));
    await db.update(leads).set({ status: "enrolled", updatedAt: new Date() }).where(eq(leads.learnerId, user.id));
    const [lead] = await db.select().from(leads).where(eq(leads.learnerId, user.id));
    if (lead) await db.insert(leadContacts).values({ leadId: lead.id, channel: "system", summary: "Learner completed registration and was enrolled." });
    await notifyRole("admissions", { title: "Registration completed", body: `${user.name} activated their account for ${q.title}`, href: "/admissions", type: "admissions" });
    await queueEmail("registration_confirmation", { email: user.email, id: user.id }, { name: user.name, link: `${await getOrigin()}/learn` });
    await activity(user.id, "registration", `${user.name} completed registration`, "/admissions");
  }
  await audit(user.id, "auth.registration_completed", "user", user.id, undefined, await getIp());
  await createSession(user.id, user.role);
  redirect("/dashboard?ok=Welcome!+Your+account+is+active.");
}

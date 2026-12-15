import { getOrigin } from "@/lib/auth";
import { runReminders } from "@/lib/reminders";

export const dynamic = "force-dynamic";

/** Vercel Cron compatible. Set CRON_SECRET to require `Authorization: Bearer <secret>`. */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (secret && req.headers.get("authorization") !== `Bearer ${secret}`) return new Response("Unauthorized", { status: 401 });
  const sent = await runReminders(await getOrigin());
  return Response.json({ ok: true, remindersSent: sent });
}

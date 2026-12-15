import { and, count, desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { notifications } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth";

export const dynamic = "force-dynamic";

/** Server-Sent Events: pushes unread count + latest notifications whenever they change. */
export async function GET(req: Request) {
  const user = await getCurrentUser();
  if (!user) return new Response("Unauthorized", { status: 401 });
  const enc = new TextEncoder();
  let last = "";
  let timer: ReturnType<typeof setInterval> | undefined;
  let ticks = 0;

  const stream = new ReadableStream({
    async start(controller) {
      const push = async () => {
        try {
          const [{ n }] = await db.select({ n: count() }).from(notifications).where(and(eq(notifications.userId, user.id), eq(notifications.read, false)));
          const items = await db.select().from(notifications).where(eq(notifications.userId, user.id)).orderBy(desc(notifications.id)).limit(6);
          const payload = JSON.stringify({ unread: n, items });
          if (payload !== last) {
            last = payload;
            controller.enqueue(enc.encode(`data: ${payload}\n\n`));
          } else controller.enqueue(enc.encode(": keep-alive\n\n"));
          if (++ticks > 12) {
            clearInterval(timer);
            controller.close(); // EventSource reconnects automatically
          }
        } catch {
          clearInterval(timer);
          controller.close();
        }
      };
      await push();
      timer = setInterval(push, 5000);
      req.signal.addEventListener("abort", () => {
        clearInterval(timer);
        try { controller.close(); } catch {}
      });
    },
    cancel() {
      clearInterval(timer);
    },
  });
  return new Response(stream, { headers: { "Content-Type": "text/event-stream", "Cache-Control": "no-cache, no-transform", Connection: "keep-alive" } });
}

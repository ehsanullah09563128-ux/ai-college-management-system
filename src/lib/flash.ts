import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";

/** Redirect back to a page with a flash message (works with progressive-enhancement forms). */
export function flash(path: string, kind: "ok" | "error", message: string): never {
  const sep = path.includes("?") ? "&" : "?";
  revalidatePath(path.split("?")[0]);
  redirect(`${path}${sep}${kind}=${encodeURIComponent(message)}`);
}

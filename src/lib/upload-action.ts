import { flash } from "./flash";
import { saveUpload, UploadError, DOC_TYPES } from "./files";

/** Upload helper for server actions: converts validation failures into flash errors. */
export async function uploadOrFlash(path: string, file: File, ownerId: number, kind: string, allowed: string[] = DOC_TYPES) {
  try {
    return await saveUpload(file, ownerId, kind, allowed);
  } catch (e) {
    if (e instanceof UploadError) flash(path, "error", e.message);
    throw e;
  }
}

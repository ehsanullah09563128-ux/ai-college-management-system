/**
 * Secure upload handling: extension allow-list, size limit, magic-byte check and
 * a pluggable virus-scan hook. Files live in UPLOAD_DIR (local in development;
 * swap `writeBlob` for S3 / R2 / Vercel Blob in the cloud).
 */
import { mkdir, writeFile } from "fs/promises";
import path from "path";
import { randomBytes } from "crypto";
import { db } from "@/db";
import { documents } from "@/db/schema";

export const UPLOAD_DIR = process.env.UPLOAD_DIR ?? path.join(/*turbopackIgnore: true*/ process.cwd(), "uploads");
export const MAX_UPLOAD = 15 * 1024 * 1024;

export class UploadError extends Error {}

export const DOC_TYPES = ["pdf", "doc", "docx", "txt", "md", "odt", "png", "jpg", "jpeg", "pptx", "xlsx"];

const MIME: Record<string, string> = {
  pdf: "application/pdf",
  doc: "application/msword",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  txt: "text/plain",
  md: "text/markdown",
  odt: "application/vnd.oasis.opendocument.text",
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
};

function magicOk(ext: string, b: Buffer) {
  const hex = b.subarray(0, 4).toString("hex");
  switch (ext) {
    case "pdf": return b.subarray(0, 4).toString() === "%PDF";
    case "docx": case "pptx": case "xlsx": case "odt": return hex === "504b0304";
    case "doc": return hex === "d0cf11e0";
    case "png": return hex === "89504e47";
    case "jpg": case "jpeg": return hex.startsWith("ffd8ff");
    default: return !b.subarray(0, 512).includes(0); // text files must not contain NUL bytes
  }
}

/** Virus-scan hook. Replace with ClamAV / cloud AV; EICAR test signature is rejected. */
export async function scanBuffer(b: Buffer): Promise<boolean> {
  return !b.toString("latin1").includes("EICAR-STANDARD-ANTIVIRUS-TEST-FILE");
}

export async function readUpload(file: File, allowed: string[] = DOC_TYPES) {
  if (!file || file.size === 0) throw new UploadError("Please choose a file to upload.");
  if (file.size > MAX_UPLOAD) throw new UploadError("File is larger than the 15MB limit.");
  const ext = (file.name.split(".").pop() ?? "").toLowerCase();
  if (!allowed.includes(ext)) throw new UploadError(`Unsupported file type .${ext}. Allowed: ${allowed.join(", ")}`);
  const buf = Buffer.from(await file.arrayBuffer());
  if (!magicOk(ext, buf)) throw new UploadError("File content does not match its extension.");
  if (!(await scanBuffer(buf))) throw new UploadError("File failed the security scan.");
  return { buf, ext };
}

export async function saveUpload(file: File, ownerId: number | null, kind: string, allowed: string[] = DOC_TYPES) {
  const { buf, ext } = await readUpload(file, allowed);
  await mkdir(UPLOAD_DIR, { recursive: true });
  const stored = `${randomBytes(16).toString("hex")}.${ext}`;
  await writeFile(path.join(/*turbopackIgnore: true*/ UPLOAD_DIR, stored), buf);
  const safeName = file.name.replace(/[^\w.\- ]+/g, "_").slice(0, 120);
  const [doc] = await db
    .insert(documents)
    .values({ ownerId, filename: safeName, mime: MIME[ext] ?? "application/octet-stream", size: buf.length, path: stored, kind })
    .returning();
  return doc;
}

export const isFile = (v: FormDataEntryValue | null): v is File => typeof v === "object" && v !== null && "size" in v && v.size > 0;

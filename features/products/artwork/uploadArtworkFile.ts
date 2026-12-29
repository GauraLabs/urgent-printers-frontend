import { ErrorCode, type FileRejection } from "react-dropzone";
import { presignArtwork } from "@/lib/api/artwork";
import { ApiError, NetworkError } from "@/lib/api/client";

const ACCEPTED_MIMES = new Set([
  "application/pdf",
  "application/postscript",
  "image/vnd.adobe.photoshop",
  "image/png",
  "image/jpeg",
]);

const MIME_BY_EXTENSION: Record<string, string> = {
  pdf: "application/pdf",
  ai: "application/postscript",
  psd: "image/vnd.adobe.photoshop",
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
};

// Browsers report an empty or vendor-specific type for .ai and .psd, which the server rejects.
export function artworkMimeType(file: File): string {
  if (ACCEPTED_MIMES.has(file.type)) return file.type;
  const extension = file.name.slice(file.name.lastIndexOf(".") + 1).toLowerCase();
  return MIME_BY_EXTENSION[extension] ?? file.type;
}

/** Presigns and uploads one file, returning its storage key. */
export async function uploadArtworkFile(file: File, token: string): Promise<string> {
  const mimeType = artworkMimeType(file);
  const { upload_url, file_key } = await presignArtwork(
    { filename: file.name, mime_type: mimeType, file_size: file.size },
    token
  );

  let response: Response;
  try {
    response = await fetch(upload_url, { method: "PUT", body: file, headers: { "Content-Type": mimeType } });
  } catch (err) {
    throw new NetworkError("Upload to storage failed", err);
  }
  if (!response.ok) throw new Error("Upload to storage failed");
  return file_key;
}

export const UPLOAD_MESSAGES = {
  network: "We couldn't reach the server. Check your connection and try again.",
  rateLimited: "Too many uploads just now. Please wait a minute and try again.",
  rejected: "We couldn't accept this file. Use a PDF, AI, PSD, PNG or JPG up to 100 MB.",
  generic: "We couldn't upload your file. Please try again.",
} as const;

export function uploadErrorMessage(err: unknown): string {
  if (err instanceof NetworkError) return UPLOAD_MESSAGES.network;
  if (err instanceof ApiError) {
    // The daily limit's own message says when to come back.
    if (err.status === 429) return err.code === "upload_limit_reached" ? err.message : UPLOAD_MESSAGES.rateLimited;
    if (err.status === 422) return UPLOAD_MESSAGES.rejected;
  }
  return UPLOAD_MESSAGES.generic;
}

export function rejectionMessage(rejection: FileRejection): string {
  const code = rejection.errors[0]?.code;
  if (code === ErrorCode.FileTooLarge) return "This file is over 100 MB. Please choose a smaller one.";
  if (code === ErrorCode.TooManyFiles) return "Please add one file at a time.";
  return "Please choose a PDF, AI, PSD, PNG or JPG file.";
}

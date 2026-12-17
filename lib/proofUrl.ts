export function buildProofUrl(
  fileKey: string,
  baseUrl: string | undefined = process.env.NEXT_PUBLIC_CDN_URL,
): string {
  if (/^https?:\/\//i.test(fileKey)) return fileKey;
  const base = (baseUrl ?? "").replace(/\/+$/, "");
  return `${base}/${fileKey.replace(/^\/+/, "")}`;
}

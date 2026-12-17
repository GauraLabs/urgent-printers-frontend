import { describe, expect, it } from "vitest";
import { buildProofUrl } from "@/lib/proofUrl";

const CDN = "https://cdn.urgentprinters.com";

describe("buildProofUrl", () => {
  it("joins the CDN base and file key", () => {
    expect(buildProofUrl("proofs/22/a/Env.jpg", CDN)).toBe(`${CDN}/proofs/22/a/Env.jpg`);
  });
  it("tolerates a trailing slash on the base", () => {
    expect(buildProofUrl("proofs/a.jpg", `${CDN}/`)).toBe(`${CDN}/proofs/a.jpg`);
    expect(buildProofUrl("proofs/a.jpg", `${CDN}//`)).toBe(`${CDN}/proofs/a.jpg`);
  });
  it("tolerates a leading slash on the key", () => {
    expect(buildProofUrl("/proofs/a.jpg", CDN)).toBe(`${CDN}/proofs/a.jpg`);
  });
  it("returns absolute URLs unchanged", () => {
    expect(buildProofUrl("https://x.example/p.jpg", CDN)).toBe("https://x.example/p.jpg");
    expect(buildProofUrl("http://x.example/p.jpg", CDN)).toBe("http://x.example/p.jpg");
  });
  it("falls back to a root-relative path when no base is configured", () => {
    expect(buildProofUrl("proofs/a.jpg", undefined)).toBe("/proofs/a.jpg");
  });
  it("reads NEXT_PUBLIC_CDN_URL by default", () => {
    process.env.NEXT_PUBLIC_CDN_URL = CDN;
    expect(buildProofUrl("proofs/a.jpg")).toBe(`${CDN}/proofs/a.jpg`);
  });
});

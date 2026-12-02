import { strictEqual } from "node:assert";
import { detectReceiptMime } from "./image-signature.ts";

Deno.test("recognizes JPEG and PNG signatures with matching or generic metadata", () => {
  const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0]);
  const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  strictEqual(detectReceiptMime(jpeg, "image/jpeg"), "image/jpeg");
  strictEqual(detectReceiptMime(png, "application/octet-stream"), "image/png");
  strictEqual(detectReceiptMime(png, ""), "image/png");
  strictEqual(detectReceiptMime(png, "image/jpeg"), null);
});

Deno.test("rejects mislabeled input and truncated signatures", () => {
  strictEqual(detectReceiptMime(new TextEncoder().encode("text"), "image/jpeg"), null);
  strictEqual(detectReceiptMime(new Uint8Array([0xff, 0xd8]), "image/jpeg"), null);
});

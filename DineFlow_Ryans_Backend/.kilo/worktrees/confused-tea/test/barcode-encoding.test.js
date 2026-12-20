import test from "node:test";
import assert from "node:assert/strict";
import { code128Bars, qrCodeMatrix } from "../fontend/vite/src/utils/barcodeEncoding.js";

test("Code 128 encodes printable ASCII and rejects unsupported characters", () => {
  const encoded = code128Bars("A");
  assert.equal(encoded.width, 46);
  assert.ok(encoded.bars.length > 0);
  assert.throws(() => code128Bars("é"), /printable ASCII/);
});

test("QR encoding returns a deterministic 25-module matrix for supported payloads", () => {
  const first = qrCodeMatrix("P0123456789ABCDEF");
  const second = qrCodeMatrix("P0123456789ABCDEF");
  assert.equal(first.length, 25);
  assert.ok(first.every((row) => row.length === 25 && row.every((cell) => typeof cell === "boolean")));
  assert.deepEqual(first, second);
  assert.throws(() => qrCodeMatrix("X".repeat(33)), /up to 32 UTF-8 bytes/);
});

import { describe, expect, it } from "vitest";
import { QR_STEP_SECONDS, currentStep, parseQr, qrToken } from "./qr";

const SECRET = new Uint8Array(new ArrayBuffer(32)).fill(7);
const OTHER = new Uint8Array(new ArrayBuffer(32)).fill(8);
const DEVICE = "0b3f0a8e-6a3c-4f55-9a63-3a7d9a9a0c11";

describe("QR dinamis", () => {
  it("token bisa dibaca ulang oleh parseQr", async () => {
    const { payload } = await qrToken(SECRET, DEVICE, 1000);
    expect(parseQr(payload)).toMatchObject({ deviceId: DEVICE, step: 1000 });
  });
  it("deterministik untuk secret + langkah yang sama", async () => {
    expect(await qrToken(SECRET, DEVICE, 1000)).toEqual(await qrToken(SECRET, DEVICE, 1000));
  });
  it("berganti tiap langkah (QR lama tidak bisa dipakai ulang)", async () => {
    expect((await qrToken(SECRET, DEVICE, 1000)).payload).not.toBe((await qrToken(SECRET, DEVICE, 1001)).payload);
  });
  it("secret lain menghasilkan tanda tangan lain", async () => {
    expect((await qrToken(SECRET, DEVICE, 1000)).payload).not.toBe((await qrToken(OTHER, DEVICE, 1000)).payload);
  });
  it("kode cadangan selalu 6 angka", async () => {
    for (let s = 0; s < 50; s++) expect((await qrToken(SECRET, DEVICE, s)).code).toMatch(/^\d{6}$/);
  });
  it("menolak isi QR asing", () => {
    expect(parseQr("https://contoh.com")).toBeNull();
    expect(parseQr(`SMS1.${DEVICE}.12.pendek`)).toBeNull();
  });
  it("langkah waktu 30 detik", () => {
    expect(QR_STEP_SECONDS).toBe(30);
    expect(currentStep(60_000)).toBe(2);
  });
});

import { describe, expect, it } from "vitest";
import { invitePathFromScan } from "./invite-link";

const TOKEN = "NgBgPS9aj9v2j4tJCxuCLAxqrfiKkcCfdzo2feD7dWk";
const PATH = `/u/${TOKEN}`;

describe("link undangan dari scan", () => {
  it("membaca QR berisi URL production", () => {
    expect(invitePathFromScan(`https://samsara-member-website.vercel.app${PATH}`)).toBe(PATH);
  });
  it("menerima garis miring di akhir", () => {
    expect(invitePathFromScan(`${PATH}/`)).toBe(PATH);
    expect(invitePathFromScan(`https://contoh.id${PATH}/`)).toBe(PATH);
  });
  it("mengabaikan query dan hash", () => {
    expect(invitePathFromScan(`https://contoh.id${PATH}?utm=qr#atas`)).toBe(PATH);
  });
  it("membuka lewat situs ini meski QR berisi domain lain", () => {
    expect(invitePathFromScan(`http://localhost:3000${PATH}`)).toBe(PATH);
  });
  it("membaca link yang tertanam di pesan WhatsApp", () => {
    expect(invitePathFromScan(`Halo Tes, ini undangan Samsara Group: https://contoh.id${PATH} ya`)).toBe(PATH);
  });
  it("menolak QR dan link yang bukan undangan", () => {
    expect(invitePathFromScan("https://contoh.id/promo")).toBeNull();
    expect(invitePathFromScan("https://contoh.id/u/pendek")).toBeNull();
    expect(invitePathFromScan(`${PATH}/extra`)).toBeNull();
    expect(invitePathFromScan(`/u/${"a".repeat(65)}`)).toBeNull();
    expect(invitePathFromScan("SMS1.0b3f0a8e-6a3c-4f55-9a63-3a7d9a9a0c11.12.tanda-tangan-qr")).toBeNull();
    expect(invitePathFromScan("  ")).toBeNull();
  });
});

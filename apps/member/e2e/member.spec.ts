import { expect, test } from "@playwright/test";

// Alur member dengan akun uji dev (DEV_MEMBER_PHONE / DEV_MEMBER_PIN dari .env.local).
const phone = process.env.DEV_MEMBER_PHONE;
const pin = process.env.DEV_MEMBER_PIN;
test.skip(!phone || !pin, "Isi DEV_MEMBER_PHONE dan DEV_MEMBER_PIN untuk tes alur member.");

test.beforeEach(async ({ page }) => {
  await page.goto("/masuk");
  await page.getByLabel(/nomor hp/i).fill(phone!);
  await page.getByLabel(/pin/i).fill(pin!);
  await page.getByRole("button", { name: /masuk/i }).click();
  await expect(page).toHaveURL(/\/beranda/);
});

test("beranda menampilkan kartu QR dan menu bawah", async ({ page }) => {
  await expect(page.locator("#kartu")).toBeVisible();
  for (const name of ["Beranda", "Undangan", "Inbox", "Profil"]) {
    await expect(page.getByRole("navigation", { name: "Menu member" }).getByRole("link", { name })).toBeVisible();
  }
});

test("riwayat, inbox, undangan, profil bisa dibuka", async ({ page }) => {
  for (const [path, heading] of [["/riwayat", /riwayat/i], ["/notifikasi", "Inbox"], ["/undangan", "Undangan"], ["/profil", /.+/]] as const) {
    await page.goto(path);
    await expect(page.getByRole("heading", { level: 1, name: heading })).toBeVisible();
  }
});

test("ganti PIN dengan PIN lama salah ditolak", async ({ page }) => {
  await page.goto("/profil");
  await page.getByLabel("PIN lama").fill("000001");
  await page.getByLabel("PIN baru", { exact: true }).fill("482915");
  await page.getByLabel("Ulangi PIN baru").fill("482915");
  await page.getByRole("button", { name: "Ganti PIN" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "PIN" })).toContainText("PIN lama salah");
});

test("tidak ada scroll horizontal di HP", async ({ page }) => {
  for (const path of ["/beranda", "/undangan", "/notifikasi", "/profil", "/masukan"]) {
    await page.goto(path);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow, path).toBeLessThanOrEqual(0);
  }
});

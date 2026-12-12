import { expect, test } from "@playwright/test";

// Halaman tanpa login.
test("halaman masuk member", async ({ page }) => {
  await page.goto("/masuk");
  await expect(page.getByRole("heading", { name: "Masuk member" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Kebijakan privasi" })).toBeVisible();
});

test("kebijakan privasi publik", async ({ page }) => {
  await page.goto("/privasi");
  await expect(page.getByRole("heading", { name: "Kebijakan privasi" })).toBeVisible();
});

test("link undangan palsu ditolak", async ({ page }) => {
  await page.goto("/u/token-uji-tidak-ada");
  await expect(page.getByRole("heading", { name: /tidak berlaku/i })).toBeVisible();
});

test("kasir di browser yang belum terdaftar", async ({ page }) => {
  await page.goto("/kasir");
  await expect(page.getByRole("heading", { name: "Perangkat belum terdaftar" })).toBeVisible();
});

test("halaman member tanpa login diarahkan ke /masuk", async ({ page }) => {
  for (const path of ["/beranda", "/undangan", "/notifikasi", "/profil"]) {
    await page.goto(path);
    await expect(page).toHaveURL(/\/masuk/);
  }
});

test("admin tanpa login diarahkan ke /admin/masuk", async ({ page }) => {
  await page.goto("/admin/tim");
  await expect(page).toHaveURL(/\/admin\/masuk/);
});

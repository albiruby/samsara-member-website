import { defineConfig, devices } from "@playwright/test";

// Tes end-to-end. Jalankan terhadap server lokal (bawaan) atau E2E_BASE_URL (mis. preview staging).
// Akun uji dibaca dari environment (.env.local), tidak pernah ditulis di file tes.
export default defineConfig({
  testDir: "./e2e",
  timeout: 30_000,
  fullyParallel: false,
  retries: 0,
  use: { baseURL: process.env.E2E_BASE_URL ?? "http://localhost:3000", trace: "retain-on-failure", locale: "id-ID", timezoneId: "Asia/Jakarta" },
  projects: [
    { name: "hp", use: { ...devices["Pixel 7"] } },
    { name: "desktop", use: { ...devices["Desktop Chrome"] } },
  ],
  webServer: process.env.E2E_BASE_URL ? undefined : { command: "pnpm dev", url: "http://localhost:3000/masuk", reuseExistingServer: true, timeout: 120_000 },
});

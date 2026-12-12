import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

// Tes unit untuk aturan bisnis (kuota, PIN, QR, CSV, ...). Tidak menyentuh database.
export default defineConfig({
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
      "server-only": fileURLToPath(new URL("./test/server-only.ts", import.meta.url)),
    },
  },
  test: { environment: "node", include: ["src/**/*.test.ts"] },
});

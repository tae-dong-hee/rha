import { defineConfig } from "@playwright/test";
import base from "./playwright.config";

export default defineConfig({
  ...base,
  testDir: "./lifecycle",
  projects: [
    {
      name: "reservation-review",
      use: { viewport: { width: 1366, height: 768 } },
    },
  ],
  timeout: 60000,
});

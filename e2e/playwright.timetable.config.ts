import { defineConfig, devices } from "@playwright/test";
import base from "./playwright.config";

const models = [
  "iPhone 15",
  "iPad Mini",
  "iPad Pro 11",
  "Galaxy S24",
  "Galaxy Tab S9",
  "Galaxy Z Flip 7",
  "Galaxy Z Flip 7 Cover",
  "Galaxy Z Fold 7",
  "Galaxy Z Fold 7 Cover",
];

export default defineConfig({
  ...base,
  testDir: "./responsive",
  use: {
    ...base.use,
    locale: "ko-KR",
    timezoneId: "Asia/Seoul",
    serviceWorkers: "block",
  },
  projects: models
    .flatMap((model) => [model, model + " landscape"])
    .map((name) => ({ name, use: devices[name] })),
});

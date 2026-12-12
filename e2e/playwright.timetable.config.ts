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
  projects: [
    ...models
      .flatMap((model) => [model, model + " landscape"])
      .map((name) => ({ name, use: devices[name] })),
    ...[
      [320, 568],
      [767, 800],
      [768, 800],
      [1000, 666],
      [1024, 768],
      [1100, 701],
      [1366, 768],
      [1920, 1080],
      [3440, 1440],
      [3840, 2160],
    ].map(([width, height]) => ({
      name: `width-${width}`,
      use: { ...devices["Desktop Chrome"], viewport: { width, height } },
    })),
  ],
});

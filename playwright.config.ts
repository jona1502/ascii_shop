import { defineConfig, devices } from "@playwright/test";
import { baseURL, controlURL } from "./e2e/env.ts";

export default defineConfig({
  testDir: "e2e/tests",
  // The shop settings (maintenance mode) are global state of the one server.
  workers: 1,
  // A flaky test has to show, not to be repeated until it passes.
  retries: 0,
  forbidOnly: Boolean(process.env.CI),
  reporter: process.env.CI ? [["list"], ["github"]] : "list",
  globalTeardown: "./e2e/support/teardown.ts",
  use: {
    ...devices["Desktop Chrome"],
    // CI uses the Chrome of the runner instead of downloading a browser.
    channel: process.env.E2E_CHANNEL,
    baseURL,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  // Started in this order: the server may call the stand-ins while it starts.
  webServer: [
    {
      command: "node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON e2e/stand-ins/server.mjs",
      url: controlURL,
      reuseExistingServer: false,
    },
    {
      command: "node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON e2e/serve.mjs",
      url: `${baseURL}/cart`,
      reuseExistingServer: false,
      stdout: "pipe",
    },
  ],
});

import { defineConfig } from "@playwright/test";

const PORT = Number(process.env.E2E_PORT ?? 8799);
// Edge comes with Windows, so nothing is downloaded. E2E_BROWSER=webkit (Safari's engine) or firefox needs
// `npx playwright install webkit firefox` first. Firefox can't imitate a phone: use --project=desktop.
const browser = process.env.E2E_BROWSER ? { browserName: process.env.E2E_BROWSER } : { channel: "msedge" };
export default defineConfig({
  testDir: "e2e",
  fullyParallel: true,
  forbidOnly: true,
  timeout: 20_000,
  reporter: "list",
  use: { baseURL: `http://localhost:${PORT}/demos/onboard/`, ...browser },
  projects: [
    { name: "desktop", use: { viewport: { width: 1280, height: 800 } } },
    { name: "phone", use: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 } },
  ],
  webServer: { command: "node serve.mjs", env: { PORT: String(PORT) }, url: `http://localhost:${PORT}/demos/onboard/` },
});

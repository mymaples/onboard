import { defineConfig } from "@playwright/test";

const PORT = Number(process.env.E2E_PORT ?? 8799);
export default defineConfig({
  testDir: "e2e",
  fullyParallel: true,
  forbidOnly: true,
  timeout: 20_000,
  reporter: "list",
  use: { baseURL: `http://localhost:${PORT}/demos/onboard/`, channel: "msedge" }, // Windows' own browser: nothing to download
  projects: [
    { name: "desktop", use: { viewport: { width: 1280, height: 800 } } },
    { name: "phone", use: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 } },
  ],
  webServer: { command: "node serve.mjs", env: { PORT: String(PORT) }, url: `http://localhost:${PORT}/demos/onboard/` },
});

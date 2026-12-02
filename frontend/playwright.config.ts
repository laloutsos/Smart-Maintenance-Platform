import { defineConfig } from "@playwright/test";

const frontendUrl = "http://127.0.0.1:4173";
const apiUrl = "http://127.0.0.1:8010";
const python = process.platform === "win32" ? "../.venv/Scripts/python.exe" : "../.venv/bin/python";

export default defineConfig({
  testDir: "./tests",
  // The isolated API resets its database before each test.
  workers: 1,
  use: {
    baseURL: frontendUrl,
    channel: process.env.SMARTMAINTAIN_BROWSER_CHANNEL,
    locale: "en-US",
    timezoneId: "UTC",
    trace: "retain-on-failure",
  },
  webServer: [
    {
      command: `"${python}" -X utf8 -m uvicorn tests.browser_app:browser_app --host 127.0.0.1 --port 8010`,
      cwd: "../backend",
      url: `${apiUrl}/health`,
    },
    {
      command: "npm run dev -- --host 127.0.0.1 --port 4173 --strictPort --bypass-lock",
      env: { VITE_API_URL: apiUrl },
      url: frontendUrl,
    },
  ],
});

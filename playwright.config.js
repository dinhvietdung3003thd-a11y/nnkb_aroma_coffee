import { defineConfig } from "@playwright/test";
export default defineConfig({
  testDir: "./e2e",
  testMatch: "**/*.pw.js",
  use: { baseURL: "http://127.0.0.1:8080", channel: process.env.PW_CHANNEL },
  projects: [360, 768, 1280].map((width) => ({
    name: String(width),
    use: { viewport: { width, height: 800 } },
  })),
});

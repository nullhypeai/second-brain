import { loadEnvFile } from "node:process";
import { defineConfig } from "drizzle-kit";

// Next.js loads .env.local for the app; drizzle-kit runs outside Next, so load it here.
try {
  loadEnvFile(".env.local");
} catch {
  // fall through to .env / shell environment
}

export default defineConfig({
  schema: "./lib/db/schema.ts",
  out: "./drizzle",
  dialect: "postgresql",
  dbCredentials: {
    url: process.env.DATABASE_URL!,
  },
});

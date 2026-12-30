// Copies the app's rules into the weekly email, which runs on Supabase (Deno) and can't import from src.
// Run `npm run sync:email` after changing any of these; a test fails if a copy is out of date.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";

export const SHARED = ["rules", "dates", "trend", "on-track-weight", "on-track", "score", "plate"];
export const TO = "supabase/functions/weekly-summary/shared";
export const copyOf = (name) =>
  `// COPY of src/lib/${name}.ts, made by npm run sync:email. Don't edit it here.\n` +
  readFileSync(`src/lib/${name}.ts`, "utf8").replace(/from "\.\/([\w-]+)"/g, 'from "./$1.ts"');

if (process.argv[1]?.endsWith("sync-email.mjs")) {
  mkdirSync(TO, { recursive: true });
  for (const n of SHARED) writeFileSync(`${TO}/${n}.ts`, copyOf(n));
  console.log(`Copied ${SHARED.length} files to ${TO}`);
}

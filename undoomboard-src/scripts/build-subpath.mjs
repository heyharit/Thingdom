import fs from "node:fs";
import path from "node:path";
import { execSync } from "node:child_process";

const baseArg = process.argv[2] || "/undoomboard/";
const normalizedBase = baseArg.endsWith("/") ? baseArg : `${baseArg}/`;

console.log(`[UnDoomBoard] Building bundle for base path: ${normalizedBase}`);

execSync("npx vite build", {
  stdio: "inherit",
  env: {
    ...process.env,
    VITE_BASE_PATH: normalizedBase,
  },
});

const thgdDir = path.resolve(process.cwd(), "..", "thgd");
if (normalizedBase === "/undoomboard/" && fs.existsSync(thgdDir)) {
  const destDir = path.join(thgdDir, "undoomboard");
  fs.rmSync(destDir, { recursive: true, force: true });
  fs.cpSync(path.resolve(process.cwd(), "dist"), destDir, { recursive: true });
  console.log(`[UnDoomBoard] Synced build output -> ${destDir}`);
}

// Starts the production build the way the Docker image does: migrations, then
// the standalone server. Run "npm run build" first.
import { spawn, spawnSync } from "node:child_process";
import { cpSync, existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { appEnv } from "./env.ts";

const root = fileURLToPath(new URL("..", import.meta.url));
const env = { ...process.env, ...appEnv };

const manifest = join(root, ".next/required-server-files.json");
if (!existsSync(manifest)) {
  console.error('No production build. Run "npm run build" first.');
  process.exit(1);
}
// The app folder inside "standalone" depends on where Next sees the workspace root.
const { relativeAppDir = "" } = JSON.parse(readFileSync(manifest, "utf8"));
const app = join(root, ".next/standalone", relativeAppDir);

const migrated = spawnSync("npx", ["prisma", "migrate", "deploy"], {
  cwd: root,
  env,
  stdio: "inherit",
});
if (migrated.status !== 0) process.exit(1);

cpSync(join(root, ".next/static"), join(app, ".next/static"), {
  recursive: true,
});
cpSync(join(root, "public"), join(app, "public"), { recursive: true });

const redirect = new URL("./stand-ins/redirect.mjs", import.meta.url).href;
const server = spawn(
  process.execPath,
  ["--disable-warning=MODULE_TYPELESS_PACKAGE_JSON", "--import", redirect, "server.js"],
  { cwd: app, env, stdio: "inherit" },
);
for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"])
  process.on(signal, () => server.kill(signal));
server.on("exit", (code) => process.exit(code ?? 0));

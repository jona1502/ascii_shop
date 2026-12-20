// One command for local development: db -> migrations -> next dev.
import { spawn, spawnSync } from "node:child_process";
import nextEnv from "@next/env";

nextEnv.loadEnvConfig(process.cwd());

const fail = (msg) => {
  console.error(`\n[dev] ${msg}`);
  process.exit(1);
};
const run = (cmd, args, opts = {}) =>
  spawnSync(cmd, args, { stdio: "inherit", env: process.env, ...opts });

// 1. Database
console.log("[dev] starting db (docker compose up -d db) ...");
const probe = spawnSync("docker", ["compose", "version"], { stdio: "ignore" });
if (probe.error || probe.status !== 0) {
  fail("Docker (docker compose) not found or not running. Install/start Docker, then retry.");
}
if (run("docker", ["compose", "up", "-d", "--wait", "db"]).status !== 0) {
  fail("`docker compose up -d --wait db` failed (is the Docker daemon running? Does the db become healthy?).");
}

// 2. Migrations
console.log("[dev] applying migrations ...");
if (run("npx", ["prisma", "migrate", "deploy"]).status !== 0) {
  fail("`prisma migrate deploy` failed. Check DATABASE_URL in .env.local.");
}

// 3. Next dev (own process group not needed: child shares ours; forward signals)
const port = process.env.PORT || "3000";
console.log(`[dev] starting next dev on port ${port} ...`);
const child = spawn("npx", ["next", "dev", "--port", port], {
  stdio: "inherit",
  env: process.env,
});
for (const sig of ["SIGINT", "SIGTERM", "SIGHUP"]) {
  process.on(sig, () => child.kill(sig));
}
child.on("exit", (code, signal) => process.exit(code ?? (signal ? 0 : 1)));

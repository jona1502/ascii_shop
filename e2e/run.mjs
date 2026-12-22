// Local run of the browser tests: throwaway Postgres, production build, tests.
//   npm run e2e                    build and test
//   npm run e2e -- --no-build      test the existing build
//   npm run e2e -- <args>          passed on to "playwright test"
import { spawnSync } from "node:child_process";
import { ports } from "./env.ts";

const container = "e2e-db-tmp";
const args = process.argv.slice(2);
const build = !args.includes("--no-build");
const rest = args.filter((arg) => arg !== "--no-build");

const run = (command, params) =>
  spawnSync(command, params, { stdio: "inherit" }).status ?? 1;

let started = false;
function stop() {
  if (started) spawnSync("docker", ["rm", "-f", "-v", container]);
  started = false;
}

function main() {
  if (build && run("npm", ["run", "build"]) !== 0) return 1;
  if (!process.env.E2E_DATABASE_URL) {
    // Fails if the name is taken: another run owns that container.
    const code = run("docker", [
      "run", "-d", "--name", container,
      "-e", "POSTGRES_USER=shop",
      "-e", "POSTGRES_PASSWORD=shop",
      "-e", "POSTGRES_DB=shop",
      "-p", `127.0.0.1:${ports.database}:5432`,
      "postgres:17-alpine",
    ]);
    if (code !== 0) return code;
    started = true;
    let ready = false;
    for (let attempt = 0; attempt < 100 && !ready; attempt++) {
      // Over TCP: the server of the initialisation phase listens on a socket only.
      ready =
        spawnSync("docker", [
          "exec", container, "pg_isready", "-h", "127.0.0.1", "-U", "shop",
        ]).status === 0;
      if (!ready) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 300);
    }
    if (!ready) return 1;
  }
  return run("npx", ["playwright", "test", ...rest]);
}

for (const signal of ["SIGINT", "SIGTERM"])
  process.on(signal, () => {
    stop();
    process.exit(1);
  });

let code = 1;
try {
  code = main();
} finally {
  stop();
}
process.exit(code);

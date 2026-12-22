import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

// Change detection of the pull request checks: a wrong "false" ships something unchecked.
const script = fileURLToPath(new URL("../.github/scripts/changes.sh", import.meta.url));

// Ignore the developer's git config (signing, hooks, rename detection), and drop
// GIT_DIR and the like: Git sets them in hooks and in "git rebase -x", and the
// commits below would land in the real repository.
const env = {
  ...Object.fromEntries(
    Object.entries(process.env).filter(([name]) => !name.startsWith("GIT_")),
  ),
  GIT_CONFIG_GLOBAL: "/dev/null",
  GIT_CONFIG_NOSYSTEM: "1",
  GIT_AUTHOR_NAME: "test",
  GIT_AUTHOR_EMAIL: "test@example.invalid",
  GIT_COMMITTER_NAME: "test",
  GIT_COMMITTER_EMAIL: "test@example.invalid",
};

/** A repository whose HEAD merges a branch with `change` into main, like a pull request checkout. */
function detect(change, args = []) {
  const repo = mkdtempSync(join(tmpdir(), "ci-changes-"));
  const git = (...rest) => execFileSync("git", rest, { cwd: repo, env, stdio: "pipe" });
  const write = (path, text) => {
    mkdirSync(dirname(join(repo, path)), { recursive: true });
    writeFileSync(join(repo, path), text);
  };
  const commit = () => {
    git("add", "-A");
    git("commit", "-qm", "c", "--allow-empty");
  };
  try {
    git("init", "-q", "-b", "main");
    write("scripts/tool", "tool\n");
    commit();
    git("switch", "-qc", "branch");
    change({ write, git });
    commit();
    git("switch", "-q", "main");
    git("merge", "-q", "--no-ff", "-m", "merge", "branch");
    const out = execFileSync("bash", [script, ...args], { cwd: repo, env, encoding: "utf8", stdio: "pipe" });
    return out.trim().replaceAll("\n", " ");
  } finally {
    rmSync(repo, { recursive: true, force: true });
  }
}

const files = (...paths) => ({ write }) => paths.forEach((path) => write(path, "x\n"));

const nothing = "code=false image=false";
const codeOnly = "code=true image=false";
const both = "code=true image=true";

test("documentation needs neither a build nor an image", () => {
  assert.equal(detect(files("README.md", "docs/decisions/a.md", "docs/plans/b.png")), nothing);
});

test("application code needs a build but no image", () => {
  assert.equal(detect(files("app/page.tsx", "deploy/docker-compose.yml")), codeOnly);
  assert.equal(detect(files("content/products/about.md")), codeOnly);
});

test("documentation mixed with code counts as code", () => {
  assert.equal(detect(files("README.md", "lib/seo.ts")), codeOnly);
});

test("files that shape the image need the image", () => {
  for (const path of [
    "Dockerfile",
    ".dockerignore",
    "package.json",
    "package-lock.json",
    "next.config.ts",
    "prisma.config.ts",
    "prisma/schema.prisma",
    "scripts/tool",
    "lib/backup-rules.ts",
    ".github/workflows/ci.yml",
  ]) {
    assert.equal(detect(files("README.md", path)), both, path);
  }
});

test("moving a file out of the image needs the image", () => {
  assert.equal(detect(({ git }) => git("mv", "scripts/tool", "tool")), both);
});

test("an unknown base or an empty diff builds everything", () => {
  assert.equal(detect(files("README.md"), ["0".repeat(40)]), both);
  assert.equal(detect(files("app/page.tsx"), ["HEAD", "HEAD"]), both);
});

test("every script or library file the Dockerfile copies counts for the image", () => {
  const dockerfile = readFileSync(new URL("../Dockerfile", import.meta.url), "utf8");
  const copied = [...dockerfile.matchAll(/\/app\/((?:scripts|lib|deploy)\/\S+)/g)].map((m) => m[1]);
  for (const path of copied) assert.equal(detect(files(path)), both, path);
});

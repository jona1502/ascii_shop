import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const path = (relative) => fileURLToPath(new URL(relative, import.meta.url));
const scene = JSON.parse(readFileSync(path("../content/products/aurora.json"), "utf8"));
const keys = scene.packages[0].files.map((file) => `aurora/${file}`);
const complete = Object.fromEntries(keys.map((key) => [key, 3]));

function check(objects, ...args) {
  return spawnSync(
    process.execPath,
    ["--import", new URL("./helpers/fake-bucket.mjs", import.meta.url).href, path("../scripts/sync-assets"), "--check", "--from-json", ...args],
    {
      encoding: "utf8",
      env: {
        PATH: process.env.PATH,
        FAKE_BUCKET: JSON.stringify(objects),
        R2_ACCOUNT_ID: "test-account",
        R2_ACCESS_KEY_ID: "test-key",
        R2_SECRET_ACCESS_KEY: "test-secret",
        R2_BUCKET_PRIVATE: "test-private",
      },
    },
  );
}

/** A source directory with renders of three bytes each. */
function renders(t) {
  const directory = mkdtempSync(join(tmpdir(), "asset-check-"));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  for (const file of scene.packages[0].files) writeFileSync(join(directory, file), "abc");
  return directory;
}

test("check: passes when every expected file is stored", (t) => {
  const run = check(complete, renders(t), "aurora");
  assert.equal(run.status, 0, run.stderr);
  assert.match(run.stdout, /aurora: 10 of 10 ok/);
  assert.match(run.stdout, /Problems: 0/);
});

test("check: reports every expected file that the private bucket lacks", (t) => {
  const objects = { ...complete };
  delete objects["aurora/aurora-3440x1440.mp4"];
  const run = check(objects, renders(t), "aurora");
  assert.equal(run.status, 1);
  assert.match(run.stdout, /MISSING {2}aurora\/aurora-3440x1440\.mp4/);
  assert.match(run.stdout, /aurora: 9 of 10 ok/);
});

test("check: reports a stored file whose size differs from the local render", (t) => {
  const run = check({ ...complete, "aurora/aurora-art.png": 4 }, renders(t), "aurora");
  assert.equal(run.status, 1);
  assert.match(run.stdout, /SIZE {5}aurora\/aurora-art\.png \(stored 4, local 3\)/);
});

test("check: only sends HeadObject and needs no public bucket", (t) => {
  const run = check(complete, renders(t), "aurora");
  const calls = run.stderr.split("\n").filter((line) => line.startsWith("call "));
  assert.equal(calls.length, keys.length);
  for (const call of calls) assert.match(call, /^call HeadObjectCommand test-private aurora\//);
});

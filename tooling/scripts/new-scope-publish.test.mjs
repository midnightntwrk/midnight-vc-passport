import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const script = fileURLToPath(new URL("./publish-midnightntwrk-scope.sh", import.meta.url));

function runPublisher(mode) {
  const root = mkdtempSync(path.join(os.tmpdir(), "passport-scope-test-"));
  try {
    const bin = path.join(root, "bin");
    const packages = path.join(root, "tarballs");
    const stage = path.join(root, "stage", "package");
    for (const dir of [bin, packages, stage]) mkdirSync(dir, { recursive: true });
    writeFileSync(path.join(stage, "package.json"), JSON.stringify({ name: "@midnight-ntwrk/midnight-vc-passport", version: "0.1.0-rc8" }));
    execFileSync("tar", ["-czf", path.join(packages, "passport.tgz"), "-C", path.dirname(stage), "package"]);
    const npm = path.join(bin, "npm");
    writeFileSync(path.join(bin, "sleep"), "#!/bin/sh\nexit 0\n");
    chmodSync(path.join(bin, "sleep"), 0o755);
    writeFileSync(npm, `#!/bin/bash
set -eu
echo "$*" >> "$TEST_LOG"
case "$1" in
  --version) echo 11.5.1 ;;
  view)
    if [[ "$2" == *@*/*@* ]]; then
      if [[ "$TEST_MODE" == existing ]]; then echo 0.1.0-rc8; else echo E404 >&2; exit 1; fi
    elif [[ "$3" == name ]]; then echo "$2"
    elif [[ "$3" == dist-tags.rc ]]; then
      if [[ "$TEST_MODE" == failure ]]; then echo E500 >&2; exit 1; fi
      if [[ "$TEST_MODE" == mismatch ]]; then echo 0.1.0-rc7; exit 0; fi
      echo 0.1.0-rc8
    fi ;;
  pkg|publish) ;;
esac
`);
    chmodSync(npm, 0o755);
    const log = path.join(root, "calls");
    const result = spawnSync("bash", [script, packages, "rc"], { encoding: "utf8", env: { ...process.env, PATH: `${bin}:${process.env.PATH}`, TEST_LOG: log, TEST_MODE: mode } });
    return { ...result, calls: readFileSync(log, "utf8") };
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

test("rejects an existing version without publishing", () => {
  const result = runPublisher("existing");
  assert.equal(result.status, 1);
  assert.match(result.stdout, /already published/);
  assert.doesNotMatch(result.calls, /^publish /m);
});

test("publishes and checks the requested tag through fresh metadata", () => {
  const result = runPublisher("publish");
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.calls, /^publish .*--tag rc/m);
  assert.match(result.calls, /dist-tags\.rc .*--prefer-online/);
  assert.match(result.stdout, /dist-tag rc verified/);
});

test("fails closed on a registry error after publication", () => {
  const result = runPublisher("failure");
  assert.equal(result.status, 1);
  assert.match(result.stderr, /publication stopped/);
  assert.doesNotMatch(result.stdout, /dist-tag rc verified/);
});

test("fails if the requested tag never converges", () => {
  const result = runPublisher("mismatch");
  assert.equal(result.status, 1);
  assert.match(result.stdout, /did not converge/);
  assert.equal((result.calls.match(/dist-tags\.rc/g) ?? []).length, 20);
});

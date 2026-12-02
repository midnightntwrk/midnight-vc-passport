// This file is part of midnightntwrk/midnight-vc-passport.
// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { chmodSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), "isolated-npm.sh");

test("isolated npm strips ambient variables and OIDC from reads", () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), "passport-npm-test-"));
  try {
    const npm = path.join(dir, "npm");
    writeFileSync(npm, '#!/bin/sh\nprintf "%s|%s|%s" "${UNRELATED_SECRET-unset}" "${ACTIONS_ID_TOKEN_REQUEST_TOKEN-unset}" "$NPM_CONFIG_REGISTRY"\n');
    chmodSync(npm, 0o755);
    const result = spawnSync("bash", [script, "read", "view"], {
      encoding: "utf8",
      env: { ...process.env, PATH: `${dir}:${process.env.PATH}`, UNRELATED_SECRET: "secret", ACTIONS_ID_TOKEN_REQUEST_TOKEN: "token" },
    });
    assert.equal(result.status, 0, result.stderr);
    assert.equal(result.stdout, "unset|unset|https://registry.npmjs.org/");
  } finally {
    rmSync(dir, { force: true, recursive: true });
  }
});

test("isolated npm rejects ambient credentials and runtime options", () => {
  for (const [name, value] of [["NODE_OPTIONS", "--inspect"], ["NODE_AUTH_TOKEN", "secret"], ["npm_config_auth_token", "secret"]]) {
    const result = spawnSync("bash", [script, "read", "view"], {
      encoding: "utf8", env: { ...process.env, [name]: value },
    });
    assert.notEqual(result.status, 0, name);
    assert.doesNotMatch(result.stderr, /secret/u);
  }
});

test("isolated npm publication requires the complete provenance context", () => {
  const result = spawnSync("bash", [script, "publish", "publish"], { encoding: "utf8" });
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /missing OIDC or provenance context/u);
});

test("isolated npm suppresses provider errors except a bounded E404 marker", () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), "passport-npm-error-"));
  try {
    const npm = path.join(dir, "npm");
    writeFileSync(npm, '#!/bin/sh\necho "provider-secret E404" >&2\nexit 1\n');
    chmodSync(npm, 0o755);
    const result = spawnSync("bash", [script, "read", "view"], {
      encoding: "utf8", env: { ...process.env, PATH: `${dir}:${process.env.PATH}` },
    });
    assert.equal(result.status, 1);
    assert.equal(result.stderr.trim(), "E404");
    assert.doesNotMatch(result.stderr, /provider-secret/u);
  } finally {
    rmSync(dir, { force: true, recursive: true });
  }
});

// This file is part of midnightntwrk/midnight-vc-passport.
// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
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

test("registry reads ignore the caller project npmrc", () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), "passport-npm-project-"));
  try {
    writeFileSync(path.join(dir, ".npmrc"), "tag=caller-controlled\n");
    const result = spawnSync("bash", [script, "read", "config", "get", "tag"], {
      cwd: dir, encoding: "utf8", env: process.env,
    });
    assert.equal(result.status, 0, result.stderr);
    assert.equal(result.stdout.trim(), "latest");
  } finally {
    rmSync(dir, { force: true, recursive: true });
  }
});

test("publication uses an absolute tarball from the isolated directory", () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), "passport-npm-publish-"));
  try {
    const npm = path.join(dir, "npm");
    const output = path.join(dir, "invocation");
    const tarball = path.join(dir, "package.tgz");
    writeFileSync(tarball, "fixture");
    writeFileSync(path.join(dir, ".npmrc"), "tag=caller-controlled\n");
    writeFileSync(npm, `#!/bin/sh\nprintf '%s\\n' "$PWD" "$@" > '${output}'\n`);
    chmodSync(npm, 0o755);
    const env = { ...process.env, PATH: `${dir}:${process.env.PATH}` };
    for (const name of ["ACTIONS_ID_TOKEN_REQUEST_TOKEN", "ACTIONS_ID_TOKEN_REQUEST_URL", "GITHUB_ACTIONS", "GITHUB_EVENT_NAME", "GITHUB_REF", "GITHUB_REPOSITORY", "GITHUB_REPOSITORY_ID", "GITHUB_REPOSITORY_OWNER_ID", "GITHUB_RUN_ATTEMPT", "GITHUB_RUN_ID", "GITHUB_SERVER_URL", "GITHUB_SHA", "GITHUB_WORKFLOW_REF", "RUNNER_ENVIRONMENT"]) env[name] = "fixture";
    const result = spawnSync("bash", [script, "publish", "publish", tarball, "--tag", "latest"], { cwd: dir, encoding: "utf8", env });
    assert.equal(result.status, 0, result.stderr);
    const [cwd, command, argument, option, value] = readFileSync(output, "utf8").trim().split("\n");
    assert.notEqual(cwd, dir);
    assert.deepEqual([command, argument, option, value], ["publish", tarball, "--tag", "latest"]);
    const relative = spawnSync("bash", [script, "publish", "publish", "package.tgz"], { cwd: dir, encoding: "utf8", env });
    assert.notEqual(relative.status, 0);
    assert.match(relative.stderr, /absolute packed tarball/u);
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
    writeFileSync(npm, '#!/bin/sh\necho "provider-secret" >&2\necho "npm error code E404" >&2\nexit 1\n');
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

// This file is part of midnightntwrk/midnight-vc-passport.
// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { execFileSync, spawnSync } from "node:child_process";
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), "download-release-artifact.sh");
const publisher = path.join(path.dirname(fileURLToPath(import.meta.url)), "publish-npm-packages.sh");
const hash = (data) => createHash("sha256").update(data).digest("hex");

test("artifact download uses ID and validates ZIP, checksums and manifest before handoff", () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), "passport-download-"));
  try {
    const root = path.join(dir, "root");
    const evidence = path.join(dir, "evidence");
    const npm = path.join(evidence, "npm");
    const bin = path.join(dir, "bin");
    mkdirSync(path.join(root, "package"), { recursive: true });
    mkdirSync(npm, { recursive: true });
    mkdirSync(bin);
    writeFileSync(path.join(root, "package", "package.json"), JSON.stringify({ name: "@midnightntwrk/midnight-vc-passport", version: "1.0.0" }));
    const tarball = path.join(npm, "package.tgz");
    execFileSync("tar", ["--no-xattrs", "-czf", tarball, "-C", root, "package"]);
    const manifest = `${hash(readFileSync(tarball))}  package.tgz\n`;
    writeFileSync(path.join(npm, "SHA256SUMS"), manifest);
    const archive = path.join(dir, "artifact.zip");
    execFileSync("zip", ["-qr", archive, "."], { cwd: evidence });
    const output = path.join(dir, "outputs");
    const request = path.join(dir, "request");
    const curl = path.join(bin, "curl");
    writeFileSync(curl, `#!/bin/bash\nfor arg in "$@"; do case "$arg" in https://api.github.com/*) printf '%s' "$arg" > '${request}' ;; esac; done\nwhile [ "$#" -gt 0 ]; do if [ "$1" = --output ]; then cp '${archive}' "$2"; exit; fi; shift; done\nexit 1\n`);
    chmodSync(curl, 0o755);
    const env = { ...process.env, PATH: `${bin}:${process.env.PATH}`, ARTIFACT_ID: "12345", EXPECTED_ARTIFACT_DIGEST: `sha256:${hash(readFileSync(archive))}`, EXPECTED_CHECKSUMS_SHA256: hash(manifest), RELEASE_VERSION: "1.0.0", GH_TOKEN: "fixture", GITHUB_OUTPUT: output, GITHUB_REPOSITORY: "owner/repo", RUNNER_TEMP: dir };
    const invoke = (overrides = {}) => spawnSync("bash", [script], { env: { ...env, ...overrides }, encoding: "utf8" });
    const success = invoke();
    assert.equal(success.status, 0, success.stderr);
    assert.match(readFileSync(request, "utf8"), /\/artifacts\/12345\/zip$/u);
    const outputs = readFileSync(output, "utf8");
    assert.match(outputs, /tarball=\/.*\/evidence\/npm\/package\.tgz/u);
    const verifiedTarball = /^tarball=(.+)$/mu.exec(outputs)[1];
    const publishLog = path.join(dir, "publish-log");
    const fakeNpm = path.join(bin, "npm");
    writeFileSync(fakeNpm, `#!/bin/bash\nif [[ "$1" = view ]]; then echo 'npm error code E404' >&2; exit 1; fi\nif [[ "$1" = publish ]]; then printf '%s\\n' "$PWD" "$@" > '${publishLog}'; exit 0; fi\nexit 1\n`);
    chmodSync(fakeNpm, 0o755);
    const publisherEnv = { ...env, PASSPORT_PUBLISH_LOCKED: "1", NPM_REGISTRY: "https://registry.npmjs.org/" };
    delete publisherEnv.NPM_VIEW_COMMAND;
    for (const name of ["ACTIONS_ID_TOKEN_REQUEST_TOKEN", "ACTIONS_ID_TOKEN_REQUEST_URL", "GITHUB_ACTIONS", "GITHUB_EVENT_NAME", "GITHUB_REF", "GITHUB_REPOSITORY_ID", "GITHUB_REPOSITORY_OWNER_ID", "GITHUB_RUN_ATTEMPT", "GITHUB_RUN_ID", "GITHUB_SERVER_URL", "GITHUB_SHA", "GITHUB_WORKFLOW_REF", "RUNNER_ENVIRONMENT"]) publisherEnv[name] = "fixture";
    const published = spawnSync("bash", [publisher, "--npm-tag", "rc", "--tarball", verifiedTarball], { env: publisherEnv, cwd: dir, encoding: "utf8" });
    assert.equal(published.status, 0, published.stderr);
    const invocation = readFileSync(publishLog, "utf8");
    assert.match(invocation, /\npublish\n/u);
    assert.ok(invocation.includes(`\n${verifiedTarball}\n`));
    assert.notEqual(invocation.split("\n")[0], dir);
    assert.notEqual(invoke({ EXPECTED_ARTIFACT_DIGEST: hash("wrong") }).status, 0);
    assert.notEqual(invoke({ EXPECTED_CHECKSUMS_SHA256: hash("wrong") }).status, 0);
    assert.notEqual(invoke({ RELEASE_VERSION: "1.0.1" }).status, 0);
    assert.notEqual(invoke({ ARTIFACT_ID: "../1" }).status, 0);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

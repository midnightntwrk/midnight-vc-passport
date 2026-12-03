// This file is part of midnightntwrk/midnight-vc-passport.
// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { verifyArtifactArchive, verifyPackageChecksums } from "./release-artifact-handoff.mjs";

const hash = (value) => createHash("sha256").update(value).digest("hex");

test("artifact handoff validates an ID and archive digest", () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), "passport-handoff-"));
  try {
    const archive = path.join(dir, "artifact.zip");
    writeFileSync(archive, "artifact");
    const input = { artifactId: "123", artifactDigest: `sha256:${hash("artifact")}`, archive };
    assert.doesNotThrow(() => verifyArtifactArchive(input));
    assert.throws(() => verifyArtifactArchive({ ...input, artifactId: "0" }));
    assert.throws(() => verifyArtifactArchive({ ...input, artifactDigest: hash("other") }));
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("package handoff rejects altered manifests, payloads, extras and symlinks", () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), "passport-checksums-"));
  try {
    const tarball = path.join(dir, "package.tgz");
    const manifest = `${hash("payload")}  package.tgz\n`;
    writeFileSync(tarball, "payload");
    writeFileSync(path.join(dir, "SHA256SUMS"), manifest);
    const input = { directory: dir, checksumsDigest: hash(manifest) };
    assert.equal(verifyPackageChecksums(input), tarball);
    assert.throws(() => verifyPackageChecksums({ ...input, checksumsDigest: hash("other") }));
    writeFileSync(tarball, "tampered");
    assert.throws(() => verifyPackageChecksums(input));
    writeFileSync(tarball, "payload");
    writeFileSync(path.join(dir, "extra.tgz"), "extra");
    assert.throws(() => verifyPackageChecksums(input));
    rmSync(path.join(dir, "extra.tgz"));
    rmSync(tarball);
    symlinkSync(path.join(dir, "SHA256SUMS"), tarball);
    assert.throws(() => verifyPackageChecksums(input));
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

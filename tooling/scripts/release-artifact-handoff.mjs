// This file is part of midnightntwrk/midnight-vc-passport.
// SPDX-License-Identifier: Apache-2.0
import { createHash } from "node:crypto";
import { lstatSync, readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const MAX_FILE_BYTES = 100 * 1024 * 1024;
const digest = (file) => {
  const stat = lstatSync(file);
  if (!stat.isFile() || stat.size > MAX_FILE_BYTES) throw new Error("invalid or oversized artifact file");
  return createHash("sha256").update(readFileSync(file)).digest("hex");
};
const SHA256 = /^[a-f0-9]{64}$/u;

/** Validate an artifact ID and verify ZIP bytes; the caller must download by that ID. */
export function verifyArtifactArchive({ artifactId, artifactDigest, archive }) {
  if (!/^[1-9][0-9]*$/u.test(artifactId ?? "")) throw new Error("invalid artifact ID");
  const expected = (artifactDigest ?? "").replace(/^sha256:/u, "");
  if (!SHA256.test(expected)) throw new Error("invalid artifact digest");
  if (!lstatSync(archive).isFile() || digest(archive) !== expected) {
    throw new Error("artifact archive digest mismatch");
  }
}

/** Verify the authenticated checksum manifest and exactly one packed package. */
export function verifyPackageChecksums({ directory, checksumsDigest }) {
  if (!SHA256.test(checksumsDigest ?? "")) throw new Error("invalid checksums digest");
  const manifest = path.join(directory, "SHA256SUMS");
  if (!lstatSync(manifest).isFile() || digest(manifest) !== checksumsDigest) {
    throw new Error("checksum manifest digest mismatch");
  }
  const contents = readFileSync(manifest, "utf8");
  const match = /^([a-f0-9]{64})  ([A-Za-z0-9][A-Za-z0-9._-]*\.tgz)\n$/u.exec(contents);
  if (!match) throw new Error("invalid package checksum manifest");
  const names = readdirSync(directory).filter((name) => name.endsWith(".tgz"));
  if (names.length !== 1 || names[0] !== match[2]) throw new Error("unexpected package inventory");
  const tarball = path.join(directory, match[2]);
  if (!lstatSync(tarball).isFile() || digest(tarball) !== match[1]) {
    throw new Error("packed package digest mismatch");
  }
  return tarball;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const [mode, first, second, third] = process.argv.slice(2);
    if (mode === "archive" && third) {
      verifyArtifactArchive({ artifactId: first, artifactDigest: second, archive: third });
    } else if (mode === "packages" && second && third === undefined) {
      process.stdout.write(`${verifyPackageChecksums({ directory: first, checksumsDigest: second })}\n`);
    } else {
      throw new Error("invalid handoff arguments");
    }
  } catch (error) {
    console.error(`release artifact handoff: ${error.message}`);
    process.exitCode = 1;
  }
}

#!/usr/bin/env bash
# This file is part of midnightntwrk/midnight-vc-passport.
# SPDX-License-Identifier: Apache-2.0
set -euo pipefail

: "${ARTIFACT_ID:?}" "${EXPECTED_ARTIFACT_DIGEST:?}" "${EXPECTED_CHECKSUMS_SHA256:?}" "${RELEASE_VERSION:?}" "${GH_TOKEN:?}" "${GITHUB_OUTPUT:?}" "${GITHUB_REPOSITORY:?}" "${RUNNER_TEMP:?}"
[[ "$ARTIFACT_ID" =~ ^[1-9][0-9]*$ ]]
[[ "$GITHUB_REPOSITORY" =~ ^[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+$ ]]
[[ "$RELEASE_VERSION" =~ ^[0-9]+\.[0-9]+\.[0-9]+(-[A-Za-z0-9.]+)?$ ]]
script_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
stage="$(mktemp -d "${RUNNER_TEMP}/passport-release.XXXXXXXX")"
archive="$(mktemp "${RUNNER_TEMP}/passport-artifact.XXXXXXXX")"
success=0
cleanup() {
  rm -f -- "$archive"
  if [[ "$success" != 1 ]]; then rm -rf -- "$stage"; fi
}
trap cleanup EXIT
curl --fail --silent --show-error --location --proto '=https' --proto-redir '=https' --tlsv1.2 \
  --connect-timeout 10 --max-time 300 --max-filesize 104857600 \
  --header 'Accept: application/vnd.github+json' \
  --header "Authorization: Bearer ${GH_TOKEN}" \
  --header 'X-GitHub-Api-Version: 2022-11-28' \
  "https://api.github.com/repos/${GITHUB_REPOSITORY}/actions/artifacts/${ARTIFACT_ID}/zip" \
  --output "$archive"
node "$script_dir/release-artifact-handoff.mjs" archive "$ARTIFACT_ID" "$EXPECTED_ARTIFACT_DIGEST" "$archive"
unzip -Z1 "$archive" > "$stage/list"
zipinfo -l "$archive" > "$stage/details"
if grep -Eq '(^/|(^|/)\.\.(/|$)|\\)' "$stage/list" ||
   grep -Evq '^[A-Za-z0-9._/-]+$' "$stage/list" ||
   [[ -n "$(sort "$stage/list" | uniq -d)" ]] ||
   grep -q '^l' "$stage/details"; then
  echo 'unsafe artifact archive' >&2
  exit 1
fi
mkdir "$stage/evidence"
unzip -q "$archive" -d "$stage/evidence"
tarball="$(node "$script_dir/release-artifact-handoff.mjs" packages "$stage/evidence/npm" "$EXPECTED_CHECKSUMS_SHA256")"
node --input-type=module -e '
  import { readFileSync } from "node:fs";
  import { pathToFileURL } from "node:url";
  const { readTarballEntries } = await import(pathToFileURL(process.argv[2]).href);
  const entries = readTarballEntries(readFileSync(process.argv[3]));
  const entry = entries.get("package/package.json");
  if (!entry || entry.type !== "0") process.exit(1);
  const manifest = JSON.parse(entry.data.toString("utf8"));
  if (manifest.name !== "@midnightntwrk/midnight-vc-passport" || manifest.version !== process.argv[4]) process.exit(1);
' handoff "$script_dir/npm-package-identity.mjs" "$tarball" "$RELEASE_VERSION"
printf 'stage=%s\ntarball=%s\n' "$stage" "$tarball" >> "$GITHUB_OUTPUT"
success=1

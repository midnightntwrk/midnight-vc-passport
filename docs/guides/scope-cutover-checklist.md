# Passport new-scope release checklist

This is a preparation checklist, not authorization to publish. The coordinated
stable release target is `1.0.0`; the earlier `0.1.x` releases remain immutable.
The `@midnightntwrk/midnight-vc-passport@0.1.0-rc7` package is an existing
prerelease, and its `latest` tag currently points to that prerelease.
Legacy-scope packages and historical release records remain immutable.

1. Wait for the VC team to identify a compatible new-scope `credential-compact`
   candidate built after the verified DID RC. Independently check the exact
   npm version, dist-tag, tarball integrity and provenance against the VC build
   artifacts and source revision. A tag or package name alone is not enough.
2. Pin that exact version as `@midnightntwrk/credential-compact`, update the
   Compact staging imports and frozen lockfile, and verify runtime compatibility.
   Keep `@midnight-ntwrk/compact-runtime` at its actual published scope. Do not
   weaken the existing release-age policy to make the install pass.
3. Run frozen installation, `pnpm run all`, `pnpm run smoke` and
   `pnpm run artifacts:pack` with the repository's required Compact compiler.
   Check the package exports and the clean tarball consumer, including fixed
   rc5 compatibility vectors. Run and review CI on the exact commit.
4. Reconcile `develop` and `main`, including the Ledger 9 migration and #45,
   without losing fixes. Obtain required human review and green required checks.
5. Before any dispatch, verify the npm trusted-publisher binding for this
   repository, `publish.yml`, and `npm-publish-stable`, and verify the
   environment reviewers and `main`/`develop` deployment restrictions. Keep
   OIDC provenance and release-age controls intact. The prepared workflow
   publishes only the new-scope tarball; it must not publish a legacy package.
6. For an authorized RC, choose an unused `1.0.0-rc<N>` version, confirm the exact
   commit and branch, and verify the registry payload, provenance, RC tag,
   preserved `latest` tag and fresh registry consumer installation. Record
   the evidence and tag the commit only after verification. The first stable
   release additionally waits for stable DID and compatible stable VC.

The scope gate enforces a new-scope exact VC pin and rejects an RC dependency
for the stable release channel. It does not prove provenance, artifact identity,
or DID/VC compatibility; the independent verification above remains mandatory.

## Verify the VC candidate archive

Obtain the exact candidate version, intended tag, source commit, successful
VC build/run URL and its **new-scope** `credential-compact` tarball from the
VC release owner. Do not infer these values from the `latest` tag or rewrite
a legacy-scope tarball locally. Historical run `46010514899`, artifact
`vc-npm-release-1.0.0-rc2`, contains old-scope tarballs and is not the
new-scope rc2 build artifact. In the commands below, set `VERSION`, `TAG`,
`VC_ARCHIVE` (an absolute path), `VC_SOURCE_SHA` (the full commit SHA) and
`VC_RUN_URL` from the handoff. Retain the handoff and command output as
release evidence. Run this block in Bash with trusted handoff values.

```bash
set -euo pipefail
: "${VERSION:?set the verified VC candidate version}"
: "${TAG:?set the intended npm dist-tag}"
: "${VC_ARCHIVE:?set the VC-produced new-scope tarball path}"
: "${VC_SOURCE_SHA:?set the full VC source commit SHA}"
: "${VC_RUN_URL:?set the VC build run URL}"
case "$VC_ARCHIVE" in /*) ;; *) echo 'VC_ARCHIVE must be an absolute path' >&2; exit 1 ;; esac
[[ "$VC_SOURCE_SHA" =~ ^[0-9a-f]{40}$ ]]
[[ "$VC_RUN_URL" =~ ^https://github[.]com/midnightntwrk/midnight-verifiable-credentials/actions/runs/[0-9]+$ ]]
PACKAGE='@midnightntwrk/credential-compact'
printf 'VC source commit: %s\nVC build run: %s\nVC archive: %s\n' "$VC_SOURCE_SHA" "$VC_RUN_URL" "$VC_ARCHIVE"
printf 'Package: %s\nExpected version: %s\nRequested tag: %s\n' "$PACKAGE" "$VERSION" "$TAG"
tar -xOzf "$VC_ARCHIVE" package/package.json | node -e '
  const fs = require("node:fs");
  const p = JSON.parse(fs.readFileSync(0, "utf8"));
  if (p.name !== process.argv[1] || p.version !== process.argv[2]) {
    throw new Error(`archive manifest mismatch: ${p.name}@${p.version}`);
  }
  console.log(`VC archive manifest: ${p.name}@${p.version}`);
' "$PACKAGE" "$VERSION"
TAG_VERSION="$(npm view "$PACKAGE" "dist-tags.$TAG" --registry https://registry.npmjs.org/)"
printf 'Observed tag %s: %s\n' "$TAG" "$TAG_VERSION"
test "$TAG_VERSION" = "$VERSION"
INTEGRITY="$(npm view "$PACKAGE@$VERSION" dist.integrity --registry https://registry.npmjs.org/)"
TARBALL_URL="$(npm view "$PACKAGE@$VERSION" dist.tarball --registry https://registry.npmjs.org/)"
printf 'Registry tarball URL: %s\nRegistry SRI: %s\n' "$TARBALL_URL" "$INTEGRITY"
case "$TARBALL_URL" in
  https://registry.npmjs.org/@midnightntwrk/credential-compact/-/*) ;;
  *) echo 'Unexpected registry tarball URL' >&2; exit 1 ;;
esac
REGISTRY_ARCHIVE="$(mktemp "${TMPDIR:-/tmp}/vc-registry.XXXXXX")"
trap 'rm -f -- "$REGISTRY_ARCHIVE"' EXIT
curl --fail --silent --show-error "$TARBALL_URL" -o "$REGISTRY_ARCHIVE"
ACTUAL_INTEGRITY="sha512-$(openssl dgst -sha512 -binary "$REGISTRY_ARCHIVE" | openssl base64 -A)"
VC_INTEGRITY="sha512-$(openssl dgst -sha512 -binary "$VC_ARCHIVE" | openssl base64 -A)"
printf 'Downloaded tarball SRI: %s\nVC artifact SRI: %s\n' "$ACTUAL_INTEGRITY" "$VC_INTEGRITY"
test "$ACTUAL_INTEGRITY" = "$INTEGRITY"
test "$VC_INTEGRITY" = "$INTEGRITY"
cmp -s "$VC_ARCHIVE" "$REGISTRY_ARCHIVE"
printf 'PASS: tag, manifest, registry SRI and raw artifact bytes match.\n'
rm -f -- "$REGISTRY_ARCHIVE"
trap - EXIT
```

Stop on any failed command, tag drift, payload difference or missing evidence.
Inspect the VC archive manifest for the exact new-scope name, version, runtime
dependencies and expected Compact exports; compare its contents with the
published package. Independently verify the registry provenance signature and
build identity against the trusted VC workflow, repository, source commit and
run. An attestation URL or matching hash alone is not provenance verification.
The direct publisher must publish the exact tested tarball: content-equivalent
repacks and changed tar headers are not accepted. Then carry out the frozen-install, build,
consumer and hosted-CI gates above before proposing a release.

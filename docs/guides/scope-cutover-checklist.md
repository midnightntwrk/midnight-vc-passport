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

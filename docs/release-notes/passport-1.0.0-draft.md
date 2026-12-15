# Passport 1.0.0 Release Notes

Published to npm on 2026-12-04. This repository does not create GitHub Releases
for new package versions; the existing filename is retained for old links.

## Release Details

- Package: `@midnightntwrk/midnight-vc-passport`
- Version and signed annotated Git tag: `1.0.0`, `v1.0.0`.
- Approved and verified [publication run](https://github.com/midnightntwrk/midnight-vc-passport/actions/runs/47271719630).
- Source commit: `bfe195f029767fe5ccc0ed05e26e158ec63e3f20`.
- [npm tarball](https://registry.npmjs.org/@midnightntwrk/midnight-vc-passport/-/midnight-vc-passport-1.0.0.tgz), SHA-256 `302987f5a7d761ee003a2c7083628f62e51018a2cc90481dec55c719d63a57ee`; npm provenance was verified against the publish workflow and source commit.
- Stable dependency: `@midnightntwrk/credential-compact@1.0.0`, published by the [VC run](https://github.com/midnightntwrk/midnight-verifiable-credentials/actions/runs/47119217549), from commit `4db459115e39d8b6ef24bce09be18da7cb03e91f`.

## Overview

The digital-passport credential family is a reference implementation built on
the Midnight VC Compact contract layer. It defines commitments for five
passport claims, supports selective disclosure of selected attributes and an
age-over-threshold predicate, and provides credential and presentation
validation surfaces. The package is distributed through npm; the repository's
publication workflow does not create GitHub Releases.

## Migration

1. Replace imports of the legacy-scoped Passport package with
   `@midnightntwrk/midnight-vc-passport`. Install or pin version `1.0.0`.
2. Update callers of contextual circuits and `Contract.initialState` to await
   their Promise results. `contractReferenceLocations` and its type are
   removed; generated exports include `expectedVk`, `circuitSignatures` and
   `declaredInterfaces`. Review the final package README and generated types
   against the actual released version before changing application code.
3. Use VC Compact `1.0.0` and rerun consumer and integration tests.

## Evidence And Limitations

The [earlier VC RC3 intake CI](https://github.com/midnightntwrk/midnight-vc-passport/actions/runs/46877160456)
passed a clean packed-consumer, strict declaration, and off-chain
issuance/presentation/verification smoke round trip, including fresh synthetic
and fixed rc5 vectors. That evidence is for a candidate; the stable
[publication run](https://github.com/midnightntwrk/midnight-vc-passport/actions/runs/47271719630)
performed release verification against the published package.

Off-chain tests do not establish deployment, on-chain proof verification,
resolver interoperability, or compatibility with every historical credential
or proof. This family uses `NoStatusBinding`; applications needing revocation
or suspension must address status separately. Confirm any network, proof,
wallet and resolver integration required by the consuming application.


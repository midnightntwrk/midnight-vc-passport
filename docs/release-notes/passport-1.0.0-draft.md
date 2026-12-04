# Passport 1.0.0 Release Notes (Draft)

**Draft only: not a publication announcement.** Replace every placeholder
with evidence from the approved stable release, and recheck all statements
against the released commit before publishing these notes. This document does
not create a GitHub Release or authorize npm publication.

## Release Details

- Package: `@midnightntwrk/midnight-vc-passport`
- Exact published version and Git tag: **TODO: verify after publication**
- Release date and approved publication run: **TODO**
- Registry tarball URL, integrity/digest and provenance: **TODO**
- Stable VC Compact version, artifact identity and provenance: **TODO**
- Source commit and final compatibility evidence: **TODO**

## Overview

The digital-passport credential family is a reference implementation built on
the Midnight VC Compact contract layer. It defines commitments for five
passport claims, supports selective disclosure of selected attributes and an
age-over-threshold predicate, and provides credential and presentation
validation surfaces. The package is distributed through npm; the repository's
publication workflow does not create GitHub Releases.

## Migration

1. Replace imports of the legacy-scoped Passport package with
   `@midnightntwrk/midnight-vc-passport`. Install or pin only the exact stable
   version verified in the final release details above.
2. Update callers of contextual circuits and `Contract.initialState` to await
   their Promise results. `contractReferenceLocations` and its type are
   removed; generated exports include `expectedVk`, `circuitSignatures` and
   `declaredInterfaces`. Review the final package README and generated types
   against the actual released version before changing application code.
3. Use a compatible, verified VC Compact dependency and rerun consumer and
   integration tests. Do not infer the final dependency version or provenance
   from an earlier release candidate.

## Evidence And Limitations

The [earlier VC RC3 intake CI](https://github.com/midnightntwrk/midnight-vc-passport/actions/runs/46877160456)
passed a clean packed-consumer, strict declaration, and off-chain
issuance/presentation/verification smoke round trip, including fresh synthetic
and fixed rc5 vectors. That evidence is for a candidate, not
for the eventual stable package; **TODO: link the final stable run and record
its exact dependency graph and results**.

Off-chain tests do not establish deployment, on-chain proof verification,
resolver interoperability, or compatibility with every historical credential
or proof. This family uses `NoStatusBinding`; applications needing revocation
or suspension must address status separately. Confirm any network, proof,
wallet and resolver integration required by the consuming application.

Before release, verify the stable VC package and provenance, audit the final
resolved dependency graph, confirm the npm trusted publisher and protected
environment, obtain required human approvals, and complete the release
runbook's registry payload and consumer checks. Record the results above rather
than treating this draft or prior RC evidence as proof of publication.

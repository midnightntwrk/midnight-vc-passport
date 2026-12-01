# DID RC3 Intake For Passport

This document records the pending transitive compatibility check. It is not a
release approval and does not change Passport's dependency pins.

## DID Handoff

The coordinating release session reports that DID `1.0.0-rc3` was verified
from commit `008a8aba720d6e973bb318958c84b6676f689271`. The
[prerelease](https://github.com/midnightntwrk/midnight-did/releases/tag/v1.0.0-rc3)
identifies that commit and lists the ZK archive with SHA-256
`71c95e61341291bf72ecef95a6ec028337620b4e12f1d62b74122c76031ece35`.
The coordinating session also reports npm provenance, SLSA checks and OCI
archive readback; those claims must be checked against its release evidence,
not inferred from this file. The DID
[published-input standalone smoke](https://github.com/midnightntwrk/midnight-did/actions/runs/46623034379)
passed on the approved commit; it is not a Passport or VC compatibility test.

Passport does not directly consume a DID package. As observed on 2026-12-01,
the develop manifest pins `@midnight-ntwrk/credential-compact@1.0.0-rc1` and
`@midnight-ntwrk/compact-runtime@0.21.0`. A DID release alone therefore does
not establish Passport compatibility or authorize a dependency substitution.

## Candidate Intake

1. Obtain VC's exact published `@midnightntwrk/credential-compact` candidate,
   intended tag, source/ref, build run and direct-publisher tarball. Verify
   the npm tag, tarball integrity and exact bytes against the build artifact;
   verify signed provenance, subject coordinate and workflow invocation
   independently. See the candidate archive procedure in the scope-cutover
   checklist once its reviewed update lands. An old-scope repack or rc2 tag
   is not evidence for the new VC candidate.
2. Verify VC's release evidence identifies the exact DID packages, artifacts
   and source approved for the coordinated release. The RC3 evidence above
   does not establish compatibility with a later DID candidate. VC's staged
   RC3 rehearsal reported a Ledger 9 cohort using
   `@midnightntwrk/ledger-v9@1.0.2`; check the actual candidate manifests,
   lockfile and relevant DID/VC artifact identities against current evidence.
   Do not assume unrelated Compact, on-chain runtime or WASM packages share
   the same version.
3. Only after verification, update Passport's exact VC pin and its Compact
   staging imports, regenerate the lockfile without weakening the maturity or
   trust policy, and inspect the complete installed dependency graph. Confirm
   compatible ledger/WASM packages, compiler runtime guard and the shared
   Compact runtime instance; do not force an unverified override.
4. Run frozen installation, the full repository gate, Compact compile, fresh
   and historical rc5 vector tests, packed-tarball contract and clean-consumer
   smoke, followed by hosted CI and security scans at the exact reviewed head.
   These off-chain checks do not prove a chain deployment. Record any further
   chain integration evidence separately.
5. Reconcile the current release-context and security fixes with develop and
   main, obtain required human reviews, and verify publication settings before
   a coordinated release. The archive-check, 1.0.0 context and cross-spawn
   fixes are separate changes; do not infer their merge status from this file.

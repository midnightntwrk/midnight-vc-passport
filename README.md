# midnight-vc-passport

[![OpenSSF Scorecard](https://api.scorecard.dev/projects/github.com/midnightntwrk/midnight-vc-passport/badge)](https://scorecard.dev/viewer/?uri=github.com/midnightntwrk/midnight-vc-passport)

The standalone home of the **digital-passport verifiable credential family** for
Midnight. This is the first credential family to graduate out of the
[`midnight-verifiable-credentials`](https://github.com/midnightntwrk/midnight-verifiable-credentials)
monorepo into an independent repository with its own ownership, versioning, and
release train. Consumers install it as a normal npm package; there is no
source-level coupling to the monorepo.

- **Head package:** [`@midnightntwrk/midnight-vc-passport`](packages/midnight-vc-passport)
  — the credential family: five committed claims, selective disclosures, an
  age-over-threshold predicate, presentation requests, validation circuits,
  explicit holder binding, no-status binding, and the protocol model.
- **On-chain identifiers** (unchanged by the package rename): `midnight:vc:digital-passport`
  and `digital-passport:v1`.
- **Status:** `reference` maturity. The package manifest is publishable; the
  first registry release is cut by a separate release change.

## Installation

Install the existing release-candidate line from npmjs. The coordinated
`1.0.0` release remains pending upstream verification and release approval:

```sh
npm install @midnightntwrk/midnight-vc-passport@rc
# or pin an exact version
npm install @midnightntwrk/midnight-vc-passport@0.1.0-rc7
```

Release candidates are served under the `rc` dist-tag. Until the first stable
release, `latest` currently resolves to `0.1.0-rc7`, a prerelease, so install
with `@rc` or an exact version to
get the newest candidate. See the
[publication runbook](docs/guides/npmjs-publication.md) for the release
train (channels, branch rules, dist-tags, trusted publishing, and rollback).

> **Earlier GitHub Release tarballs:** `0.1.0-rc2`–`0.1.0-rc4` were also
> attached to GitHub Releases during an interim distribution window; those
> tarballs stay available at their existing URLs
> (`https://github.com/midnightntwrk/midnight-vc-passport/releases/download/v<version>/midnight-ntwrk-midnight-vc-passport-<version>.tgz`),
> but no new versions are attached to GitHub Releases. To upgrade a pinned
> URL dependency, replace it with the npmjs version above.

## Repository layout

```
packages/
  midnight-vc-passport/   # the credential family (publishable-ready)
  smoke-consumer/                                    # private consumer boundary evidence
flake.nix                                            # dev shell + hermetic npm-artifacts tarball output
nix/                                                 # offline dependency fetch and per-package tarball derivations
turbo.json                                           # lint / typecheck / build / test / smoke pipeline
```

It is a pnpm + turbo workspace (`packages/*`), mirroring the
[`midnight-did`](https://github.com/midnightntwrk/midnight-did) precedent. The
family package depends only on registry-resolvable semver packages — published
[`@midnight-ntwrk/compact-runtime`](https://www.npmjs.com/package/@midnight-ntwrk/compact-runtime)
and the published contract layer
[`@midnightntwrk/credential-compact`](https://www.npmjs.com/package/@midnightntwrk/credential-compact)
(the generic VC/VP core from the `credential-*` core split). The generic
Compact-value wire codec is inlined into the family package (no dependency on
the monorepo's openid transport package).

## Ledger 9 migration

This branch targets Ledger 9; the legacy-scope `0.1.0-rc5` is the
pre-upgrade package. See [generated API and persisted data](packages/midnight-vc-passport/README.md#ledger-9-migration)
for async contextual calls, removed metadata, and what the fixed rc5 vectors
establish. The first stable Passport release has not yet been published.
VC `1.0.0-rc3` was built in the DID `1.0.0-rc3` release train; Passport's
consumer smoke is off-chain compatibility evidence, not proof of a DID or
ledger deployment. See the [VC publish run](https://github.com/midnightntwrk/midnight-verifiable-credentials/actions/runs/46643949728)
and the coordinated release evidence before promoting or publishing.

## Development

The reproducible toolchain lives in the Nix flake: Node.js 24, pnpm (via
Corepack, honoring the `packageManager` pin), and the Compact compiler
(**0.36.0**, identical to the CI and publication pins). The flake selects
hash-pinned [official compiler archives](https://github.com/midnightntwrk/compact/releases/tag/compactc-v0.36.0)
and takes the Compact devtool and circuit parameters from the pinned
[`MediaNoxLabs/flake-collection`](https://github.com/MediaNoxLabs/flake-collection)
input. `MIDNIGHT_PP` points to the parameters for offline compilation.

```sh
nix develop            # enter the dev shell (toolchain + circuit params ready)
pnpm install           # install workspace dependencies
pnpm run all           # lint && typecheck && build && test:ci (turbo pipeline)
```

Other useful tasks: `pnpm run smoke` (consumer boundary round-trip),
`pnpm run clean`, `pnpm --filter @midnightntwrk/midnight-vc-passport test`.

## Consuming the npm tarballs from another repository

Besides installing the published npm package, downstream repositories can
build the publishable tarballs hermetically from this flake — no local
toolchain, no network during the build:

```sh
nix build github:midnightntwrk/midnight-vc-passport#npm-artifacts
```

The output is a flat directory containing one `.tgz` per publishable
(non-private) workspace package — currently
`midnightntwrk-midnight-vc-passport-1.0.0.tgz` —
packed by the same `prepack` pipeline the CI smoke lane exercises (compact
compile, TypeScript build, artifact copies). Dependencies resolve offline from
a lockfile-pinned fixed-output fetch; the Compact compiler comes from the
hash-pinned official release and circuit parameters from the pinned flake input. A bare
`nix build` works too (`npm-artifacts` is the `default` package), and
`nix flake check` audits the tarball contents (dist output, compact sources,
helper scripts, no managed source maps, version consistency). Adding a new
publishable package under `packages/` flows into this output automatically.

> **Published-core note:** the family's core contract dependency
> `@midnightntwrk/credential-compact@1.0.0-rc3` is published to npm and is
> built against the same `@midnight-ntwrk/compact-runtime@0.21.0` the family
> pins, so the dependency graph resolves a single shared runtime instance for
> both packages. The manifest is strictly
> registry-clean — dependencies resolve from the registry with no `.core-rc/`
> and no `file:` override anywhere. The existing advisory-driven workspace overrides are dev-tooling only
> and do not propagate to consumers. See the package
> [README](packages/midnight-vc-passport/README.md)
> and [design](openspec/changes/extract-digital-passport-credential/design.md) for details.

## Continuous integration

- [`ci.yml`](.github/workflows/ci.yml) — the full contract lane (typecheck,
  lint, build, test) plus the consumer smoke round-trip. The `verify` and `smoke`
  jobs are un-gated and run on every push/PR (`credential-compact` is published,
  so there is no `rc-gate` job); security-hygiene lanes always run.
- [`dependency-review.yml`](.github/workflows/dependency-review.yml),
  [`scorecard.yml`](.github/workflows/scorecard.yml),
  [`scan.yaml`](.github/workflows/scan.yaml) — supply-chain security hygiene.

## Boundary handoff

This repository is the source of truth for the family. The duplicate in the
`midnight-verifiable-credentials` monorepo is frozen migration evidence until a
separate change in that repository deletes it. The criteria authorizing that
deletion are recorded in
[`docs/monorepo-deletion-criteria.md`](docs/monorepo-deletion-criteria.md).

## Related repositories

- [midnight-verifiable-credentials](https://github.com/midnightntwrk/midnight-verifiable-credentials)
  — the generic VC/VP core (now published as `@midnightntwrk/credential-compact`
  from the `credential-*` core split) and the extraction source; see the
  [core credentials package](https://github.com/midnightntwrk/midnight-verifiable-credentials/blob/develop-history-2026-08-06/packages/core/primitives/credentials/README.md).
- [midnight-did](https://github.com/midnightntwrk/midnight-did) — the
  pnpm + turbo + flake + CI precedent this repository mirrors.

## License

Apache 2.0 — see [LICENSE](LICENSE).

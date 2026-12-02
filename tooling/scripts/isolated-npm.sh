#!/usr/bin/env bash
# This file is part of midnightntwrk/midnight-vc-passport.
# SPDX-License-Identifier: Apache-2.0
set -euo pipefail

mode="${1:-}"
shift || true
case "$mode" in
  read | publish) ;;
  *) echo 'isolated npm: invalid mode' >&2; exit 2 ;;
esac
for name in NODE_AUTH_TOKEN NPM_TOKEN NPM_ID_TOKEN NODE_OPTIONS; do
  if printenv "$name" >/dev/null; then
    echo 'isolated npm: ambient credentials or Node runtime options are forbidden' >&2
    exit 1
  fi
done
while IFS='=' read -r name _; do
  lower_name="$(printf '%s' "$name" | tr '[:upper:]' '[:lower:]')"
  if [[ "$name" =~ ^[Nn][Pp][Mm]_[Cc][Oo][Nn][Ff][Ii][Gg]_ ]] &&
     [[ "$lower_name" =~ (^|_)(auth|auth_token|authtoken|password|token|username|otp|cert|certfile|key|keyfile)($|_) ]]; then
    echo 'isolated npm: ambient npm credential configuration is forbidden' >&2
    exit 1
  fi
done < <(env)

node_executable="$(command -v node)"
npm_executable="$(command -v npm)"
script_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
home="$(mktemp -d)"
trap 'rm -rf -- "$home"' EXIT
mkdir -m 700 "$home/cache" "$home/tmp"
printf 'registry=https://registry.npmjs.org/\nignore-scripts=true\n' > "$home/npmrc"
: > "$home/global-npmrc"
chmod 600 "$home/npmrc" "$home/global-npmrc"
environment=(
  'CI=true' "HOME=$home" "PATH=$PATH" "TMPDIR=$home/tmp"
  "NPM_CONFIG_CACHE=$home/cache" "NPM_CONFIG_USERCONFIG=$home/npmrc"
  "NPM_CONFIG_GLOBALCONFIG=$home/global-npmrc"
  'NPM_CONFIG_REGISTRY=https://registry.npmjs.org/'
)
timeout_ms=30000
if [[ "$mode" == publish ]]; then
  timeout_ms=300000
  for name in ACTIONS_ID_TOKEN_REQUEST_TOKEN ACTIONS_ID_TOKEN_REQUEST_URL GITHUB_ACTIONS GITHUB_EVENT_NAME GITHUB_REF GITHUB_REPOSITORY GITHUB_REPOSITORY_ID GITHUB_REPOSITORY_OWNER_ID GITHUB_RUN_ATTEMPT GITHUB_RUN_ID GITHUB_SERVER_URL GITHUB_SHA GITHUB_WORKFLOW_REF RUNNER_ENVIRONMENT; do
    if ! printenv "$name" >/dev/null || [[ -z "${!name}" ]]; then
      echo 'isolated npm: missing OIDC or provenance context' >&2
      exit 1
    fi
    environment+=("$name=${!name}")
  done
  if [[ "${1:-}" != publish || "${2:-}" != /* || ! -f "${2:-}" ]]; then
    echo 'isolated npm: publish requires an absolute packed tarball path' >&2
    exit 1
  fi
fi
status=0
(
  cd "$home"
  env -i "${environment[@]}" "$node_executable" "$script_dir/run-bounded-command.mjs" \
    --timeout-ms "$timeout_ms" --output-limit 65536 --output-file "$home/output" -- \
    "$npm_executable" "$@"
) || status=$?
if [[ "$status" != 0 ]]; then
  if [[ "$mode" == read && "${1:-}" == view && "$status" == 1 ]] && grep -Eq '^npm (error|ERR!) code E404$' "$home/output"; then
    echo 'E404' >&2
  else
    echo 'isolated npm: command failed; provider output suppressed' >&2
  fi
  exit "$status"
fi
if [[ "$mode" == read ]]; then cat "$home/output"; fi

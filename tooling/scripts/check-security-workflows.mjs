#!/usr/bin/env node
import { execFileSync } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

import { parse } from "yaml";

const repoRoot = execFileSync("git", ["rev-parse", "--show-toplevel"], {
  encoding: "utf8",
}).trim();
const errors = [];

const readYaml = (relativePath) =>
  parse(readFileSync(path.join(repoRoot, relativePath), "utf8"));

const requiredBranches = ["main"];

const assertBranches = (workflow, eventName, relativePath) => {
  const branches = workflow.on?.[eventName]?.branches;
  if (!Array.isArray(branches)) {
    errors.push(`${relativePath} must declare on.${eventName}.branches`);
    return;
  }
  for (const branch of requiredBranches) {
    if (!branches.includes(branch)) {
      errors.push(`${relativePath} on.${eventName} must include ${branch}`);
    }
  }
};

const assertExternalActionPinned = (action, location, violations) => {
  if (typeof action !== "string" || action.startsWith("./")) {
    return;
  }
  if (action.startsWith("$/")) {
    const segments = action.slice(2).split("/");
    if (segments.some((segment) => !/^[A-Za-z0-9._-]+$/u.test(segment) || segment === "." || segment === "..")) {
      violations.push(`${location} has an invalid self-repository action reference: ${action}`);
    }
    return;
  }
  if (action.startsWith("docker://")) {
    if (!/@sha256:[0-9a-f]{64}$/u.test(action)) {
      violations.push(`${location} must pin ${action} to a sha256 image digest`);
    }
    return;
  }

  const separatorIndex = action.lastIndexOf("@");
  const reference = separatorIndex === -1 ? "" : action.slice(separatorIndex + 1);
  if (!/^[0-9a-f]{40}$/u.test(reference)) {
    violations.push(`${location} must pin ${action} to a full commit SHA`);
  }
};

/**
 * External-action pinning violations for one workflow document. Pure
 * (returns the list) so the release-tooling mutation tests can exercise
 * mutated copies of the publication workflow; the main check pushes these
 * into the global error list.
 */
export const externalActionPinningViolations = (workflow, relativePath) => {
  const violations = [];
  for (const [jobName, job] of Object.entries(workflow.jobs ?? {})) {
    assertExternalActionPinned(job.uses, `${relativePath} job ${jobName}`, violations);
    for (const step of job.steps ?? []) {
      assertExternalActionPinned(
        step.uses,
        `${relativePath} job ${jobName} step ${step.name ?? "<unnamed>"}`,
        violations,
      );
    }
  }
  return violations;
};

const assertExternalActionsPinned = (workflow, relativePath) => {
  errors.push(...externalActionPinningViolations(workflow, relativePath));
};

const assertCheckoutDoesNotPersistCredentials = (step, location) => {
  if (
    typeof step.uses === "string" &&
    step.uses.startsWith("actions/checkout@") &&
    step.with?.["persist-credentials"] !== false
  ) {
    errors.push(`${location} checkout must set persist-credentials: false`);
  }
};

const assertCheckoutsDoNotPersistCredentials = (workflow, relativePath) => {
  for (const [jobName, job] of Object.entries(workflow.jobs ?? {})) {
    for (const step of job.steps ?? []) {
      assertCheckoutDoesNotPersistCredentials(
        step,
        `${relativePath} job ${jobName}`,
      );
    }
  }
};

const PUBLISH_REGISTRY = "https://registry.npmjs.org/";

/**
 * Dedicated assertions for the publication workflow (npm-publication spec):
 * dispatch-only trigger, channel/branch gate present, npm CLI
 * trusted-publishing floor checked, registry locked to the public npmjs
 * registry, the protected npm-publish-stable environment, zero npm-token
 * references, exactly contents: read + id-token: write, and mandatory
 * publication — no continue-on-error, no registry step conditioned on the
 * publish outcome, no `tag` input, and no GitHub-Release creation, upload,
 * or attestation step. Returns the list of violations (prefixed with
 * `relativePath`); exported so the release-tooling tests can exercise
 * mutated copies of the workflow.
 */
export const assertPublishWorkflow = (workflow, relativePath) => {
  const violations = [];

  // Manual dispatch only: no automated (push-event) publication may exist.
  const events = workflow.on ?? {};
  const eventNames = Object.keys(events);
  if (
    eventNames.length !== 1 ||
    events.workflow_dispatch === undefined ||
    events.push !== undefined ||
    events.pull_request !== undefined ||
    events.schedule !== undefined
  ) {
    violations.push("must be triggered by workflow_dispatch only");
  }

  const channelInput = events.workflow_dispatch?.inputs?.channel;
  if (
    JSON.stringify(channelInput?.options ?? null) !==
    JSON.stringify(["snapshot", "rc", "release"])
  ) {
    violations.push(
      "workflow_dispatch channel input must offer exactly snapshot|rc|release",
    );
  }

  // The channel/branch gate must run before any build step.
  const gatePresent = Object.values(workflow.jobs ?? {}).some((job) =>
    (job.steps ?? []).some(
      (step) =>
        typeof step.run === "string" &&
        step.run.includes("release-resolve-context.sh"),
    ),
  );
  if (!gatePresent) {
    violations.push(
      "must resolve the publication context (release-resolve-context.sh) in a step",
    );
  }

  // The GitHub-Release window has exited: no operator `tag` input, and no
  // step may create, upload to, or attest a GitHub Release.
  if (events.workflow_dispatch?.inputs?.tag !== undefined) {
    violations.push("workflow_dispatch must not declare a 'tag' input (npmjs is the only channel)");
  }
  if (JSON.stringify(workflow).includes("inputs.tag")) {
    violations.push("must not reference inputs.tag");
  }
  for (const [jobName, job] of Object.entries(workflow.jobs ?? {})) {
    for (const step of job.steps ?? []) {
      const label = `job ${jobName} step '${step.name ?? "<unnamed>"}'`;
      if (typeof step.uses === "string" && step.uses.includes("actions/attest-build-provenance@")) {
        violations.push(`${label} must not attest GitHub-Release assets (actions/attest-build-provenance)`);
      }
      if (typeof step.run === "string" && /\bgh release\b|publish-github-release/u.test(step.run)) {
        violations.push(`${label} must not create or upload a GitHub Release (gh release / publish-github-release)`);
      }
    }
  }

  // The npm CLI trusted-publishing floor (>= 11.5.1) must be checked before
  // the publish step: older CLIs cannot exchange the GitHub OIDC token.
  const cliFloorPresent = Object.values(workflow.jobs ?? {}).some((job) =>
    (job.steps ?? []).some(
      (step) =>
        typeof step.run === "string" &&
        /supports trusted publishing/u.test(step.run),
    ),
  );
  if (!cliFloorPresent) {
    violations.push(
      "must verify the npm CLI supports trusted publishing before publishing",
    );
  }

  // Registry lockdown: the publication path only ever talks to public npmjs.
  if (workflow.env?.NPM_REGISTRY !== PUBLISH_REGISTRY) {
    violations.push(
      `env.NPM_REGISTRY must be locked to ${PUBLISH_REGISTRY} (got '${workflow.env?.NPM_REGISTRY}')`,
    );
  }

  // Trusted publishing: the publishing job must run inside the protected
  // npm-publish-stable environment (the npmjs Trusted Publisher mapping names it,
  // and it carries the human gate) with exactly the least-privilege grant
  // contents: read + id-token: write (id-token is both the OIDC publish
  // identity and the provenance signer).
  const publishJobs = Object.values(workflow.jobs ?? {}).filter((job) =>
    (job.steps ?? []).some(
      (step) =>
        typeof step.run === "string" &&
        step.run.includes("publish-npm-packages.sh"),
    ),
  );
  if (publishJobs.length !== 1) {
    violations.push("must have exactly one job running publish-npm-packages.sh");
  }
  for (const job of publishJobs) {
    if (job.environment !== "npm-publish-stable") {
      violations.push(
        `the npm publish job must declare environment: npm-publish-stable (got '${job.environment}')`,
      );
    }
    // Mandatory publication: nothing is best-effort, and no step after the
    // publish is conditioned on its outcome (GitHub's default — run only
    // when every previous step succeeded — is the contract).
    const steps = job.steps ?? [];
    const publishIndex = steps.findIndex(
      (step) => typeof step.run === "string" && step.run.includes("publish-npm-packages.sh"),
    );
    if (!(workflow.jobs?.build?.steps ?? []).some((step) =>
      step.run === "node tooling/scripts/check-release-scope.mjs" &&
      step.env?.RELEASE_CHANNEL === "${{ inputs.channel }}" &&
      step.if === undefined && step["continue-on-error"] === undefined,
    )) {
      violations.push("publish job must run the new-scope release gate before publishing");
    }
    if (steps[publishIndex].id !== "publish") {
      violations.push("the npm publish step must carry id: publish (the summary classifies from it)");
    }
    for (const step of Object.values(workflow.jobs ?? {}).flatMap((job) => job.steps ?? [])) {
      if (step["continue-on-error"] !== undefined) {
        violations.push(
          `step '${step.name ?? "<unnamed>"}' must not carry continue-on-error (publication is mandatory)`,
        );
      }
    }
    for (const step of Object.values(workflow.jobs ?? {}).flatMap((job) => job.steps ?? [])) {
      if (typeof step.if === "string" && step.if.includes("steps.publish.outcome")) {
        violations.push(
          `step '${step.name ?? "<unnamed>"}' must not be conditioned on steps.publish.outcome`,
        );
      }
    }
  }
  // Least-privilege permissions, at workflow and job level: exactly
  // contents: read (checkout) and id-token: write (the OIDC identity for npm
  // trusted publishing and the provenance signer).
  const same = (value, expected) => JSON.stringify(value ?? null) === JSON.stringify(expected);
  const jobs = workflow.jobs ?? {};
  if (!same(workflow.permissions, { contents: "read" })) violations.push("workflow permissions must grant only contents: read");
  if (!same(jobs.gate?.permissions, {})) violations.push("gate must have no permissions");
  if (!same(jobs.build?.permissions, { contents: "read" })) violations.push("build must grant only contents: read");
  if (!same(jobs.publish?.permissions, { actions: "read", contents: "read", "id-token": "write" })) violations.push("job publish must grant exactly actions: read, contents: read and id-token: write");
  if (!same(jobs.verify?.permissions, { actions: "read", contents: "read" })) violations.push("verification must not have OIDC permission");
  if (!same(jobs.summary?.permissions, {})) violations.push("summary must have no permissions");
  for (const [name, job] of Object.entries(jobs)) {
    if (name === "publish") continue;
    if (!job.permissions || typeof job.permissions !== "object" || Array.isArray(job.permissions) || job.permissions["id-token"] !== undefined) {
      violations.push(`job ${name} must declare explicit permissions without id-token`);
    }
    if (job.environment !== undefined) {
      violations.push(`job ${name} must not declare a protected environment`);
    }
  }
  if (jobs.build?.needs !== "gate" || jobs.publish?.needs !== "build" || !same(jobs.verify?.needs, ["build", "publish"])) violations.push("publication jobs must depend on gate, build and publish in order");
  const gate = jobs.gate?.steps?.[0];
  if ((jobs.gate?.steps ?? []).length !== 1 || gate?.if !== undefined || gate?.env?.SOURCE_REF !== "${{ github.ref }}" || gate?.env?.RELEASE_CHANNEL !== "${{ inputs.channel }}" || gate?.env?.EVENT_NAME !== "${{ github.event_name }}" || !["workflow_dispatch", "snapshot:refs/heads/develop", "rc:refs/heads/develop", "rc:refs/heads/main", "release:refs/heads/main"].every((item) => String(gate.run).includes(item))) violations.push("gate must enforce the dispatch channel and source ref");
  const output = jobs.build?.outputs ?? {};
  if (output.artifact_id !== "${{ steps.evidence.outputs.artifact-id }}" || output.artifact_digest !== "${{ steps.evidence.outputs.artifact-digest }}" || output.checksums_sha256 !== "${{ steps.checksums.outputs.sha256 }}") violations.push("build must expose immutable artifact ID, digest and checksum digest");
  for (const name of ["publish", "verify"]) {
    const artifact = (jobs[name]?.steps ?? []).find((step) => step.id === "artifact");
    if (artifact?.run !== "bash tooling/scripts/download-release-artifact.sh" || artifact.if !== undefined || artifact.env?.ARTIFACT_ID !== "${{ needs.build.outputs.artifact_id }}" || artifact.env?.EXPECTED_ARTIFACT_DIGEST !== "${{ needs.build.outputs.artifact_digest }}" || artifact.env?.EXPECTED_CHECKSUMS_SHA256 !== "${{ needs.build.outputs.checksums_sha256 }}" || artifact.env?.RELEASE_VERSION !== "${{ needs.build.outputs.version }}") violations.push(`${name} must verify the exact build artifact and checksums`);
  }
  const publishSteps = jobs.publish?.steps ?? [];
  const expectedPublishSteps = ["Checkout immutable publisher scripts", "Set up publication Node.js", "Download and verify build artifact", "Check npm trusted publishing version", "Publish the verified absolute tarball", "Remove verified staging directory"];
  if (!same(publishSteps.map((step) => step.name), expectedPublishSteps)) violations.push("publisher must contain only the reviewed steps in order");
  const checkout = publishSteps[0];
  const sparseFiles = String(checkout?.with?.["sparse-checkout"] ?? "").trim().split(/\s+/u);
  if (!String(checkout?.uses ?? "").startsWith("actions/checkout@") || checkout?.with?.ref !== "${{ github.sha }}" || checkout?.with?.["persist-credentials"] !== false || checkout?.with?.["sparse-checkout-cone-mode"] !== false || !same(sparseFiles, [".nvmrc", "tooling/scripts/download-release-artifact.sh", "tooling/scripts/release-artifact-handoff.mjs", "tooling/scripts/publish-npm-packages.sh", "tooling/scripts/isolated-npm.sh", "tooling/scripts/run-bounded-command.mjs", "tooling/scripts/npm-package-identity.mjs"])) violations.push("publisher must use the immutable sparse checkout");
  for (const step of publishSteps.slice(0, -1)) if (step.if !== undefined) violations.push("publisher prerequisite steps must not be conditional");
  if (publishSteps.findIndex((step) => step.id === "artifact") < 0 || publishSteps.findIndex((step) => step.id === "artifact") >= publishSteps.findIndex((step) => step.id === "publish")) violations.push("artifact verification must precede publication");
  const evidence = (jobs.build?.steps ?? []).find((step) => step.id === "evidence");
  if (!String(evidence?.uses ?? "").startsWith("actions/upload-artifact@") || evidence?.if !== undefined || evidence?.with?.path !== "tooling/artifacts/") violations.push("build must upload the release evidence unconditionally");
  const publication = (jobs.publish?.steps ?? []).find((step) => step.id === "publish");
  const expectedPublication = [
    "set -euo pipefail",
    'bash tooling/scripts/publish-npm-packages.sh --npm-tag "$RELEASE_NPM_TAG" --tarball "$VERIFIED_TARBALL"',
    `echo "completed_at=$(node -p 'Date.now()')" >> "$GITHUB_OUTPUT"`,
  ].join("\n");
  if (publication?.env?.VERIFIED_TARBALL !== "${{ steps.artifact.outputs.tarball }}" || publication?.env?.PASSPORT_PUBLISH_LOCKED !== "1" || publication?.env?.RELEASE_NPM_TAG !== "${{ needs.build.outputs.npm_tag }}" || publication?.run?.trim() !== expectedPublication) violations.push("publication must use the verified tarball in locked mode and record completion time");
  const convergence = (jobs.verify?.steps ?? []).find((step) => step.id === "converge");
  if (jobs.publish?.outputs?.completed_at !== "${{ steps.publish.outputs.completed_at }}" || convergence?.env?.PUBLISH_COMPLETED_AT !== "${{ needs.publish.outputs.completed_at }}") violations.push("convergence must use the publisher completion timestamp");
  if ((jobs.publish?.steps ?? []).some((step) => /pnpm|compact|artifacts:pack/u.test(String(step.run ?? "")) || /^(\.\/|\$\/)/u.test(String(step.uses ?? "")))) violations.push("publisher must not run repository build code");

  // No npm token anywhere: trusted publishing authenticates through the
  // OIDC exchange only, and no secret may override it.
  const workflowText = JSON.stringify(workflow);
  if (/NODE_AUTH_TOKEN|NPM_TOKEN|MIDNIGHTCI|secrets\./u.test(workflowText)) {
    violations.push(
      "must not reference any secret or npm token (trusted publishing uses the OIDC identity only)",
    );
  }

  // Template-injection hygiene (zizmor template-injection): expressions must
  // never be interpolated directly into run: scripts — every value flows
  // through the step's env map and is referenced as "$VAR".
  for (const [jobName, job] of Object.entries(workflow.jobs ?? {})) {
    for (const step of job.steps ?? []) {
      if (typeof step.run === "string" && step.run.includes("${{")) {
        violations.push(
          `job ${jobName} step '${step.name ?? "<unnamed>"}' interpolates \${{ }} inside run: (use env indirection)`,
        );
      }
    }
  }

  return violations.map((violation) => `${relativePath} ${violation}`);
};

const main = () => {
  const workflowDirectory = ".github/workflows";
  for (const fileName of readdirSync(path.join(repoRoot, workflowDirectory))) {
    if (!/\.ya?ml$/u.test(fileName)) {
      continue;
    }
    const relativePath = `${workflowDirectory}/${fileName}`;
    const workflow = readYaml(relativePath);
    assertExternalActionsPinned(workflow, relativePath);
    assertCheckoutsDoNotPersistCredentials(workflow, relativePath);
  }

  const actionsDirectory = ".github/actions";
  for (const actionName of readdirSync(path.join(repoRoot, actionsDirectory))) {
    const relativePath = `${actionsDirectory}/${actionName}/action.yml`;
    const action = readYaml(relativePath);
    for (const step of action.runs?.steps ?? []) {
      const location = `${relativePath} step ${step.name ?? "<unnamed>"}`;
      assertExternalActionPinned(step.uses, location);
      assertCheckoutDoesNotPersistCredentials(step, location);
    }
  }

  const scanPath = ".github/workflows/scan.yaml";
  const scan = readYaml(scanPath);
  assertBranches(scan, "push", scanPath);
  assertBranches(scan, "pull_request", scanPath);
  if (scan.jobs?.scan?.permissions?.["security-events"] !== "write") {
    errors.push(`${scanPath} scan job must grant security-events: write`);
  }
  const scanActionStep = scan.jobs?.scan?.steps?.find(
    (step) =>
      typeof step.uses === "string" &&
      step.uses.startsWith("midnightntwrk/upload-sarif-github-action@"),
  );
  if (scanActionStep?.with?.skip_scorecard_scan !== "true") {
    errors.push(
      `${scanPath} must skip Scorecard because the dedicated workflow owns it`,
    );
  }
  if (scanActionStep?.with?.scorecard_checks !== undefined) {
    errors.push(`${scanPath} must not configure competing Scorecard checks`);
  }

  const scorecardPath = ".github/workflows/scorecard.yml";
  const scorecard = readYaml(scorecardPath);
  const scorecardEvents = scorecard.on ?? {};
  if (!scorecardEvents.push?.branches?.includes("main")) {
    errors.push(`${scorecardPath} must run on pushes to main`);
  }
  if (scorecardEvents.pull_request !== undefined) {
    errors.push(`${scorecardPath} must not publish results from pull requests`);
  }
  if (!scorecardEvents.workflow_dispatch) {
    errors.push(`${scorecardPath} must be manually dispatchable`);
  }
  if (
    !Array.isArray(scorecardEvents.schedule) ||
    scorecardEvents.schedule.length === 0
  ) {
    errors.push(`${scorecardPath} must run on a schedule`);
  }

  const scorecardJob = scorecard.jobs?.analysis;
  if (
    scorecardJob?.permissions?.contents !== "read" ||
    scorecardJob?.permissions?.["id-token"] !== "write" ||
    scorecardJob?.permissions?.["security-events"] !== "write"
  ) {
    errors.push(
      `${scorecardPath} analysis must grant read contents, write id-token, and write security-events`,
    );
  }
  const scorecardStep = scorecardJob?.steps?.find(
    (step) =>
      typeof step.uses === "string" &&
      step.uses.startsWith("ossf/scorecard-action@"),
  );
  if (
    scorecardStep?.with?.results_format !== "sarif" ||
    scorecardStep?.with?.publish_results !== true
  ) {
    errors.push(
      `${scorecardPath} must publish official Scorecard results in SARIF format`,
    );
  }
  const scorecardUploadStep = scorecardJob?.steps?.find(
    (step) =>
      typeof step.uses === "string" &&
      step.uses.startsWith("github/codeql-action/upload-sarif@"),
  );
  if (scorecardUploadStep?.with?.sarif_file !== "results.sarif") {
    errors.push(`${scorecardPath} must upload results.sarif`);
  }

  const dependencyReviewPath = ".github/workflows/dependency-review.yml";
  const dependencyReview = readYaml(dependencyReviewPath);
  assertBranches(dependencyReview, "pull_request", dependencyReviewPath);
  if (
    dependencyReview.jobs?.["dependency-review"]?.if !==
    "github.event.repository.private == false"
  ) {
    errors.push(
      `${dependencyReviewPath} must activate dependency review when the repository is public`,
    );
  }

  const dependencyReviewStep =
    dependencyReview.jobs?.["dependency-review"]?.steps?.find(
      (step) =>
        typeof step.uses === "string" &&
        step.uses.startsWith("actions/dependency-review-action@"),
    );
  if (!dependencyReviewStep) {
    errors.push(`${dependencyReviewPath} must run dependency-review-action`);
  } else {
    if (dependencyReviewStep.with?.["fail-on-severity"] !== "high") {
      errors.push(`${dependencyReviewPath} must fail on high vulnerabilities`);
    }
    if (
      dependencyReviewStep.with?.["fail-on-scopes"] !==
      "runtime, development, unknown"
    ) {
      errors.push(`${dependencyReviewPath} must review every dependency scope`);
    }
  }

  // Publication workflow contract: dispatch-only trigger, branch/channel
  // gate, pinned public npmjs registry, and least-privilege permissions.
  // (Provenance is asserted through the publish-script contract test.)
  const publishPath = ".github/workflows/publish.yml";
  const publish = readYaml(publishPath);
  errors.push(...assertPublishWorkflow(publish, publishPath));

  const dependabotPath = ".github/dependabot.yml";
  const dependabot = readYaml(dependabotPath);
  const updates = Array.isArray(dependabot.updates) ? dependabot.updates : [];
  for (const ecosystem of ["github-actions", "npm"]) {
    const update = updates.find(
      (candidate) =>
        candidate?.["package-ecosystem"] === ecosystem &&
        candidate?.directory === "/",
    );
    if (!update) {
      errors.push(`${dependabotPath} must update root ${ecosystem} dependencies`);
      continue;
    }
    if (!update.schedule?.interval) {
      errors.push(`${dependabotPath} ${ecosystem} updates need a schedule`);
    }
  }

  if (errors.length > 0) {
    for (const error of errors) {
      console.error(`[check-security-workflows] ${error}`);
    }
    process.exit(1);
  }

  console.log(
    "Security workflow contract is valid: branch coverage, Scorecard, dependency review, pinned actions, checkout hygiene, and dispatch-only publication with source gating, isolated OIDC permissions, artifact handoff, locked npm registry and protected environment.",
  );
};

const isMain =
  process.argv[1] &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (isMain) {
  main();
}

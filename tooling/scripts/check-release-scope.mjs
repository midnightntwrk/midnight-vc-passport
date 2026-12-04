import { readFileSync } from "node:fs";

const manifestPath = process.argv[2] ?? "packages/midnight-vc-passport/package.json";
const manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
const dependencies = manifest.dependencies ?? {};
const core = dependencies["@midnightntwrk/credential-compact"];
const channel = process.env.RELEASE_CHANNEL;

if (!["snapshot", "rc", "release"].includes(channel)) {
  throw new Error("RELEASE_CHANNEL must be snapshot, rc, or release");
}

if (manifest.name !== "@midnightntwrk/midnight-vc-passport") {
  throw new Error("Passport package must use the new scope");
}
if (dependencies["@midnight-ntwrk/credential-compact"] ||
    typeof core !== "string" ||
    !/^\d+\.\d+\.\d+(?:-rc[1-9]\d*)?$/.test(core)) {
  throw new Error("An exact new-scope credential-compact stable or RC pin is required");
}
if (channel === "release" && !/^\d+\.\d+\.\d+$/.test(core)) {
  throw new Error("A stable release requires an exact stable credential-compact pin");
}
console.log(`Release scope gate: ${manifest.name}, ${channel}, credential-compact ${core}`);

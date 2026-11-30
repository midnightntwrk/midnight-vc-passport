import { readFileSync } from "node:fs";

const manifestPath = process.argv[2] ?? "packages/midnight-vc-passport/package.json";
const manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
const dependencies = manifest.dependencies ?? {};
const core = dependencies["@midnightntwrk/credential-compact"];

if (manifest.name !== "@midnightntwrk/midnight-vc-passport") {
  throw new Error("Passport package must use the new scope");
}
if (dependencies["@midnight-ntwrk/credential-compact"] ||
    typeof core !== "string" ||
    !/^\d+\.\d+\.\d+(?:-rc[1-9]\d*)?$/.test(core)) {
  throw new Error("An exact new-scope credential-compact stable or RC pin is required");
}
console.log(`Release scope gate: ${manifest.name}, credential-compact ${core}`);

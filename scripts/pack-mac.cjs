// Packs the macOS app and records where its source came from, so a Mac that built it can update itself
// (electron/sourceUpdate.ts). CI builds carry no source, and neither does a machine without a Git remote.
const {execFileSync, spawnSync} = require("node:child_process");

const git = (...args) => execFileSync("git", args, {encoding: "utf8", timeout: 30_000, stdio: ["ignore", "pipe", "ignore"],
  env: {...process.env, GIT_TERMINAL_PROMPT: "0"}}).trim();

const metadata = [];
if (!process.env.CI) {
  try {
    metadata.push("-c.extraMetadata.updateSource=" + git("remote", "get-url", "origin"),
      "-c.extraMetadata.updateCommit=" + git("rev-parse", "HEAD"));
  } catch {
    console.log("No Git remote, so this build cannot update itself.");
  }
}

const result = spawnSync(process.execPath, [require.resolve("electron-builder/cli.js"), "--mac", ...metadata],
  {stdio: "inherit"});
if (result.error) throw result.error;
process.exitCode = result.status ?? 1;

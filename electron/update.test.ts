import test from "node:test";
import assert from "node:assert/strict";
import { UpdateChecker, isNewer } from "./updateCheck";
import { bundlePath, readSource } from "./sourceUpdate";

const commit = "d9a64763f0992e0a86612f1e6c41be1ca37856f2";

test("isNewer compares release tags as versions, not text", () => {
  assert.equal(isNewer("0.5.89", "0.5.88"), true);
  assert.equal(isNewer("v0.5.100", "0.5.99"), true);
  assert.equal(isNewer("0.5.9", "0.5.88"), false);
  assert.equal(isNewer("0.5.88", "0.5.88"), false);
  assert.equal(isNewer("not-a-version", "0.5.88"), false);
});

test("an in-app update reads its source only from a clean HTTPS, SSH or scp URL and a full commit", () => {
  assert.deepEqual(readSource({ updateSource: "https://github.com/krisrmgua/TokenPulse.git", updateCommit: commit }),
    { url: "https://github.com/krisrmgua/TokenPulse.git", commit });
  assert.deepEqual(readSource({ updateSource: "git@github.com:krisrmgua/TokenPulse.git", updateCommit: commit }),
    { url: "git@github.com:krisrmgua/TokenPulse.git", commit });
  assert.equal(readSource({ updateSource: "https://user:secret@github.com/krisrmgua/TokenPulse.git", updateCommit: commit }), null);
  assert.equal(readSource({ updateSource: "https://github.com/krisrmgua/TokenPulse.git", updateCommit: "main" }), null);
  assert.equal(readSource({ updateSource: "https://github.com/krisrmgua/TokenPulse.git" }), null);
  assert.equal(readSource({}), null);
});

test("an in-app update only replaces a real .app bundle", () => {
  assert.equal(bundlePath("/Users/kris/Applications/TokenPulse.app/Contents/MacOS/TokenPulse"),
    "/Users/kris/Applications/TokenPulse.app");
  assert.equal(bundlePath("/Users/kris/git-repos/TokenPulse/node_modules/electron/dist/electron"), null);
});

test("dismissal survives restart and a newer tag brings the banner back", async (t) => {
  let tag = "v0.5.90";
  t.mock.method(globalThis, "fetch", async () => Response.json([{ name: tag }]));
  let saved: string | undefined;
  const start = () => new UpdateChecker("krisrmgua", "TokenPulse", () => "0.5.89", () => {},
    saved, (version) => { saved = version; });
  const first = start();
  await first.check();
  assert.equal(first.snapshot()?.version, "0.5.90");
  first.dismiss();
  assert.equal(first.snapshot(), null);
  const reopened = start();
  await reopened.check();
  assert.equal(reopened.snapshot(), null);
  tag = "v0.5.91";
  await reopened.check();
  assert.equal(reopened.snapshot()?.version, "0.5.91");
});

/**
 * Live smoke tests: real network, soft-skip on 403/429 or any
 * transport failure, so CI stays green when a provider blocks
 * the runner. npm `agentmix` is asserted 404 (strict) and the
 * org repo 404-or-200, so both stay green after the flip.
 * The live git test clones the small public diffgate repo (9
 * commits) read-only and asserts the tool measures it; it never
 * runs repo code and never copies files beyond the log text.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const CLI = join(ROOT, "dist", "cli.js");

async function get(url, t) {
  let res;
  try {
    res = await fetch(url, {
      headers: { "User-Agent": "agentmix/0.1.0" },
      signal: AbortSignal.timeout(20000),
    });
  } catch {
    t.skip("network unavailable");
    return null;
  }
  if (res.status === 403 || res.status === 429) {
    t.skip(`provider returned HTTP ${res.status}`);
    return null;
  }
  return res;
}

test("live: npm package agentmix is 404 (name free)", async (t) => {
  const res = await get("https://registry.npmjs.org/agentmix", t);
  if (!res) return;
  assert.equal(res.status, 404);
});

test("live: org repo agentmix is 404 or 200", async (t) => {
  const res = await get("https://api.github.com/repos/techdevfun/agentmix", t);
  if (!res) return;
  assert.ok(
    res.status === 404 || res.status === 200,
    `unexpected status ${res.status}`,
  );
});

test("live: GitHub still serves the verified Claude trailer commit", async (t) => {
  const res = await get(
    "https://api.github.com/repos/gregochr/cinefilm/commits/65c7b20f6379959b50a69309dcc93cab6dc4db76",
    t,
  );
  if (!res) return;
  assert.equal(res.status, 200);
  const data = await res.json();
  assert.match(data.commit.message, /Co-Authored-By: Claude Opus 5\.5/);
  assert.match(data.commit.message, /noreply@anthropic\.com/);
});

test("live: measure a real public repo (techdevfun/diffgate, read-only clone)", async (t) => {
  const dir = mkdtempSync(join(tmpdir(), "agentmix-live-"));
  try {
    execFileSync(
      "git",
      [
        "clone",
        "-q",
        "--no-checkout",
        "https://github.com/techdevfun/diffgate.git",
        join(dir, "diffgate"),
      ],
      { timeout: 60000 },
    );
  } catch {
    t.skip("git clone unavailable");
    return;
  }
  const r = spawnSync(
    "node",
    [CLI, "measure", join(dir, "diffgate"), "--json"],
    { encoding: "utf8" },
  );
  assert.equal(r.status, 0, r.stderr);
  const m = JSON.parse(r.stdout);
  assert.ok(m.totalCommits >= 9);
  assert.ok(/^[0-9a-f]{40}$/.test(m.head));
  assert.ok(m.agentLineShare >= 0 && m.agentLineShare <= 100);
  assert.ok(["HEALTHY", "STRAINED", "AT-RISK", "UNKNOWN"].includes(m.verdict));
  assert.match(m.shareNote, /lower bound/);
});

/**
 * End-to-end tests: run the built CLI against synthetic git repos
 * (real git commits, real trailers) and the recorded live fixtures.
 * No network here; live behaviour is in live.test.js.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const CLI = join(ROOT, "dist", "cli.js");
const FIX = join(ROOT, "fixtures");

function run(args, cwd) {
  return spawnSync("node", [CLI, ...args], { cwd, encoding: "utf8" });
}

function scratch() {
  return mkdtempSync(join(tmpdir(), "agentmix-e2e-"));
}

function git(cwd, ...args) {
  return execFileSync("git", args, { cwd, encoding: "utf8" });
}

function gitEnv(cwd, env, ...args) {
  return execFileSync("git", args, {
    cwd,
    encoding: "utf8",
    env: { ...process.env, ...env },
  });
}

/** Build a synthetic repo: human commit, agent commit (bot login +
 *  Claude trailer), unknown-bot commit, revert of the agent commit. */
function syntheticRepo() {
  const dir = scratch();
  git(dir, "init", "-q", "-b", "main");
  git(dir, "config", "user.name", "Ada Lovelace");
  git(dir, "config", "user.email", "ada@example.com");
  writeFileSync(join(dir, "a.txt"), "hello\n");
  git(dir, "add", ".");
  git(dir, "commit", "-q", "-m", "feat: human start");
  writeFileSync(join(dir, "b.txt"), "agent\n".repeat(50));
  git(dir, "add", ".");
  git(
    dir,
    "commit",
    "-q",
    "--author=dependabot[bot] <49699333+dependabot[bot]@users.noreply.github.com>",
    "-m",
    "chore: bump foo to 2.0",
  );
  writeFileSync(join(dir, "c.txt"), "claude\n".repeat(30));
  git(dir, "add", ".");
  git(
    dir,
    "commit",
    "-q",
    "-m",
    "feat: widget\n\nCo-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>",
  );
  writeFileSync(join(dir, "d.txt"), "bot\n");
  git(dir, "add", ".");
  git(
    dir,
    "commit",
    "-q",
    "--author=github-actions[bot] <41898282+github-actions[bot]@users.noreply.github.com>",
    "-m",
    "chore: ci snapshot",
  );
  git(dir, "revert", "--no-edit", "HEAD~2");
  return dir;
}

test("e2e: init scaffolds policy + signals, second init refuses", () => {
  const dir = scratch();
  const r = run(["init", dir], dir);
  assert.equal(r.status, 0, r.stderr);
  assert.ok(existsSync(join(dir, "agentmix.json")));
  assert.ok(existsSync(join(dir, "agentmix.signals.json")));
  const policy = JSON.parse(readFileSync(join(dir, "agentmix.json"), "utf8"));
  assert.equal(policy.maxAgentLineShare, 50);
  assert.equal(policy.maxUnreviewedAgentCommits, 10);
  const signals = JSON.parse(
    readFileSync(join(dir, "agentmix.signals.json"), "utf8"),
  );
  assert.ok(signals.patterns.length >= 9);
  const r2 = run(["init", dir], dir);
  assert.equal(r2.status, 2);
  assert.match(r2.stderr, /refusing to overwrite/);
});

test("e2e: measure synthetic repo classifies AGENT/HUMAN/UNKNOWN + revert", () => {
  const dir = syntheticRepo();
  const r = run(["measure", dir, "--json"], dir);
  assert.equal(r.status, 0, r.stderr);
  const m = JSON.parse(r.stdout);
  assert.equal(m.totalCommits, 5);
  assert.equal(m.byClass.AGENT.commits, 2);
  assert.equal(m.byClass.HUMAN.commits, 2);
  assert.equal(m.byClass.UNKNOWN.commits, 1);
  assert.equal(m.revertCommits, 1);
  assert.equal(m.revertsByClass.AGENT, 1);
  assert.match(m.shareNote, /lower bound/);
});

test("e2e: measure text output names the verdict and the lower-bound note", () => {
  const dir = syntheticRepo();
  const r = run(["measure", dir], dir);
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /Detected agent share \(lower bound\)/);
  assert.match(r.stdout, /Verdict: /);
  assert.match(r.stdout, /Top agent signals:/);
});

test("e2e: measure on a non-repo exits 2", () => {
  const dir = scratch();
  const r = run(["measure", dir], dir);
  assert.equal(r.status, 2);
});

test("e2e: check passes on a human-only repo, fails on agent-heavy with strict policy", () => {
  const dir = scratch();
  git(dir, "init", "-q", "-b", "main");
  git(dir, "config", "user.name", "Ada Lovelace");
  git(dir, "config", "user.email", "ada@example.com");
  writeFileSync(join(dir, "a.txt"), "x\n");
  git(dir, "add", ".");
  git(dir, "commit", "-q", "-m", "feat: human only");
  const ok = run(["check", "--path", dir], dir);
  assert.equal(ok.status, 0, ok.stderr);
  assert.match(ok.stdout, /GATE PASS/);

  const strict = join(dir, "strict.json");
  writeFileSync(
    strict,
    JSON.stringify({
      maxAgentLineShare: 0,
      maxUnreviewedAgentCommits: 0,
      since: "90d",
      maxShareDeltaPp: 10,
    }),
  );
  const repo2 = syntheticRepo();
  const fail = run(["check", "--path", repo2, "--policy", strict], dir);
  assert.equal(fail.status, 1);
  assert.match(fail.stdout, /GATE FAIL/);
});

test("e2e: check --measure gates a saved JSON", () => {
  const dir = syntheticRepo();
  const out = run(["measure", dir, "--json"], dir);
  const file = join(dir, "measure.json");
  writeFileSync(file, out.stdout);
  const r = run(["check", "--measure", file], dir);
  assert.equal(r.status, 1);
  assert.match(r.stdout, /GATE FAIL/);
});

test("e2e: diff detects a share jump and passes on no change", () => {
  const dir = syntheticRepo();
  const out = run(["measure", dir, "--json"], dir);
  const baseline = join(dir, "baseline.json");
  writeFileSync(baseline, out.stdout);
  const same = run(
    ["diff", "--baseline", baseline, "--measure", baseline],
    dir,
  );
  assert.equal(same.status, 0, same.stdout);
  assert.match(same.stdout, /DIFF PASS/);

  const grown = JSON.parse(out.stdout);
  grown.agentLineShare = grown.agentLineShare + 25;
  const grownFile = join(dir, "grown.json");
  writeFileSync(grownFile, JSON.stringify(grown));
  const fail = run(
    ["diff", "--baseline", baseline, "--measure", grownFile],
    dir,
  );
  assert.equal(fail.status, 1);
  assert.match(fail.stdout, /DIFF FAIL/);
});

test("e2e: explain topics exit 0; unknown topic exits 2", () => {
  const dir = scratch();
  for (const topic of ["classification", "signals", "limits"]) {
    const r = run(["explain", topic], dir);
    assert.equal(r.status, 0, r.stderr);
    assert.ok(r.stdout.length > 200);
  }
  const bad = run(["explain", "nope"], dir);
  assert.equal(bad.status, 2);
  const none = run(["explain"], dir);
  assert.equal(none.status, 0);
  assert.match(none.stdout, /classification/);
});

test("e2e: golden lighthouse fixture reproduces the live numbers exactly", () => {
  const dir = scratch();
  const r = run(
    [
      "measure",
      "--from-log",
      join(FIX, "lighthouse-gitlog.txt"),
      ".",
      "--json",
    ],
    dir,
  );
  assert.equal(r.status, 0, r.stderr);
  const m = JSON.parse(r.stdout);
  assert.equal(m.totalCommits, 24);
  assert.equal(m.totalLines, 14456);
  assert.equal(m.agentCommitShare, 79.2);
  assert.equal(m.agentLineShare, 93);
  assert.equal(m.byClass.AGENT.commits, 19);
  assert.equal(m.byClass.HUMAN.commits, 5);
  assert.equal(m.byClass.UNKNOWN.commits, 0);
  assert.equal(m.unreviewedAgentCommits, 17);
  assert.equal(m.reviewedAgentCommits, 2);
  assert.equal(m.mergeCommits, 0);
  assert.equal(m.mergeLagMedianHours, null);
  assert.equal(m.verdict, "AT-RISK");
  assert.equal(m.topSignals[0].agent, "claude");
  assert.equal(m.topSignals[0].commits, 19);
});

test("e2e: golden diffgate fixture is all-HUMAN, HEALTHY", () => {
  const dir = scratch();
  const r = run(
    ["measure", "--from-log", join(FIX, "diffgate-gitlog.txt"), ".", "--json"],
    dir,
  );
  assert.equal(r.status, 0, r.stderr);
  const m = JSON.parse(r.stdout);
  assert.equal(m.totalCommits, 9);
  assert.equal(m.totalLines, 4111);
  assert.equal(m.agentCommitShare, 0);
  assert.equal(m.agentLineShare, 0);
  assert.equal(m.byClass.HUMAN.commits, 9);
  assert.equal(m.verdict, "HEALTHY");
  assert.equal(m.head, "29196c8c771c7002c3409ef60361ed4a42963d7d");
});

test("e2e: --since filters old commits out of the window", () => {
  const dir = scratch();
  git(dir, "init", "-q", "-b", "main");
  git(dir, "config", "user.name", "Ada Lovelace");
  git(dir, "config", "user.email", "ada@example.com");
  writeFileSync(join(dir, "old.txt"), "old\n");
  git(dir, "add", ".");
  // --date sets the author date only; git log --since filters on the
  // committer date, so set both for a genuinely old commit.
  gitEnv(
    dir,
    { GIT_COMMITTER_DATE: "2020-01-01T10:00:00" },
    "commit",
    "-q",
    "--date=2020-01-01T10:00:00",
    "-m",
    "feat: old commit",
  );
  writeFileSync(join(dir, "new.txt"), "new\n");
  git(dir, "add", ".");
  git(dir, "commit", "-q", "-m", "feat: new commit");
  const r = run(["measure", dir, "--since", "2026-01-01", "--json"], dir);
  assert.equal(r.status, 0, r.stderr);
  const m = JSON.parse(r.stdout);
  assert.equal(m.totalCommits, 1);
});

test("e2e: --help exits 0, unknown command exits 2", () => {
  const dir = scratch();
  assert.equal(run(["--help"], dir).status, 0);
  assert.equal(run(["measure", "--help"], dir).status, 0);
  assert.equal(run(["frobnicate"], dir).status, 2);
});

test("e2e: init + measure + check full flow in a scratch dir", () => {
  const dir = syntheticRepo();
  assert.equal(run(["init", dir], dir).status, 0);
  const m = run(["measure", dir, "--json"], dir);
  assert.equal(m.status, 0, m.stderr);
  writeFileSync(join(dir, "measure.json"), m.stdout);
  const c = run(["check", "--measure", join(dir, "measure.json")], dir);
  assert.equal(c.status, 1);
  assert.match(c.stdout, /GATE FAIL/);
});

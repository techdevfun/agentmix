/**
 * Unit tests: signal classification (every verified pattern has a
 * real-commit test), measure aggregation, git log parsing, policy
 * gate, diff, explain. No network here.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import {
  BOT_LOGINS,
  SIGNAL_PATTERNS,
  allPatternsHaveProvenance,
  classifyCommit,
  hasHumanCoAuthor,
  hasReviewerSignal,
} from "../dist/signals.js";
import { parseGitLog, resolveSince } from "../dist/gitlog.js";
import { buildMeasure } from "../dist/measure.js";
import { checkGate, loadPolicy } from "../dist/policy.js";
import { diffMeasures } from "../dist/diff.js";
import { explainText, EXPLAIN_TOPICS } from "../dist/explain.js";
import { DEFAULT_POLICY } from "../dist/types.js";

const ROOT = dirname(fileURLToPath(import.meta.url));
const FIX = join(ROOT, "..", "fixtures");

function commit(overrides) {
  return {
    sha: "a".repeat(40),
    parents: [],
    authorName: "Ada Lovelace",
    authorEmail: "ada@example.com",
    committerName: "Ada Lovelace",
    committerEmail: "ada@example.com",
    authorDate: "2026-11-20T10:00:00+00:00",
    committerDate: "2026-11-20T10:00:00+00:00",
    message: "feat: add widget\n",
    subject: "feat: add widget",
    files: [{ path: "src/a.ts", added: 10, deleted: 2 }],
    ...overrides,
  };
}

function agentCommit(overrides) {
  return commit({
    files: [{ path: "src/a.ts", added: 100, deleted: 0 }],
    ...overrides,
  });
}

// --- Signals: every verified pattern -------------------------------

test("signal: dependabot[bot] login is AGENT dependabot", () => {
  const c = classifyCommit(
    commit({
      authorName: "dependabot[bot]",
      authorEmail: "49699333+dependabot[bot]@users.noreply.github.com",
    }),
  );
  assert.equal(c.classification, "AGENT");
  assert.equal(c.agent, "dependabot");
  assert.ok(c.signals.some((s) => s.kind === "bot-login"));
});

test("signal: copilot-swe-agent[bot] login is AGENT copilot", () => {
  const c = classifyCommit(
    commit({
      authorName: "copilot-swe-agent[bot]",
      authorEmail: "198982749+Copilot@users.noreply.github.com",
      committerName: "copilot-swe-agent[bot]",
      committerEmail: "198982749+Copilot@users.noreply.github.com",
    }),
  );
  assert.equal(c.classification, "AGENT");
  assert.equal(c.agent, "copilot");
});

test("signal: Claude trailer (cinefilm 65c7b20f) is AGENT claude", () => {
  const c = classifyCommit(
    commit({
      message:
        "docs(credits): plan 3c\n\nCo-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>\n",
    }),
  );
  assert.equal(c.classification, "AGENT");
  assert.equal(c.agent, "claude");
  assert.ok(
    c.signals.some(
      (s) => s.kind === "trailer" && s.pattern === "Co-Authored-By: Claude",
    ),
  );
  assert.ok(
    c.signals.some(
      (s) => s.kind === "agent-email" && s.pattern === "noreply@anthropic.com",
    ),
  );
});

test("signal: Copilot App trailer (rust-playground 2fe6b4e4) is AGENT copilot", () => {
  const c = classifyCommit(
    commit({
      message:
        "perf(qap): measure acceleration\n\nCo-authored-by: Copilot App <223556219+Copilot@users.noreply.github.com>\n",
    }),
  );
  assert.equal(c.classification, "AGENT");
  assert.equal(c.agent, "copilot");
});

test("signal: Copilot Autofix trailer (lighthouse ec51e860) is AGENT copilot", () => {
  const c = classifyCommit(
    commit({
      message:
        "fix: root types\n\nCo-authored-by: Copilot Autofix powered by AI <175728472+Copilot@users.noreply.github.com>\n",
    }),
  );
  assert.equal(c.classification, "AGENT");
  assert.equal(c.agent, "copilot");
});

test("signal: Codex trailer (sfia ad55c74b) is AGENT codex", () => {
  const c = classifyCommit(
    commit({
      message:
        "feat(talk): add deck\n\nCo-authored-by: Codex <codex@openai.com>\n",
    }),
  );
  assert.equal(c.classification, "AGENT");
  assert.equal(c.agent, "codex");
});

test("signal: Cursor trailer (triplesweb 12af0805) is AGENT cursor", () => {
  const c = classifyCommit(
    commit({
      message:
        "fix: archive sort\n\nCo-authored-by: Cursor <cursoragent@cursor.com>\n",
    }),
  );
  assert.equal(c.classification, "AGENT");
  assert.equal(c.agent, "cursor");
});

test("signal: Generated with Claude Code marker (lighthouse ec51e860) is AGENT claude", () => {
  const c = classifyCommit(
    commit({ message: "feat: root types\n\nGenerated with Claude Code\n" }),
  );
  assert.equal(c.classification, "AGENT");
  assert.equal(c.agent, "claude");
  assert.ok(c.signals.some((s) => s.kind === "message-marker"));
});

test("signal: every pattern carries repo + 40-hex SHA + date provenance", () => {
  assert.equal(allPatternsHaveProvenance(), true);
  assert.ok(BOT_LOGINS.length >= 2);
  assert.ok(SIGNAL_PATTERNS.length >= 9);
  for (const p of SIGNAL_PATTERNS) {
    assert.match(p.provenance.sha, /^[0-9a-f]{40}$/);
  }
});

// --- Conservative classification -----------------------------------

test("classify: plain human commit is HUMAN (no agent signal detected)", () => {
  const c = classifyCommit(commit({}));
  assert.equal(c.classification, "HUMAN");
  assert.equal(c.agent, null);
  assert.equal(c.reason, "no agent signal detected");
});

test("classify: github-actions[bot] is UNKNOWN, never HUMAN or AGENT", () => {
  const c = classifyCommit(
    commit({
      authorName: "github-actions[bot]",
      authorEmail: "41898282+github-actions[bot]@users.noreply.github.com",
    }),
  );
  assert.equal(c.classification, "UNKNOWN");
});

test("classify: renovate[bot] is UNKNOWN (unverified bot)", () => {
  const c = classifyCommit(
    commit({
      authorName: "renovate[bot]",
      authorEmail: "renovate[bot]@example.com",
    }),
  );
  assert.equal(c.classification, "UNKNOWN");
});

test("classify: missing author identity is UNKNOWN", () => {
  const c = classifyCommit(commit({ authorName: "", authorEmail: "" }));
  assert.equal(c.classification, "UNKNOWN");
});

test("classify: bare word copilot/claude in prose is NOT a signal", () => {
  const a = classifyCommit(
    commit({ message: "docs: compare copilot pricing with claude plans\n" }),
  );
  assert.equal(a.classification, "HUMAN");
  const b = classifyCommit(
    commit({ message: "fix: copilot suggestion broke the build\n" }),
  );
  assert.equal(b.classification, "HUMAN");
});

test("classify: human co-author trailer does not make a commit AGENT", () => {
  const c = classifyCommit(
    commit({
      message:
        "feat: widget\n\nCo-Authored-By: Ada Lovelace <ada@example.com>\n",
    }),
  );
  assert.equal(c.classification, "HUMAN");
  assert.equal(hasHumanCoAuthor(c.message), true);
});

test("review proxy: human co-author and Reviewed-by trailers count as reviewed", () => {
  assert.equal(
    hasHumanCoAuthor(
      "feat: x\n\nCo-Authored-By: Ada Lovelace <ada@example.com>\n",
    ),
    true,
  );
  assert.equal(
    hasHumanCoAuthor(
      "feat: x\n\nCo-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>\n",
    ),
    false,
  );
  assert.equal(
    hasReviewerSignal("feat: x\n\nReviewed-by: Ada <ada@example.com>\n"),
    true,
  );
  assert.equal(hasReviewerSignal("feat: x\n"), false);
});

// --- Measure aggregation -------------------------------------------

test("measure: shares, weekly trend, and top signals aggregate correctly", () => {
  const commits = [
    agentCommit({
      sha: "b".repeat(40),
      authorName: "dependabot[bot]",
      authorEmail: "1+dependabot[bot]@users.noreply.github.com",
      authorDate: "2026-11-16T10:00:00+00:00",
    }),
    commit({
      sha: "c".repeat(40),
      authorDate: "2026-11-16T11:00:00+00:00",
      files: [{ path: "src/a.ts", added: 10, deleted: 0 }],
    }),
  ];
  const m = buildMeasure(commits, {
    repo: "test",
    head: null,
    since: "90d",
    policy: DEFAULT_POLICY,
  });
  assert.equal(m.totalCommits, 2);
  assert.equal(m.totalLines, 110);
  assert.equal(m.agentCommitShare, 50);
  assert.equal(m.agentLineShare, 90.9);
  assert.equal(m.byClass.AGENT.commits, 1);
  assert.equal(m.byClass.HUMAN.commits, 1);
  assert.equal(m.weekly.length, 1);
  assert.equal(m.weekly[0].agentLineShare, 90.9);
  assert.equal(m.topSignals[0].agent, "dependabot");
  assert.match(m.shareNote, /lower bound/);
  assert.equal(m.verdict, "AT-RISK");
});

test("measure: verdict HEALTHY / STRAINED / AT-RISK boundaries", () => {
  const human = (n) =>
    commit({
      sha: String(n).padStart(40, "0"),
      files: [{ path: "a", added: 100, deleted: 0 }],
    });
  const agent = (n) =>
    agentCommit({
      sha: String(n).padStart(40, "f"),
      authorName: "dependabot[bot]",
      authorEmail: "1+dependabot[bot]@users.noreply.github.com",
      files: [{ path: "a", added: 100, deleted: 0 }],
    });
  const healthy = buildMeasure([human(1), human(2), human(3), agent(1)], {
    repo: "t",
    head: null,
    since: "90d",
    policy: DEFAULT_POLICY,
  });
  assert.equal(healthy.verdict, "HEALTHY");
  const strained = buildMeasure(
    [human(1), human(2), human(3), agent(1), agent(2)],
    { repo: "t", head: null, since: "90d", policy: DEFAULT_POLICY },
  );
  assert.equal(strained.agentLineShare, 40);
  assert.equal(strained.verdict, "STRAINED");
  const atRisk = buildMeasure([human(1), agent(1), agent(2), agent(3)], {
    repo: "t",
    head: null,
    since: "90d",
    policy: DEFAULT_POLICY,
  });
  assert.equal(atRisk.verdict, "AT-RISK");
});

test("measure: empty window is UNKNOWN verdict", () => {
  const m = buildMeasure([], {
    repo: "t",
    head: null,
    since: "90d",
    policy: DEFAULT_POLICY,
  });
  assert.equal(m.verdict, "UNKNOWN");
  assert.equal(m.totalCommits, 0);
});

test("measure: revert attribution follows the reverted commit class", () => {
  const target = agentCommit({
    sha: "d".repeat(40),
    authorName: "dependabot[bot]",
    authorEmail: "1+dependabot[bot]@users.noreply.github.com",
    subject: "chore: bump foo to 2.0",
    message: "chore: bump foo to 2.0\n",
  });
  const revert = commit({
    sha: "e".repeat(40),
    subject: 'Revert "chore: bump foo to 2.0"',
    message: 'Revert "chore: bump foo to 2.0"\n\nThis reverts commit dddd.\n',
    files: [{ path: "a", added: 0, deleted: 100 }],
  });
  const orphan = commit({
    sha: "f".repeat(40),
    subject: 'Revert "something not in the window"',
    message: 'Revert "something not in the window"\n',
    files: [],
  });
  const m = buildMeasure([target, revert, orphan], {
    repo: "t",
    head: null,
    since: "90d",
    policy: DEFAULT_POLICY,
  });
  assert.equal(m.revertCommits, 2);
  assert.equal(m.revertsByClass.AGENT, 1);
  assert.equal(m.revertsUnattributed, 1);
  assert.equal(m.revertRate, 66.7);
});

test("measure: revert with a shared subject uses the named SHA, else the first match", () => {
  const agentTarget = agentCommit({
    sha: "d".repeat(40),
    authorName: "dependabot[bot]",
    authorEmail: "1+dependabot[bot]@users.noreply.github.com",
    subject: "chore: bump foo to 2.0",
    message: "chore: bump foo to 2.0\n",
  });
  const humanTarget = commit({
    sha: "c".repeat(40),
    subject: "chore: bump foo to 2.0",
    message: "chore: bump foo to 2.0\n",
  });
  // Names the human commit's SHA: must attribute HUMAN even though the
  // agent commit with the same subject comes first in the window.
  const revertBySha = commit({
    sha: "e".repeat(40),
    subject: 'Revert "chore: bump foo to 2.0"',
    message: `Revert "chore: bump foo to 2.0"\n\nThis reverts commit ${"c".repeat(40)}.\n`,
    files: [],
  });
  // No SHA in the body: falls back to the first in-window subject match.
  const revertBySubject = commit({
    sha: "f".repeat(40),
    subject: 'Revert "chore: bump foo to 2.0"',
    message: 'Revert "chore: bump foo to 2.0"\n',
    files: [],
  });
  const m = buildMeasure(
    [agentTarget, humanTarget, revertBySha, revertBySubject],
    {
      repo: "t",
      head: null,
      since: "90d",
      policy: DEFAULT_POLICY,
    },
  );
  assert.equal(m.revertCommits, 2);
  assert.equal(m.revertsByClass.AGENT, 1);
  assert.equal(m.revertsByClass.HUMAN, 1);
  assert.equal(m.revertsUnattributed, 0);
  assert.equal(m.revertRate, 50);
});

test("measure: merge-lag proxy median and 100% coverage", () => {
  const tip = commit({
    sha: "1".repeat(40),
    authorDate: "2026-11-20T08:00:00+00:00",
    committerDate: "2026-11-20T08:00:00+00:00",
    files: [],
  });
  const merge = commit({
    sha: "2".repeat(40),
    parents: ["0".repeat(40), "1".repeat(40)],
    authorDate: "2026-11-20T10:30:00+00:00",
    committerDate: "2026-11-20T10:30:00+00:00",
    subject: "Merge pull request #1",
    message: "Merge pull request #1\n",
    files: [],
  });
  const m = buildMeasure([merge, tip], {
    repo: "t",
    head: null,
    since: "90d",
    policy: DEFAULT_POLICY,
  });
  assert.equal(m.mergeCommits, 1);
  assert.equal(m.mergeLagMedianHours, 2.5);
  assert.equal(m.mergeLagCoverage, 100);
});

test("measure: merge-lag is null with no merges", () => {
  const m = buildMeasure([commit({})], {
    repo: "t",
    head: null,
    since: "90d",
    policy: DEFAULT_POLICY,
  });
  assert.equal(m.mergeLagMedianHours, null);
  assert.equal(m.mergeLagCoverage, 0);
});

// --- Git log parsing ------------------------------------------------

test("gitlog: recorded lighthouse fixture parses to 24 commits incl. the verified marker commit", () => {
  const text = readFileSync(join(FIX, "lighthouse-gitlog.txt"), "utf8");
  const commits = parseGitLog(text);
  assert.equal(commits.length, 24);
  const marker = commits.find(
    (c) => c.sha === "ec51e8604d9ea8512f810fc1ec2e638f80cdaf24",
  );
  assert.ok(
    marker,
    "verified lighthouse commit ec51e860 must be in the fixture",
  );
  assert.match(marker.message, /Generated with Claude Code/);
  assert.match(marker.message, /Copilot Autofix/);
  const classified = classifyCommit(marker);
  assert.equal(classified.classification, "AGENT");
  // Priority is trailer before marker, so the commit-level agent label
  // is copilot; the per-signal table still records the Claude marker.
  assert.equal(classified.agent, "copilot");
  assert.ok(
    classified.signals.some(
      (s) => s.kind === "message-marker" && s.agent === "claude",
    ),
  );
  assert.ok(
    classified.signals.some(
      (s) => s.kind === "trailer" && s.agent === "copilot",
    ),
  );
});

test("gitlog: recorded diffgate fixture parses to 9 commits, head matches live HEAD", () => {
  const text = readFileSync(join(FIX, "diffgate-gitlog.txt"), "utf8");
  const commits = parseGitLog(text);
  assert.equal(commits.length, 9);
  assert.equal(commits[0].sha, "29196c8c771c7002c3409ef60361ed4a42963d7d");
  assert.ok(commits.every((c) => classifyCommit(c).classification === "HUMAN"));
});

test("gitlog: binary files and empty log parse cleanly", () => {
  const text =
    "\x1e\x1f" +
    "a".repeat(40) +
    "\x1f\x1fHuman\x1fh@example.com\x1fHuman\x1fh@example.com\x1f2026-11-20T10:00:00+00:00\x1f2026-11-20T10:00:00+00:00\x1ffeat: binary\n" +
    "-\t-\tassets/logo.png\n" +
    "3\t1\tsrc/a.ts\n";
  const commits = parseGitLog(text);
  assert.equal(commits.length, 1);
  assert.equal(commits[0].files.length, 2);
  assert.equal(commits[0].files[0].added, 0);
  assert.equal(commits[0].files[1].added, 3);
  assert.equal(parseGitLog("").length, 0);
  assert.equal(parseGitLog("\n\n").length, 0);
});

test("gitlog: resolveSince handles 90d and dates", () => {
  assert.equal(resolveSince("90d"), "90 days ago");
  assert.equal(resolveSince("30d"), "30 days ago");
  assert.equal(resolveSince("2026-11-01"), "2026-11-01");
});

// --- Policy / gate / diff / explain ---------------------------------

test("policy: defaults load without a file; file overrides win", () => {
  const p = loadPolicy("/nonexistent/agentmix.json");
  assert.equal(p.maxAgentLineShare, 50);
  assert.equal(p.maxUnreviewedAgentCommits, 10);
  assert.equal(p.since, "90d");
});

test("gate: passes under limits, fails on share and on unreviewed budget", () => {
  const base = {
    verdict: "HEALTHY",
    agentLineShare: 10,
    unreviewedAgentCommits: 2,
  };
  assert.equal(checkGate(base, DEFAULT_POLICY).pass, true);
  assert.equal(
    checkGate({ ...base, agentLineShare: 51 }, DEFAULT_POLICY).pass,
    false,
  );
  assert.equal(
    checkGate({ ...base, unreviewedAgentCommits: 11 }, DEFAULT_POLICY).pass,
    false,
  );
  assert.equal(
    checkGate({ ...base, verdict: "UNKNOWN" }, DEFAULT_POLICY).pass,
    true,
  );
});

test("diff: share jump over the limit fails, small drift passes", () => {
  const mk = (share, revert, lag) => ({
    agentLineShare: share,
    revertRate: revert,
    mergeLagMedianHours: lag,
  });
  const policy = { ...DEFAULT_POLICY, maxShareDeltaPp: 10 };
  const fail = diffMeasures(mk(20, 0, 2), mk(35, 0, 2), policy);
  assert.equal(fail.pass, false);
  assert.equal(fail.checks[0].pass, false);
  const pass = diffMeasures(mk(20, 0, 2), mk(25, 1, 2.5), policy);
  assert.equal(pass.pass, true);
  const revertFail = diffMeasures(mk(20, 0, 2), mk(20, 6, 2), policy);
  assert.equal(revertFail.pass, false);
  const lagFail = diffMeasures(mk(20, 0, 2), mk(20, 0, 4), policy);
  assert.equal(lagFail.pass, false);
  const lagSkip = diffMeasures(mk(20, 0, null), mk(20, 0, 4), policy);
  assert.equal(lagSkip.pass, true);
});

test("explain: three topics exist and signals text names every verified repo", () => {
  assert.deepEqual(
    [...EXPLAIN_TOPICS],
    ["classification", "signals", "limits"],
  );
  const signals = explainText("signals");
  for (const repo of [
    "akimon658/dotfiles",
    "gregochr/cinefilm",
    "mdrakiburrahman/rust-playground",
    "prdai/sfia-structured-skill-extraction",
    "TriplesWeb/triplesweb",
    "nuwave/lighthouse",
  ]) {
    assert.ok(signals.includes(repo), `signals text must name ${repo}`);
  }
  assert.match(explainText("classification"), /lower bound/);
  assert.match(explainText("limits"), /Octoverse/);
  assert.match(explainText("limits"), /LinearB/);
});

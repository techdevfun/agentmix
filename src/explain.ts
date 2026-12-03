/**
 * `agentmix explain [classification|signals|limits]`
 * Plain-language rules, the full verified signal table, and an honest
 * list of what the tool cannot see.
 */
import { INDUSTRY_FACTS } from "./data.js";
import { BOT_LOGINS, SIGNAL_PATTERNS } from "./signals.js";

export const EXPLAIN_TOPICS = ["classification", "signals", "limits"] as const;
export type ExplainTopic = (typeof EXPLAIN_TOPICS)[number];

const CLASSIFICATION = `Classification rules (conservative by design)
=============================================

AGENT: the commit matches at least one verified agent signal
  (bot login, agent email, co-author trailer, or message marker).
  Every signal in the table was verified against a real commit on
  GitHub; see \`agentmix explain signals\` for repo + SHA + date.
  Priority when several signals match: bot login, then agent email,
  then trailer, then message marker. All matched signals are listed
  in the JSON output; the agent name shown is the first match.

HUMAN: no agent signal matched and the author is not a bot account.
  Read this as "no agent signal detected", NOT as proof that no AI
  was involved. A developer using an AI-assisted editor with no
  trailer, no agent login, and no marker is classified HUMAN.

UNKNOWN: the commit cannot be classified honestly. Two cases:
  - the author identity is missing from the git log record, or
  - the author is a bot account (name ends in [bot]) that is NOT in
    the verified signal table (for example github-actions[bot]).
  Unknown bots are never called HUMAN and never called AGENT.

Everything the tool reports about agents is a DETECTED share
(lower bound): an agent that leaves no verified signal is missed,
so the true agent share is at least as high as the number shown.
Never read the output as "X% of your code was written by AI" as a
fact; the honest reading is "at least X% of merged lines carry a
verified agent signal".
`;

function signalsText(): string {
  const lines: string[] = [];
  lines.push("Verified agent signals (evidence: repo + SHA + date)");
  lines.push("=====================================================");
  lines.push("");
  lines.push("Bot logins (author name or noreply email form):");
  for (const b of BOT_LOGINS) {
    lines.push(`  ${b.login} -> agent ${b.agent}`);
    lines.push(
      `    evidence: ${b.provenance.repo} ${b.provenance.sha} (${b.provenance.date})`,
    );
    lines.push(`    ${b.provenance.note}`);
  }
  lines.push("");
  lines.push("Trailer / email / message patterns:");
  for (const p of SIGNAL_PATTERNS) {
    lines.push(`  [${p.kind}] ${p.pattern} -> agent ${p.agent}`);
    lines.push(
      `    evidence: ${p.provenance.repo} ${p.provenance.sha} (${p.provenance.date})`,
    );
    lines.push(`    ${p.provenance.note}`);
  }
  lines.push("");
  lines.push("NOT signals (checked, deliberately excluded):");
  lines.push("  github-actions[bot] - CI automation, not agent-authored code.");
  lines.push(
    "  renovate[bot] - dependency automation, no verified agent commit in scope.",
  );
  lines.push(
    '  A bare word like "copilot" or "claude" in prose - only the forms above count.',
  );
  lines.push("");
  lines.push("To add a pattern, verify a real commit first and record its");
  lines.push(
    "repo + SHA + date. Unverified patterns are dropped, never guessed.",
  );
  return lines.join("\n");
}

const LIMITS = `What agentmix cannot measure (read before acting on a number)
============================================================

- Review reality: git history has no review timestamps, no reviewer
  identity, and no approval state. "Unreviewed agent commits" only
  means no human co-author trailer and no Reviewed-by trailer was
  found in the commit message. A reviewed commit without those
  trailers counts as unreviewed; a rubber-stamped trailer counts
  as reviewed. The CI gate never uses merge-lag for this reason.
- Agents that leave no trace: an agent used through an editor with
  no trailer, no agent login, and no marker is invisible to this
  tool. That is why every agent number is a lower bound.
- Squash merges and rebases: squashing collapses branch history, so
  per-author signals on the branch disappear into one merge commit.
  Repos that squash-merge everything will under-report agent share.
- Merge-lag is a proxy: the median hours from a branch tip commit to
  its merge commit, with coverage reported. Rebase, fast-forward, and
  squash merges distort it. It uses author dates (not committer
  dates), so a rebase that rewrites dates can shift it. It is
  reported, never gated on.
- Dependabot is dependency automation, counted under agent
  "dependabot" and shown separately in the signal breakdown. It is
  not a coding agent; subtract it if you want coding agents only.
- One repo, one window: the tool measures the repo and --since window
  you give it. It says nothing about other repos, other windows, or
  the industry. For industry context, the numbers below are cited
  with source and date and are never verdict inputs:

${INDUSTRY_FACTS.map((f) => `- ${f.claim}\n  Source: ${f.source} (${f.date}). ${f.caveat}`).join("\n")}
`;

export function explainText(topic: ExplainTopic): string {
  if (topic === "classification") return CLASSIFICATION;
  if (topic === "signals") return signalsText();
  return LIMITS;
}

export function listTopics(): string {
  return `Explain topics: ${EXPLAIN_TOPICS.join(", ")}\n\nUsage: agentmix explain [classification|signals|limits] [--json]`;
}

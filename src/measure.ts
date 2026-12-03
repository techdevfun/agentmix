/**
 * Aggregation: turn classified commits into the measure result.
 * All agent numbers are detected shares (lower bound) - see types.ts.
 */
import {
  classifyCommit,
  hasHumanCoAuthor,
  hasReviewerSignal,
} from "./signals.js";
import type {
  ClassifiedCommit,
  Commit,
  CommitClass,
  MeasureResult,
  Policy,
  Verdict,
  WeekBucket,
} from "./types.js";
import { SHARE_NOTE, VERSION } from "./types.js";

function linesOf(c: Commit): number {
  return c.files.reduce((n, f) => n + f.added + f.deleted, 0);
}

function addedOf(c: Commit): number {
  return c.files.reduce((n, f) => n + f.added, 0);
}

function deletedOf(c: Commit): number {
  return c.files.reduce((n, f) => n + f.deleted, 0);
}

function weekKey(isoDate: string): string {
  const d = new Date(isoDate);
  if (Number.isNaN(d.getTime())) return "unknown";
  // Monday-start ISO week bucket, labelled by the Monday date.
  const day = (d.getUTCDay() + 6) % 7;
  const monday = new Date(
    Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - day),
  );
  return monday.toISOString().slice(0, 10);
}

function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) return sorted[mid] ?? 0;
  return ((sorted[mid - 1] ?? 0) + (sorted[mid] ?? 0)) / 2;
}

export function buildMeasure(
  commits: Commit[],
  opts: { repo: string; head: string | null; since: string; policy: Policy },
): MeasureResult {
  const classified: ClassifiedCommit[] = commits.map(classifyCommit);
  const byClass: MeasureResult["byClass"] = {
    AGENT: { commits: 0, lines: 0, added: 0, deleted: 0 },
    HUMAN: { commits: 0, lines: 0, added: 0, deleted: 0 },
    UNKNOWN: { commits: 0, lines: 0, added: 0, deleted: 0 },
  };
  let totalLines = 0;
  let totalAdded = 0;
  let totalDeleted = 0;
  const weeks = new Map<string, WeekBucket>();
  const signalCounts = new Map<
    string,
    { agent: string; kind: string; pattern: string; commits: number }
  >();
  // Revert targets by subject: several commits can share one subject,
  // so keep every match instead of letting a later one overwrite the
  // earlier (a plain Map keyed by subject loses all but the last).
  const bySubject = new Map<string, ClassifiedCommit[]>();
  for (const c of classified) {
    const matches = bySubject.get(c.subject) ?? [];
    matches.push(c);
    bySubject.set(c.subject, matches);
  }

  let revertCommits = 0;
  const revertsByClass: Record<CommitClass, number> = {
    AGENT: 0,
    HUMAN: 0,
    UNKNOWN: 0,
  };
  let revertsUnattributed = 0;
  let mergeCommits = 0;
  let reviewedAgent = 0;
  let unreviewedAgent = 0;

  const bySha = new Map<string, ClassifiedCommit>();
  for (const c of classified) bySha.set(c.sha, c);
  const mergeLags: number[] = [];
  let mergesResolvable = 0;

  for (const c of classified) {
    const lines = linesOf(c);
    const added = addedOf(c);
    const deleted = deletedOf(c);
    byClass[c.classification].commits += 1;
    byClass[c.classification].lines += lines;
    byClass[c.classification].added += added;
    byClass[c.classification].deleted += deleted;
    totalLines += lines;
    totalAdded += added;
    totalDeleted += deleted;

    const week = weekKey(c.authorDate);
    let bucket = weeks.get(week);
    if (!bucket) {
      bucket = {
        week,
        commits: 0,
        agentCommits: 0,
        lines: 0,
        agentLines: 0,
        agentLineShare: 0,
      };
      weeks.set(week, bucket);
    }
    bucket.commits += 1;
    bucket.lines += lines;
    if (c.classification === "AGENT") {
      bucket.agentCommits += 1;
      bucket.agentLines += lines;
      for (const s of c.signals) {
        const key = `${s.agent}|${s.kind}|${s.pattern}`;
        const entry = signalCounts.get(key) ?? {
          agent: s.agent,
          kind: s.kind,
          pattern: s.pattern,
          commits: 0,
        };
        entry.commits += 1;
        signalCounts.set(key, entry);
      }
      if (hasHumanCoAuthor(c.message) || hasReviewerSignal(c.message)) {
        reviewedAgent += 1;
      } else {
        unreviewedAgent += 1;
      }
    }

    // Revert attribution: match Revert "<subject>" to a commit in-window.
    // Prefer the SHA named in the revert body ("This reverts commit <sha>."),
    // which is unambiguous; fall back to the subject, taking the first
    // in-window match when several commits share that subject.
    const revertMatch = /^Revert\s+"([^"]+)"/i.exec(c.subject);
    if (revertMatch) {
      revertCommits += 1;
      let target: ClassifiedCommit | undefined;
      const shaMatch = /This reverts commit ([0-9a-f]{7,40})/i.exec(c.message);
      if (shaMatch) {
        const prefix = (shaMatch[1] as string).toLowerCase();
        for (const cand of bySha.values()) {
          if (cand.sha.toLowerCase().startsWith(prefix)) {
            target = cand;
            break;
          }
        }
      }
      if (!target) {
        target = bySubject.get(revertMatch[1] as string)?.[0];
      }
      if (target) revertsByClass[target.classification] += 1;
      else revertsUnattributed += 1;
    }

    // Merge-lag proxy: merge commit date minus second-parent (branch tip) date.
    if (c.parents.length >= 2) {
      mergeCommits += 1;
      const secondParent = c.parents[1] as string;
      const tip = bySha.get(secondParent);
      if (tip) {
        mergesResolvable += 1;
        const lagMs =
          new Date(c.authorDate).getTime() - new Date(tip.authorDate).getTime();
        if (!Number.isNaN(lagMs) && lagMs >= 0) {
          mergeLags.push(lagMs / 3600000);
        }
      }
    }
  }

  const weekly = [...weeks.values()]
    .sort((a, b) => (a.week < b.week ? -1 : 1))
    .map((w) => ({
      ...w,
      agentLineShare:
        w.lines === 0 ? 0 : Math.round((w.agentLines / w.lines) * 1000) / 10,
    }));

  const agentCommitShare =
    classified.length === 0
      ? 0
      : Math.round((byClass.AGENT.commits / classified.length) * 1000) / 10;
  const agentLineShare =
    totalLines === 0
      ? 0
      : Math.round((byClass.AGENT.lines / totalLines) * 1000) / 10;
  const revertRate =
    classified.length === 0
      ? 0
      : Math.round((revertCommits / classified.length) * 1000) / 10;
  const mergeLagCoverage =
    mergeCommits === 0
      ? 0
      : Math.round((mergesResolvable / mergeCommits) * 1000) / 10;

  const verdictReasons: string[] = [];
  let verdict: Verdict;
  if (classified.length === 0) {
    verdict = "UNKNOWN";
    verdictReasons.push(
      "no commits in the requested window, nothing to measure",
    );
  } else {
    if (agentLineShare > opts.policy.maxAgentLineShare) {
      verdictReasons.push(
        `detected agent line share ${agentLineShare}% is over the policy limit ${opts.policy.maxAgentLineShare}%`,
      );
    }
    if (unreviewedAgent > opts.policy.maxUnreviewedAgentCommits) {
      verdictReasons.push(
        `${unreviewedAgent} agent commits have no human co-author or reviewer signal, over the budget ${opts.policy.maxUnreviewedAgentCommits}`,
      );
    }
    if (verdictReasons.length > 0) {
      verdict = "AT-RISK";
    } else if (
      agentLineShare > opts.policy.maxAgentLineShare * 0.75 ||
      unreviewedAgent > opts.policy.maxUnreviewedAgentCommits * 0.5
    ) {
      verdict = "STRAINED";
      verdictReasons.push(
        `detected agent line share ${agentLineShare}% (limit ${opts.policy.maxAgentLineShare}%) or unreviewed agent commits ${unreviewedAgent} (budget ${opts.policy.maxUnreviewedAgentCommits}) is close to the limit`,
      );
    } else {
      verdict = "HEALTHY";
      verdictReasons.push(
        `detected agent line share ${agentLineShare}% is within the policy limit ${opts.policy.maxAgentLineShare}% and unreviewed agent commits ${unreviewedAgent} are within budget ${opts.policy.maxUnreviewedAgentCommits}`,
      );
    }
  }

  return {
    tool: "agentmix",
    version: VERSION,
    repo: opts.repo,
    head: opts.head,
    since: opts.since,
    measuredAt: new Date().toISOString().slice(0, 10),
    totalCommits: classified.length,
    totalLines,
    totalAdded,
    totalDeleted,
    byClass,
    agentCommitShare,
    agentLineShare,
    shareNote: SHARE_NOTE,
    weekly,
    topSignals: [...signalCounts.values()].sort(
      (a, b) => b.commits - a.commits,
    ),
    revertCommits,
    revertRate,
    revertsByClass,
    revertsUnattributed,
    mergeCommits,
    mergeLagMedianHours:
      mergeLags.length === 0
        ? null
        : Math.round((median(mergeLags) ?? 0) * 10) / 10,
    mergeLagCoverage,
    unreviewedAgentCommits: unreviewedAgent,
    reviewedAgentCommits: reviewedAgent,
    verdict,
    verdictReasons,
  };
}

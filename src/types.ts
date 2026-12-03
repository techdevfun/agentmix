/**
 * Shared types for agentmix.
 * Every agent number the tool reports is a DETECTED share (lower bound):
 * an agent that leaves no verified signal is not counted, exactly the
 * caveat GitHub itself states for its Octoverse agent numbers.
 */

export type CommitClass = "AGENT" | "HUMAN" | "UNKNOWN";
export type Verdict = "HEALTHY" | "STRAINED" | "AT-RISK" | "UNKNOWN";

export interface SignalHit {
  kind:
    "bot-login" | "bot-email" | "trailer" | "agent-email" | "message-marker";
  pattern: string;
  agent: string;
}

export interface Commit {
  sha: string;
  parents: string[];
  authorName: string;
  authorEmail: string;
  committerName: string;
  committerEmail: string;
  authorDate: string;
  committerDate: string;
  message: string;
  subject: string;
  files: { path: string; added: number; deleted: number }[];
}

export interface ClassifiedCommit extends Commit {
  classification: CommitClass;
  agent: string | null;
  signals: SignalHit[];
  reason: string;
}

export interface WeekBucket {
  week: string;
  commits: number;
  agentCommits: number;
  lines: number;
  agentLines: number;
  agentLineShare: number;
}

export interface MeasureResult {
  tool: "agentmix";
  version: string;
  repo: string;
  head: string | null;
  since: string;
  measuredAt: string;
  totalCommits: number;
  totalLines: number;
  totalAdded: number;
  totalDeleted: number;
  byClass: Record<
    CommitClass,
    { commits: number; lines: number; added: number; deleted: number }
  >;
  agentCommitShare: number;
  agentLineShare: number;
  shareNote: string;
  weekly: WeekBucket[];
  topSignals: {
    agent: string;
    kind: string;
    pattern: string;
    commits: number;
  }[];
  revertCommits: number;
  revertRate: number;
  revertsByClass: Record<CommitClass, number>;
  revertsUnattributed: number;
  mergeCommits: number;
  mergeLagMedianHours: number | null;
  mergeLagCoverage: number;
  unreviewedAgentCommits: number;
  reviewedAgentCommits: number;
  verdict: Verdict;
  verdictReasons: string[];
}

export interface Policy {
  maxAgentLineShare: number;
  maxUnreviewedAgentCommits: number;
  since: string;
  maxShareDeltaPp: number;
}

export const DEFAULT_POLICY: Policy = {
  maxAgentLineShare: 50,
  maxUnreviewedAgentCommits: 10,
  since: "90d",
  maxShareDeltaPp: 10,
};

export const VERSION = "0.1.0";

export const SHARE_NOTE =
  "Detected share (lower bound): only commits matching a verified agent signal are counted as AGENT. An agent that leaves no signal is missed, so the true agent share is at least this high.";

/**
 * Policy: agentmix.json. Defaults are used when no policy file exists.
 * The CI gate fails only on the AT-RISK conditions: detected agent line
 * share over the limit, or unreviewed agent commits over budget.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { BOT_LOGINS, SIGNAL_PATTERNS } from "./signals.js";
import type { MeasureResult, Policy } from "./types.js";
import { DEFAULT_POLICY } from "./types.js";

export function loadPolicy(path?: string): Policy {
  const file = path ?? "agentmix.json";
  if (!existsSync(file)) return { ...DEFAULT_POLICY };
  const raw = JSON.parse(readFileSync(file, "utf8")) as Partial<Policy>;
  return {
    maxAgentLineShare:
      typeof raw.maxAgentLineShare === "number"
        ? raw.maxAgentLineShare
        : DEFAULT_POLICY.maxAgentLineShare,
    maxUnreviewedAgentCommits:
      typeof raw.maxUnreviewedAgentCommits === "number"
        ? raw.maxUnreviewedAgentCommits
        : DEFAULT_POLICY.maxUnreviewedAgentCommits,
    since: typeof raw.since === "string" ? raw.since : DEFAULT_POLICY.since,
    maxShareDeltaPp:
      typeof raw.maxShareDeltaPp === "number"
        ? raw.maxShareDeltaPp
        : DEFAULT_POLICY.maxShareDeltaPp,
  };
}

export interface GateResult {
  pass: boolean;
  reasons: string[];
}

export function checkGate(measure: MeasureResult, policy: Policy): GateResult {
  const reasons: string[] = [];
  if (measure.verdict === "UNKNOWN") {
    return { pass: true, reasons: ["no commits in window, nothing to gate"] };
  }
  if (measure.agentLineShare > policy.maxAgentLineShare) {
    reasons.push(
      `detected agent line share ${measure.agentLineShare}% is over the policy limit ${policy.maxAgentLineShare}%`,
    );
  }
  if (measure.unreviewedAgentCommits > policy.maxUnreviewedAgentCommits) {
    reasons.push(
      `${measure.unreviewedAgentCommits} agent commits have no human co-author or reviewer signal, over the budget ${policy.maxUnreviewedAgentCommits}`,
    );
  }
  return { pass: reasons.length === 0, reasons };
}

export function scaffoldInit(dir: string): { created: string[] } {
  const policyPath = join(dir, "agentmix.json");
  const signalsPath = join(dir, "agentmix.signals.json");
  if (existsSync(policyPath) || existsSync(signalsPath)) {
    throw new Error(
      "agentmix.json or agentmix.signals.json already exists here; refusing to overwrite",
    );
  }
  mkdirSync(dir, { recursive: true });
  const policy = {
    maxAgentLineShare: DEFAULT_POLICY.maxAgentLineShare,
    maxUnreviewedAgentCommits: DEFAULT_POLICY.maxUnreviewedAgentCommits,
    since: DEFAULT_POLICY.since,
    maxShareDeltaPp: DEFAULT_POLICY.maxShareDeltaPp,
  };
  const signals = {
    note: "Verified agent signals only. Every pattern below was verified against a real commit on GitHub (repo + SHA + date). Add a pattern only with its own evidence; unverified patterns are dropped, never guessed.",
    botLogins: BOT_LOGINS.map((b) => ({
      login: b.login,
      agent: b.agent,
      evidence: b.provenance,
    })),
    patterns: SIGNAL_PATTERNS.map((p) => ({
      kind: p.kind,
      pattern: p.pattern,
      agent: p.agent,
      evidence: p.provenance,
    })),
  };
  writeFileSync(policyPath, `${JSON.stringify(policy, null, 2)}\n`);
  writeFileSync(signalsPath, `${JSON.stringify(signals, null, 2)}\n`);
  return { created: [policyPath, signalsPath] };
}

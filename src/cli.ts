#!/usr/bin/env node
/**
 * agentmix CLI: measure the agent/human mix of merged code and the
 * review load it creates, from local git history.
 * Commands: init / measure [path] / check / diff / explain.
 * Exit codes: 0 pass, 1 gate fail, 2 input error. --json everywhere.
 * Only `git log` (read-only) is run against the measured repo.
 * No network, no token, no cloud. --live is not a feature: if you
 * need review data, use your own `gh` CLI; this tool never reads it.
 */
import { existsSync, readFileSync } from "node:fs";
import { diffMeasures } from "./diff.js";
import { explainText, listTopics, EXPLAIN_TOPICS } from "./explain.js";
import { parseGitLog, readGitLog, readHead, GitError } from "./gitlog.js";
import { buildMeasure } from "./measure.js";
import { checkGate, loadPolicy, scaffoldInit } from "./policy.js";
import type { Commit, MeasureResult, Policy } from "./types.js";
import { VERSION } from "./types.js";

const USAGE = `agentmix ${VERSION} - measure the agent/human mix of merged code from local git history.

Usage:
  agentmix init [dir]                    scaffold agentmix.json + agentmix.signals.json
  agentmix measure [path] [--since <90d|date>] [--from-log <file>] [--policy <file>] [--json]
  agentmix check [--path <dir>] [--measure <file>] [--policy <file>] [--json]
  agentmix diff --baseline <measure.json> [--measure <measure.json>] [path] [--policy <file>] [--json]
  agentmix explain [classification|signals|limits] [--json]

Exit codes: 0 pass, 1 gate fail, 2 input error.
All agent numbers are detected shares (lower bound).`;

const COMMAND_HELP: Record<string, string> = {
  init: `agentmix init [dir]

Scaffold agentmix.json (policy: maxAgentLineShare, maxUnreviewedAgentCommits,
since, maxShareDeltaPp) and agentmix.signals.json (the verified signal table
with evidence) in [dir] (default: current directory). Refuses to overwrite
existing files.`,
  measure: `agentmix measure [path] [--since <90d|date>] [--from-log <file>] [--policy <file>] [--json]

Measure one repo (default: current directory) from read-only git log.
--since defaults to 90d (or the policy file's since). --from-log measures a
recorded git log file instead of running git (offline, reproducible).
Prints totals, detected agent share (lower bound), weekly trend, top agent
signals, revert rate, merge-lag proxy, verdict and reasons. --json prints
the full measure object.`,
  check: `agentmix check [--path <dir>] [--measure <file>] [--policy <file>] [--json]

CI gate: exit 0 when the measure passes the policy, exit 1 with the failing
reasons otherwise. Measures the repo live by default; --measure gates a saved
measure JSON instead. Policy defaults to agentmix.json.`,
  diff: `agentmix diff --baseline <measure.json> [--measure <measure.json>] [path] [--policy <file>] [--json]

Regression check against a saved baseline measure: detected agent line share
up more than maxShareDeltaPp, revert rate up more than 5pp, or merge-lag
proxy median up more than 50% -> exit 1. Without --measure, measures [path]
(or the current directory) live.`,
  explain: `agentmix explain [classification|signals|limits] [--json]

classification: the conservative classification rules.
signals: the verified signal table with evidence (repo + SHA + date).
limits: what the tool cannot measure. No topic lists all three.`,
};

function fail(message: string): never {
  console.error(`error: ${message}`);
  process.exit(2);
}

function printJson(value: unknown): void {
  console.log(JSON.stringify(value, null, 2));
}

function parseFlags(args: string[]): {
  flags: Map<string, string>;
  positional: string[];
} {
  const flags = new Map<string, string>();
  const positional: string[] = [];
  for (let i = 0; i < args.length; i++) {
    const a = args[i] as string;
    if (a === "--json") flags.set("json", "true");
    else if (a === "--help" || a === "-h") flags.set("help", "true");
    else if (
      a.startsWith("--") &&
      i + 1 < args.length &&
      !(args[i + 1] as string).startsWith("--")
    ) {
      flags.set(a.slice(2), args[i + 1] as string);
      i++;
    } else if (a.startsWith("--")) {
      flags.set(a.slice(2), "true");
    } else {
      positional.push(a);
    }
  }
  return { flags, positional };
}

function renderMeasure(m: MeasureResult): string {
  const lines: string[] = [];
  lines.push(
    `agentmix ${VERSION} - ${m.repo} (HEAD ${m.head ?? "unknown"}, since ${m.since}, measured ${m.measuredAt})`,
  );
  lines.push("");
  lines.push(
    `Commits: ${m.totalCommits}  Lines changed: ${m.totalLines} (+${m.totalAdded} / -${m.totalDeleted})`,
  );
  lines.push("");
  lines.push("Detected agent share (lower bound):");
  lines.push(
    `  by commits: ${m.agentCommitShare}% (${m.byClass.AGENT.commits} of ${m.totalCommits})`,
  );
  lines.push(
    `  by lines:   ${m.agentLineShare}% (${m.byClass.AGENT.lines} of ${m.totalLines})`,
  );
  lines.push(`  ${m.shareNote}`);
  lines.push("");
  lines.push("By class (commits / lines):");
  for (const cls of ["AGENT", "HUMAN", "UNKNOWN"] as const) {
    lines.push(
      `  ${cls.padEnd(7)} ${String(m.byClass[cls].commits).padStart(6)} / ${m.byClass[cls].lines}`,
    );
  }
  lines.push("");
  if (m.topSignals.length > 0) {
    lines.push("Top agent signals:");
    for (const s of m.topSignals) {
      lines.push(
        `  ${s.agent} [${s.kind}] ${s.pattern} - ${s.commits} commits`,
      );
    }
    lines.push("");
  }
  lines.push(
    `Reverts: ${m.revertCommits} (${m.revertRate}% of commits; by reverted class AGENT ${m.revertsByClass.AGENT}, HUMAN ${m.revertsByClass.HUMAN}, UNKNOWN ${m.revertsByClass.UNKNOWN}, unattributed ${m.revertsUnattributed})`,
  );
  lines.push(
    `Merge-lag proxy: ${m.mergeLagMedianHours === null ? "not measurable" : `median ${m.mergeLagMedianHours}h`} (${m.mergeCommits} merge commits, ${m.mergeLagCoverage}% coverage)`,
  );
  lines.push(
    `Review proxy: ${m.unreviewedAgentCommits} unreviewed agent commits, ${m.reviewedAgentCommits} with a human co-author or reviewer signal`,
  );
  lines.push("");
  if (m.weekly.length > 0) {
    lines.push("Weekly trend (week starting Monday, agent line share %):");
    for (const w of m.weekly) {
      lines.push(
        `  ${w.week}  commits ${w.commits}  agent lines ${w.agentLineShare}%`,
      );
    }
    lines.push("");
  }
  lines.push(`Verdict: ${m.verdict}`);
  for (const r of m.verdictReasons) lines.push(`  - ${r}`);
  return lines.join("\n");
}

function loadMeasureFile(path: string): MeasureResult {
  if (!existsSync(path)) fail(`measure file not found: ${path}`);
  const raw = JSON.parse(readFileSync(path, "utf8")) as MeasureResult;
  if (raw.tool !== "agentmix" || typeof raw.agentLineShare !== "number") {
    fail(`not an agentmix measure file: ${path}`);
  }
  return raw;
}

function doMeasure(
  repoPath: string,
  flags: Map<string, string>,
  policy: Policy,
): MeasureResult {
  const since = flags.get("since") ?? policy.since;
  const fromLog = flags.get("from-log");
  let commits;
  let head: string | null;
  if (fromLog) {
    if (!existsSync(fromLog)) fail(`log file not found: ${fromLog}`);
    commits = parseGitLog(readFileSync(fromLog, "utf8"));
    head = commits.length > 0 ? (commits[0] as Commit).sha : null;
  } else {
    let logText: string;
    try {
      logText = readGitLog(repoPath, since);
    } catch (err) {
      if (err instanceof GitError) fail(err.message);
      throw err;
    }
    commits = parseGitLog(logText);
    head = readHead(repoPath);
  }
  return buildMeasure(commits, { repo: repoPath, head, since, policy });
}

function main(): void {
  const argv = process.argv.slice(2);
  if (argv.length === 0 || argv[0] === "--help" || argv[0] === "-h") {
    console.log(USAGE);
    process.exit(argv.length === 0 ? 2 : 0);
  }
  if (argv[0] === "--version" || argv[0] === "-v") {
    console.log(`agentmix ${VERSION}`);
    return;
  }
  const command = argv[0] as string;
  const { flags, positional } = parseFlags(argv.slice(1));
  if (flags.get("help")) {
    console.log(COMMAND_HELP[command] ?? USAGE);
    return;
  }
  const json = flags.get("json") === "true";

  if (command === "init") {
    const dir = positional[0] ?? ".";
    try {
      const out = scaffoldInit(dir);
      if (json) printJson({ created: out.created });
      else {
        console.log("agentmix init: created");
        for (const f of out.created) console.log(`  ${f}`);
        console.log(
          "Edit agentmix.json to set your policy, then run: agentmix measure",
        );
      }
    } catch (err) {
      fail((err as Error).message);
    }
    return;
  }

  if (command === "measure") {
    const repoPath = positional[0] ?? ".";
    const policy = loadPolicy(flags.get("policy"));
    const result = doMeasure(repoPath, flags, policy);
    if (json) printJson(result);
    else console.log(renderMeasure(result));
    return;
  }

  if (command === "check") {
    const policy = loadPolicy(flags.get("policy"));
    let measure: MeasureResult;
    if (flags.get("measure")) {
      measure = loadMeasureFile(flags.get("measure") as string);
    } else {
      const repoPath = flags.get("path") ?? ".";
      measure = doMeasure(repoPath, flags, policy);
    }
    const gate = checkGate(measure, policy);
    if (json) {
      printJson({
        pass: gate.pass,
        verdict: measure.verdict,
        reasons: gate.reasons,
        measure,
      });
    } else {
      console.log(renderMeasure(measure));
      console.log("");
      if (gate.pass) {
        console.log("GATE PASS");
      } else {
        console.log("GATE FAIL");
        for (const r of gate.reasons) console.log(`  - ${r}`);
      }
    }
    process.exit(gate.pass ? 0 : 1);
  }

  if (command === "diff") {
    const baselinePath = flags.get("baseline");
    if (!baselinePath) fail("diff needs --baseline <measure.json>");
    const baseline = loadMeasureFile(baselinePath);
    const policy = loadPolicy(flags.get("policy"));
    let current: MeasureResult;
    if (flags.get("measure")) {
      current = loadMeasureFile(flags.get("measure") as string);
    } else {
      current = doMeasure(positional[0] ?? ".", flags, policy);
    }
    const result = diffMeasures(baseline, current, policy);
    if (json) {
      printJson({ pass: result.pass, checks: result.checks });
    } else {
      for (const c of result.checks) {
        console.log(`${c.pass ? "PASS" : "FAIL"} ${c.name}: ${c.detail}`);
      }
      console.log(result.pass ? "DIFF PASS" : "DIFF FAIL");
    }
    process.exit(result.pass ? 0 : 1);
  }

  if (command === "explain") {
    const topic = positional[0];
    if (!topic) {
      console.log(listTopics());
      return;
    }
    if (!(EXPLAIN_TOPICS as readonly string[]).includes(topic)) {
      fail(
        `unknown explain topic: ${topic}. Topics: ${EXPLAIN_TOPICS.join(", ")}`,
      );
    }
    const text = explainText(topic as (typeof EXPLAIN_TOPICS)[number]);
    if (json) printJson({ topic, text });
    else console.log(text);
    return;
  }

  fail(`unknown command: ${command}\n${USAGE}`);
}

main();

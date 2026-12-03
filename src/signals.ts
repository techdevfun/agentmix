/**
 * The verified agent-signal table.
 *
 * RULE: a pattern enters this table only after a real commit carrying
 * it was found on GitHub during the build, with repo + SHA + date
 * recorded below. Anything not verified is NOT in v0.1.0, never
 * guessed. See `explain signals` for the same table in the CLI.
 *
 * Evidence collected 2026-12-03 (all via the public GitHub API):
 *
 * - dependabot[bot]: akimon658/dotfiles
 *   5dcff17d1e43beb122b5943a359e4a8a808aee5b, 2023-02-20.
 *   Author name "dependabot[bot]", email
 *   49699333+dependabot[bot]@users.noreply.github.com.
 * - copilot-swe-agent[bot]: chaos-factory/ideator-execution-008-...-quick-compare-top-30
 *   edcbbe8eb85ce63b6d56fb592ad01cc67b973537, 2025-12-17.
 *   Author and committer "copilot-swe-agent[bot]",
 *   198982749+Copilot@users.noreply.github.com.
 * - Claude trailer: gregochr/cinefilm
 *   65c7b20f6379959b50a69309dcc93cab6dc4db76, 2026-11-22.
 *   "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>".
 *   Also verifies the noreply@anthropic.com agent email.
 * - Copilot trailer: mdrakiburrahman/rust-playground
 *   2fe6b4e48ef6afff11b1882df6db6f002e8ac4e3, 2026-11-27.
 *   "Co-authored-by: Copilot App <223556219+Copilot@users.noreply.github.com>".
 * - Copilot Autofix trailer: nuwave/lighthouse
 *   ec51e8604d9ea8512f810fc1ec2e638f80cdaf24, 2026-11-30.
 *   "Co-authored-by: Copilot Autofix powered by AI <175728472+Copilot@users.noreply.github.com>".
 * - Codex trailer: prdai/sfia-structured-skill-extraction
 *   ad55c74b3f3d74fa18beba68a2a590b134a09f3b, 2026-12-02.
 *   "Co-authored-by: Codex <codex@openai.com>".
 * - Cursor trailer: TriplesWeb/triplesweb
 *   12af0805e26015b03f6456f7ab5ab8a81dcc1095, 2026-11-22.
 *   "Co-authored-by: Cursor <cursoragent@cursor.com>".
 * - "Generated with Claude Code" marker: nuwave/lighthouse
 *   ec51e8604d9ea8512f810fc1ec2e638f80cdaf24, 2026-11-30.
 *   Message lines read "Generated with Claude Code" (the line is
 *   prefixed by a robot emoji in the original; the tool matches the
 *   ASCII text only).
 *
 * Deliberately NOT in the table (checked, not verified as agent
 * signals, or out of scope for v0.1.0):
 * - github-actions[bot]: CI automation, not agent-authored code.
 * - renovate[bot]: dependency automation, no verified agent commit
 *   in scope; an unverified bot login classifies as UNKNOWN.
 * - A bare word "copilot" or "claude" in prose: not a signal, only
 *   the trailer / login / email / marker forms above count.
 */
import type {
  ClassifiedCommit,
  Commit,
  CommitClass,
  SignalHit,
} from "./types.js";

export interface SignalProvenance {
  repo: string;
  sha: string;
  date: string;
  note: string;
}

export interface SignalPattern {
  kind: SignalHit["kind"];
  pattern: string;
  agent: string;
  provenance: SignalProvenance;
}

export const BOT_LOGINS: {
  login: string;
  agent: string;
  provenance: SignalProvenance;
}[] = [
  {
    login: "dependabot[bot]",
    agent: "dependabot",
    provenance: {
      repo: "akimon658/dotfiles",
      sha: "5dcff17d1e43beb122b5943a359e4a8a808aee5b",
      date: "2023-02-20",
      note: "Author name dependabot[bot]; email 49699333+dependabot[bot]@users.noreply.github.com.",
    },
  },
  {
    login: "copilot-swe-agent[bot]",
    agent: "copilot",
    provenance: {
      repo: "chaos-factory/ideator-execution-008-digital-nomad-visa-4-visascope-dn-landscape-quick-compare-top-30",
      sha: "edcbbe8eb85ce63b6d56fb592ad01cc67b973537",
      date: "2025-12-17",
      note: "Author and committer copilot-swe-agent[bot]; email 198982749+Copilot@users.noreply.github.com.",
    },
  },
];

export const SIGNAL_PATTERNS: SignalPattern[] = [
  {
    kind: "trailer",
    pattern: "Co-Authored-By: Claude",
    agent: "claude",
    provenance: {
      repo: "gregochr/cinefilm",
      sha: "65c7b20f6379959b50a69309dcc93cab6dc4db76",
      date: "2026-11-22",
      note: "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>.",
    },
  },
  {
    kind: "trailer",
    pattern: "Co-Authored-By: Copilot",
    agent: "copilot",
    provenance: {
      repo: "mdrakiburrahman/rust-playground",
      sha: "2fe6b4e48ef6afff11b1882df6db6f002e8ac4e3",
      date: "2026-11-27",
      note: "Co-authored-by: Copilot App <223556219+Copilot@users.noreply.github.com>.",
    },
  },
  {
    kind: "trailer",
    pattern: "Co-Authored-By: Codex",
    agent: "codex",
    provenance: {
      repo: "prdai/sfia-structured-skill-extraction",
      sha: "ad55c74b3f3d74fa18beba68a2a590b134a09f3b",
      date: "2026-12-02",
      note: "Co-authored-by: Codex <codex@openai.com>.",
    },
  },
  {
    kind: "trailer",
    pattern: "Co-Authored-By: Cursor",
    agent: "cursor",
    provenance: {
      repo: "TriplesWeb/triplesweb",
      sha: "12af0805e26015b03f6456f7ab5ab8a81dcc1095",
      date: "2026-11-22",
      note: "Co-authored-by: Cursor <cursoragent@cursor.com>.",
    },
  },
  {
    kind: "agent-email",
    pattern: "noreply@anthropic.com",
    agent: "claude",
    provenance: {
      repo: "gregochr/cinefilm",
      sha: "65c7b20f6379959b50a69309dcc93cab6dc4db76",
      date: "2026-11-22",
      note: "Trailer email for Claude Opus 5.5 in the same commit.",
    },
  },
  {
    kind: "agent-email",
    pattern: "codex@openai.com",
    agent: "codex",
    provenance: {
      repo: "prdai/sfia-structured-skill-extraction",
      sha: "ad55c74b3f3d74fa18beba68a2a590b134a09f3b",
      date: "2026-12-02",
      note: "Trailer email for Codex in the same commit.",
    },
  },
  {
    kind: "agent-email",
    pattern: "cursoragent@cursor.com",
    agent: "cursor",
    provenance: {
      repo: "TriplesWeb/triplesweb",
      sha: "12af0805e26015b03f6456f7ab5ab8a81dcc1095",
      date: "2026-11-22",
      note: "Trailer email for Cursor in the same commit.",
    },
  },
  {
    kind: "agent-email",
    pattern: "+Copilot@users.noreply.github.com",
    agent: "copilot",
    provenance: {
      repo: "mdrakiburrahman/rust-playground",
      sha: "2fe6b4e48ef6afff11b1882df6db6f002e8ac4e3",
      date: "2026-11-27",
      note: "223556219+Copilot@users.noreply.github.com (Copilot App); the same suffix carries Copilot Autofix (175728472+Copilot@...) in nuwave/lighthouse ec51e860, 2026-11-30.",
    },
  },
  {
    kind: "message-marker",
    pattern: "Generated with Claude Code",
    agent: "claude",
    provenance: {
      repo: "nuwave/lighthouse",
      sha: "ec51e8604d9ea8512f810fc1ec2e638f80cdaf24",
      date: "2026-11-30",
      note: "Message lines read Generated with Claude Code.",
    },
  },
];

const TRAILER_RE = /^co-authored-by:\s*(.+)$/gim;

function trailerNames(message: string): string[] {
  const out: string[] = [];
  TRAILER_RE.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = TRAILER_RE.exec(message)) !== null) {
    out.push((m[1] ?? "").trim());
  }
  return out;
}

/** A trailer naming a person (not an agent): used for the review proxy. */
export function hasHumanCoAuthor(message: string): boolean {
  const agentNames = ["claude", "copilot", "codex", "cursor", "dependabot"];
  for (const name of trailerNames(message)) {
    const lower = name.toLowerCase();
    const isAgent =
      agentNames.some((a) => lower.startsWith(a)) ||
      lower.includes("noreply@anthropic.com") ||
      lower.includes("codex@openai.com") ||
      lower.includes("cursoragent@cursor.com") ||
      lower.includes("+copilot@users.noreply.github.com");
    if (!isAgent) return true;
  }
  return false;
}

export function hasReviewerSignal(message: string): boolean {
  return /^reviewed-by:/gim.test(message);
}

/**
 * Classify one commit. Conservative by design:
 * AGENT only on a verified signal; an unverified [bot] login is
 * UNKNOWN, never HUMAN; a commit with no usable author identity is
 * UNKNOWN; anything else with no signal is HUMAN, which here means
 * "no agent signal detected", not proof that no AI was involved.
 */
export function classifyCommit(commit: Commit): ClassifiedCommit {
  const signals: SignalHit[] = [];
  const authorName = commit.authorName.trim();
  const authorEmail = commit.authorEmail.trim().toLowerCase();
  const committerEmail = commit.committerEmail.trim().toLowerCase();
  const message = commit.message;
  const lowerName = authorName.toLowerCase();

  // 1. Bot login (author name or the noreply email form).
  for (const bot of BOT_LOGINS) {
    const login = bot.login.toLowerCase();
    if (
      lowerName === login ||
      authorEmail === `${login}@users.noreply.github.com` ||
      authorEmail.endsWith(`+${login}@users.noreply.github.com`)
    ) {
      signals.push({ kind: "bot-login", pattern: bot.login, agent: bot.agent });
    }
  }

  // 2. Trailer patterns (name prefix match, case-insensitive).
  const names = trailerNames(message);
  for (const pattern of SIGNAL_PATTERNS.filter((p) => p.kind === "trailer")) {
    const wanted = pattern.pattern
      .replace(/^Co-Authored-By:\s*/i, "")
      .toLowerCase();
    if (names.some((n) => n.toLowerCase().startsWith(wanted))) {
      signals.push({
        kind: "trailer",
        pattern: pattern.pattern,
        agent: pattern.agent,
      });
    }
  }

  // 3. Agent emails (author, committer, or anywhere in the message).
  const lowerMessage = message.toLowerCase();
  for (const pattern of SIGNAL_PATTERNS.filter(
    (p) => p.kind === "agent-email",
  )) {
    const email = pattern.pattern.toLowerCase();
    if (
      authorEmail.includes(email) ||
      committerEmail.includes(email) ||
      lowerMessage.includes(email)
    ) {
      signals.push({
        kind: "agent-email",
        pattern: pattern.pattern,
        agent: pattern.agent,
      });
    }
  }

  // 4. Message markers.
  for (const pattern of SIGNAL_PATTERNS.filter(
    (p) => p.kind === "message-marker",
  )) {
    if (lowerMessage.includes(pattern.pattern.toLowerCase())) {
      signals.push({
        kind: "message-marker",
        pattern: pattern.pattern,
        agent: pattern.agent,
      });
    }
  }

  // De-duplicate identical (kind, pattern, agent) hits.
  const seen = new Set<string>();
  const unique = signals.filter((s) => {
    const key = `${s.kind}|${s.pattern}|${s.agent}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });

  let classification: CommitClass;
  let agent: string | null = null;
  let reason: string;
  if (unique.length > 0) {
    classification = "AGENT";
    agent = (unique[0] as SignalHit).agent;
    reason = `matched verified signal: ${unique.map((s) => s.pattern).join("; ")}`;
  } else if (authorName === "" && commit.authorEmail.trim() === "") {
    classification = "UNKNOWN";
    reason = "missing author identity in the git log record";
  } else if (/\[bot\]$/i.test(authorName)) {
    classification = "UNKNOWN";
    reason = `unverified bot account ${authorName} (not in the verified signal table)`;
  } else {
    classification = "HUMAN";
    reason = "no agent signal detected";
  }

  return { ...commit, classification, agent, signals: unique, reason };
}

/** Every signal pattern must carry provenance: enforced by a unit test. */
export function allPatternsHaveProvenance(): boolean {
  return (
    SIGNAL_PATTERNS.every(
      (p) =>
        p.provenance.repo.length > 0 &&
        /^[0-9a-f]{40}$/.test(p.provenance.sha) &&
        /^\d{4}-\d{2}-\d{2}$/.test(p.provenance.date),
    ) &&
    BOT_LOGINS.every(
      (b) =>
        b.provenance.repo.length > 0 &&
        /^[0-9a-f]{40}$/.test(b.provenance.sha) &&
        /^\d{4}-\d{2}-\d{2}$/.test(b.provenance.date),
    )
  );
}

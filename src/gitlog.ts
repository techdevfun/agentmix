/**
 * Read-only git history access.
 * The tool only ever runs `git log` (read-only). It never runs code
 * from the measured repo, never writes into it, and never copies
 * files out of it beyond the log text itself.
 */
import { execFileSync } from "node:child_process";
import type { Commit } from "./types.js";

export const LOG_FORMAT =
  "%x1e%x1f%H%x1f%P%x1f%an%x1f%ae%x1f%cn%x1f%ce%x1f%aI%x1f%cI%x1f%B";

export class GitError extends Error {}

/** Resolve a --since value ("90d" or a date) to a git --since argument. */
export function resolveSince(since: string): string {
  const m = /^(\d+)d$/.exec(since.trim());
  if (m) return `${m[1]} days ago`;
  return since.trim();
}

export function readGitLog(repoPath: string, since: string): string {
  let out: string;
  try {
    out = execFileSync(
      "git",
      [
        "-C",
        repoPath,
        "log",
        "--numstat",
        `--since=${resolveSince(since)}`,
        `--format=format:${LOG_FORMAT}`,
      ],
      { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 },
    );
  } catch (err) {
    const e = err as { status?: number; stderr?: unknown };
    throw new GitError(
      `git log failed in ${repoPath} (exit ${e.status ?? "?"}). Is this a git repository with history in the requested window?`,
    );
  }
  return out;
}

export function readHead(repoPath: string): string | null {
  try {
    return execFileSync("git", ["-C", repoPath, "rev-parse", "HEAD"], {
      encoding: "utf8",
    }).trim();
  } catch {
    return null;
  }
}

/**
 * Parse `git log --numstat` output in the LOG_FORMAT above.
 * Records are separated by \x1e; fields inside a record by \x1f.
 * Numstat lines follow the header line until the next record.
 */
export function parseGitLog(text: string): Commit[] {
  const commits: Commit[] = [];
  const records = text.split("\x1e");
  for (const record of records) {
    const trimmed = record.replace(/^\n+/, "");
    if (trimmed.trim() === "") continue;
    const lines = trimmed.split("\n");
    const header = lines[0] ?? "";
    if (!header.startsWith("\x1f")) continue;
    const fields = header.split("\x1f").slice(1);
    if (fields.length < 9) continue;
    const sha = fields[0] ?? "";
    const parentsRaw = fields[1] ?? "";
    const authorName = fields[2] ?? "";
    const authorEmail = fields[3] ?? "";
    const committerName = fields[4] ?? "";
    const committerEmail = fields[5] ?? "";
    const authorDate = fields[6] ?? "";
    const committerDate = fields[7] ?? "";
    const messageParts = fields.slice(8);
    // The message starts on the header line and continues onto the
    // following lines until the first numstat line (digits/dash,
    // tab, digits/dash, tab). Everything before that is message text,
    // so trailers at the end of the body are preserved.
    const messageLines: string[] = [messageParts.join("\x1f")];
    const files: Commit["files"] = [];
    let inNumstat = false;
    for (const line of lines.slice(1)) {
      if (!inNumstat && /^(\d+|-)\t(\d+|-)\t/.test(line)) inNumstat = true;
      if (!inNumstat) {
        messageLines.push(line);
        continue;
      }
      if (line.trim() === "") continue;
      const parts = line.split("\t");
      if (parts.length < 3) continue;
      const addedRaw = parts[0] ?? "";
      const deletedRaw = parts[1] ?? "";
      const added = addedRaw === "-" ? 0 : Number(addedRaw);
      const deleted = deletedRaw === "-" ? 0 : Number(deletedRaw);
      if (Number.isNaN(added) || Number.isNaN(deleted)) continue;
      files.push({ path: parts.slice(2).join("\t"), added, deleted });
    }
    const message = messageLines.join("\n").replace(/\n$/, "");
    const subject = (message.split("\n")[0] ?? "").trim();
    commits.push({
      sha,
      parents: parentsRaw.trim() === "" ? [] : parentsRaw.trim().split(/\s+/),
      authorName,
      authorEmail,
      committerName,
      committerEmail,
      authorDate,
      committerDate,
      message,
      subject,
      files,
    });
  }
  return commits;
}

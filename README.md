# agentmix

Agent PRs are flooding the review queue, but nobody can say how much
of the merged code an agent actually wrote. agentmix measures it from
your own git history, in one command, with no signup, no token, and
no cloud.

![agentmix demo](demo/agentmix-demo.gif)

```sh
git clone https://github.com/techdevfun/agentmix.git
cd agentmix
npm install
npm run build
node dist/cli.js measure
```

## What it does

`agentmix` reads `git log --numstat` (read-only, nothing else) and
classifies every commit as AGENT, HUMAN, or UNKNOWN:

- **AGENT** - the commit matches a verified agent signal: a known
  agent bot login, an agent email, a co-author trailer naming an
  agent, or a message marker. Every signal in the table was verified
  against a real commit on GitHub; run `agentmix explain signals`
  for repo + SHA + date on each one.
- **HUMAN** - no agent signal matched and the author is not a bot.
  Read this as "no agent signal detected", not as proof that no AI
  was involved.
- **UNKNOWN** - the commit cannot be classified honestly: missing
  author identity, or a bot account that is not in the verified
  signal table (for example `github-actions[bot]`).

Every agent number is a **detected share (lower bound)**: an agent
that leaves no verified signal is missed, so the true agent share is
at least as high as the number shown. GitHub states the same caveat
for its own Octoverse agent numbers, and agentmix applies it the
same way.

## Commands

```sh
agentmix init [dir]                    # scaffold agentmix.json + agentmix.signals.json
agentmix measure [path] [--since <90d|date>] [--json]
agentmix check [--path <dir>] [--measure <file>] [--json]
agentmix diff --baseline <measure.json> [--measure <measure.json>] [path] [--json]
agentmix explain [classification|signals|limits] [--json]
```

Exit codes: 0 pass, 1 gate fail, 2 input error. `--json` works on
every command.

`measure` prints totals, detected agent share by commits and by
lines, a weekly trend, the top agent signals, revert rate by class,
a merge-lag proxy (median hours from branch tip to merge, with
coverage), a review proxy (agent commits with no human co-author or
reviewer signal), and a verdict: HEALTHY, STRAINED, AT-RISK, or
UNKNOWN when the window has no commits.

`check` is the CI gate: exit 1 when the detected agent line share
is over the policy limit, or when unreviewed agent commits are over
budget. `diff` fails when the detected agent line share jumps more
than the policy allows, the revert rate jumps more than 5pp, or the
merge-lag proxy median grows more than 50%.

Default policy (`agentmix init`): max agent line share 50%,
max unreviewed agent commits 10, window 90 days, max share drift
10pp. Edit `agentmix.json` to set your own.

## Measured on real repos (2026-12-03)

| Repo (window) | Commits | Detected agent share (lines) | Verdict |
|---|---|---|---|
| nuwave/lighthouse (since 2026-11-01, HEAD e5377974) | 24 | 93% (19 of 24 commits carry the Claude marker) | AT-RISK |
| mdrakiburrahman/rust-playground (since 2026-10-01, HEAD 3f0c6bc9) | 644 | 97.9% (578 commits carry the Copilot trailer) | AT-RISK |
| techdevfun/diffgate (all history, HEAD 29196c8c) | 9 | 0% (all HUMAN) | HEALTHY |

These are the live numbers from the build, reproduced exactly by
the recorded fixtures in `fixtures/` (`measure --from-log`).
Both agent-heavy repos are squash-merge heavy: one squash commit
bundles a whole agent-driven branch, so the signal on the squash
commit stands for the branch. That is honest per the signal rules,
and it is also why the share is a lower bound, not an exact count
of agent-written lines.

## Why this exists

GitHub Octoverse 2026 (2026-10-28) reports over 40% of pull
requests starting from an agent first draft, and 110 million
agent-started PRs in September 2026 alone. LinearB's 2026
benchmarks (8,109,244 PRs) report AI PRs merging within 30 days at
32.7% vs 84.4% manual, and agentic PRs waiting for pickup P75
1,055 minutes vs 201 minutes unassisted. A CMU/Stanford study of
196,212 PRs found per-reviewer load nearly doubling while the
share of PRs with human review fell from 89% to 68%. Those are
industry numbers with their own caveats (see
`agentmix explain limits`). agentmix answers the smaller, local
question: what is the mix in *this* repo, right now.

## Where rivals beat us

LinearB, Jellyfish, and Faros AI are much deeper than agentmix.
They measure pickup time, cycle time, rework, and cost per
effective PR from full SDLC data (Jira, CI, real review events),
and LinearB's 8.1M-PR benchmark gives industry context no single
repo tool can. agentmix only sees git history: it has no review
timestamps, no Jira, no CI data, so its merge-lag is only a proxy
and its review coverage only counts when a trailer says so. GitHub
Insights reports platform-wide agent numbers; it does not measure
one repo from the command line. If you already pay for one of
those platforms, keep using it for the deep questions and use
agentmix for the fast local check and the CI gate.

## Limits (short version)

- No trailer, no login, no marker, no detection. Agents used
  silently through an editor are invisible; that is why every
  agent number is a lower bound.
- Squash merges collapse branch history into one commit, so
  per-author signals on the branch disappear.
- Merge-lag is a proxy, reported but never gated on.
- `dependabot` is dependency automation, shown separately in the
  signal breakdown. It is not a coding agent; subtract it if you
  want coding agents only.
- Full list: `agentmix explain limits`.

## Install

Install from source only. The npm package name `agentmix` is
currently unclaimed (verified 404 on 2026-12-03) and is not
published yet; until it is, do not expect a registry install to
work.

```sh
git clone https://github.com/techdevfun/agentmix.git
cd agentmix
npm install
npm run build
node dist/cli.js --help
```

Node 20+ required. Zero runtime dependencies. TypeScript strict,
eslint + prettier, tests with `npm test`, live smoke with
`npm run test:live`.

## License

MIT. See LICENSE.

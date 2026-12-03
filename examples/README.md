# Examples

- `agentmix-policy.json` - a sample policy for `agentmix check`:
  at most 30% detected agent lines, at most 5 unreviewed agent
  commits, 90-day window, at most 10pp share drift. Copy it to
  `agentmix.json` or run `agentmix init` to generate one.

Run the demo flow from the repo root (after `npm run build`):

```
mkdir demo-run && cd demo-run
node ../dist/cli.js init
node ../dist/cli.js measure --from-log ../fixtures/lighthouse-gitlog.txt . --json > measure-lighthouse.json
node ../dist/cli.js check --measure measure-lighthouse.json
node ../dist/cli.js explain classification
```

The recorded lighthouse log is the real git history of
nuwave/lighthouse since 2026-11-01 (HEAD e5377974, measured
2026-12-03): 24 commits, 93% detected agent line share, verdict
AT-RISK on the default policy.

# Contributing to agentmix

Bug reports and small fixes are welcome. Please keep the scope tight:

- Do not add dependencies. The CLI is zero-dependency on purpose.
- Do not add network calls to `measure`, `check`, or `diff`. Only
  the live smoke tests in `test/live.test.js` touch the network.
- Do not add a signal without a real commit proving it. Record the
  repo + SHA + date in `src/signals.ts` and add a unit test that
  classifies that exact signal form. Unverified patterns are
  dropped, never guessed.
- Do not add a verdict rule without a unit test in the verdict matrix.
- Do not record a claim the source does not state. Industry numbers
  in `src/data.ts` always carry source + date + caveat, and are
  never verdict inputs.
- Run `npm test`, `npm run lint`, and `node scripts/preflight.js`
  before opening a pull request.

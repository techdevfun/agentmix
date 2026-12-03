/**
 * Drift check: compare a fresh measure against a saved baseline.
 * Fails when the detected agent line share jumps, the revert rate
 * jumps, or the merge-lag proxy grows sharply. Thresholds come from
 * the policy (maxShareDeltaPp); revert and lag deltas are fixed and
 * documented here so the gate never moves silently.
 */
import type { MeasureResult, Policy } from "./types.js";

export interface DiffResult {
  pass: boolean;
  checks: {
    name: string;
    baseline: number | null;
    current: number | null;
    pass: boolean;
    detail: string;
  }[];
}

const REVERT_DELTA_PP = 5;
const LAG_GROWTH_PCT = 50;

export function diffMeasures(
  baseline: MeasureResult,
  current: MeasureResult,
  policy: Policy,
): DiffResult {
  const shareDelta =
    Math.round((current.agentLineShare - baseline.agentLineShare) * 10) / 10;
  const revertDelta =
    Math.round((current.revertRate - baseline.revertRate) * 10) / 10;
  const lagBaseline = baseline.mergeLagMedianHours;
  const lagCurrent = current.mergeLagMedianHours;
  const lagGrowth =
    lagBaseline === null || lagCurrent === null || lagBaseline === 0
      ? null
      : Math.round(((lagCurrent - lagBaseline) / lagBaseline) * 1000) / 10;

  const checks: DiffResult["checks"] = [
    {
      name: "agent line share delta",
      baseline: baseline.agentLineShare,
      current: current.agentLineShare,
      pass: shareDelta <= policy.maxShareDeltaPp,
      detail: `detected agent line share moved ${shareDelta > 0 ? "+" : ""}${shareDelta}pp (limit +${policy.maxShareDeltaPp}pp)`,
    },
    {
      name: "revert rate delta",
      baseline: baseline.revertRate,
      current: current.revertRate,
      pass: revertDelta <= REVERT_DELTA_PP,
      detail: `revert rate moved ${revertDelta > 0 ? "+" : ""}${revertDelta}pp (limit +${REVERT_DELTA_PP}pp)`,
    },
    {
      name: "merge-lag proxy growth",
      baseline: lagBaseline,
      current: lagCurrent,
      pass: lagGrowth === null || lagGrowth <= LAG_GROWTH_PCT,
      detail:
        lagGrowth === null
          ? "merge-lag proxy not measurable on one or both sides, skipped"
          : `merge-lag proxy median moved ${lagGrowth > 0 ? "+" : ""}${lagGrowth}% (limit +${LAG_GROWTH_PCT}%)`,
    },
  ];
  return { pass: checks.every((c) => c.pass), checks };
}

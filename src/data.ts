/**
 * Industry context, cited with source and date, never used as a
 * verdict input. The tool measures one repo; these numbers are only
 * background for the team reading its output.
 */
export interface IndustryFact {
  claim: string;
  source: string;
  date: string;
  caveat: string;
}

export const INDUSTRY_FACTS: IndustryFact[] = [
  {
    claim:
      "Over 40% of pull requests on GitHub started from an agent first draft (17% in March 2026); 110 million agent-started PRs in September 2026 alone; merged PRs tripled to 1.3 billion.",
    source: "GitHub Octoverse 2026",
    date: "2026-10-28",
    caveat:
      "GitHub states the figure is a floor: agents it cannot detect are missed. agentmix applies the same caveat to its own numbers.",
  },
  {
    claim:
      "AI PRs merged within 30 days: 32.7% vs 84.4% manual. Agentic AI PRs waited for pickup P75 1,055 minutes (~17.6h) vs 201 minutes (~3.4h) unassisted, 5.3x longer. AI-assisted share of merged PRs: 41%, up from 14%.",
    source:
      "LinearB 2026 Software Engineering Benchmarks Report (8,109,244 PRs, 4,813 teams, 163,820 contributors)",
    date: "2026",
    caveat: "Enterprise-weighted vendor sample, not a census of all teams.",
  },
  {
    claim:
      "Per-reviewer load nearly doubled as AI PRs rose; the share of PRs with human review fell from 89% to 68%.",
    source: "CMU/Stanford study of 196,212 PRs at one company",
    date: "2026",
    caveat: "Single-company sample; direction, not a universal rate.",
  },
  {
    claim:
      "Code output rose about 30% with agents, while completed work did not measurably increase.",
    source:
      "Jellyfish data, Chen/Stratton working paper (~300M work events, 700+ firms, 2021-01 to 2026-03)",
    date: "2026",
    caveat: "Working paper, not peer-reviewed at time of writing.",
  },
  {
    claim:
      "High-AI-adoption teams merged 98% more PRs, but review time rose 91%, bug rate 9%, PR size 154%.",
    source: "Faros AI telemetry (10,000+ developers)",
    date: "2026",
    caveat: "Vendor telemetry; correlation, not proof of causation.",
  },
];

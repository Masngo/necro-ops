import {
  BlastRadius,
  RunbookStep,
  TriageInput,
  TriageReport,
} from "@/types/ops";

export interface IncidentPreset {
  label: string;
  serviceName: string;
  severity: "SEV-1" | "SEV-2" | "SEV-3";
  logsOrNotes: string;
}

export const INCIDENT_PRESETS: IncidentPreset[] = [
  {
    label: "Queue Retry Storm",
    serviceName: "auth-queue-worker",
    severity: "SEV-2",
    logsOrNotes:
      "Job consumer retries spiked after config update; queue lag rising; dead-letter backlog growing every minute with backoff=0ms.",
  },
  {
    label: "Upstream 502 Cascade",
    serviceName: "checkout-gateway",
    severity: "SEV-1",
    logsOrNotes:
      "HTTP 502 and upstream timeout errors surging on payment-auth dependency; p99 latency > 8500ms; worker threads saturated.",
  },
  {
    label: "DB Connection Pool Exhaustion",
    serviceName: "billing-ledger-api",
    severity: "SEV-1",
    logsOrNotes:
      "FATAL: remaining connection slots are reserved for non-replication superuser connections; lock wait timeout on ledger_entries.",
  },
  {
    label: "OOM & Heap Thrashing",
    serviceName: "report-batch-worker",
    severity: "SEV-2",
    logsOrNotes:
      "Container exited with code 137 OOMKilled after batch chunk size increased to 50000; GC pause spikes before restart.",
  },
];

interface SignalMatch {
  tag: string;
  weight: number;
  hypothesis: string;
  containment: string;
  step2Action: string;
  step2Verify: string;
  rollbackTrigger: string;
}

function analyzeSignals(svc: string, rawText: string): {
  matches: SignalMatch[];
  confidenceScore: number;
  blastRadius: BlastRadius;
} {
  const text = rawText.toLowerCase();
  const matches: SignalMatch[] = [];

  if (
    text.includes("retry") ||
    text.includes("retries") ||
    text.includes("queue") ||
    text.includes("lag") ||
    text.includes("consumer") ||
    text.includes("backoff")
  ) {
    matches.push({
      tag: "RETRY_AMPLIFICATION",
      weight: 28,
      hypothesis: `Unbounded or tight-backoff retries on ${svc} are re-queuing failing payloads faster than consumers can drain them, driving queue lag upward.`,
      containment: `Pause immediate poison-pill retries on ${svc}, enforce exponential backoff with jitter, and route malformed jobs to a dead-letter queue.`,
      step2Action: `Compare enqueue rate vs. ack/completion rate on ${svc} and group top exception stack traces by payload schema.`,
      step2Verify: `Queue depth growth flattens and oldest unacked message age stops climbing.`,
      rollbackTrigger: `If DLQ routing drops valid jobs, revert queue filter immediately and inspect dead-letter sample.`,
    });
  }

  if (
    text.includes("502") ||
    text.includes("503") ||
    text.includes("504") ||
    text.includes("timeout") ||
    text.includes("upstream") ||
    text.includes("latency") ||
    text.includes("p99")
  ) {
    matches.push({
      tag: "UPSTREAM_TIMEOUT_CASCADE",
      weight: 30,
      hypothesis: `Upstream dependency slowness or thread/socket exhaustion on ${svc} is exhausting worker slots and returning 502/504/timeout responses.`,
      containment: `Tighten upstream client timeouts on ${svc}, open circuit breakers on degraded routes, and shed low-priority traffic.`,
      step2Action: `Check upstream health endpoints, connection timeouts, DNS/TLS latency, and active socket states on ${svc}.`,
      step2Verify: `5xx/timeout ratio drops below SLO threshold and p95/p99 latency returns within normal bounds.`,
      rollbackTrigger: `If aggressive timeouts cause premature retries, tune timeout window up in small increments while keeping circuit breaker open.`,
    });
  }

  if (
    text.includes("connection") ||
    text.includes("pool") ||
    text.includes("deadlock") ||
    text.includes("lock") ||
    text.includes("sql") ||
    text.includes("postgres") ||
    text.includes("mysql")
  ) {
    matches.push({
      tag: "DB_POOL_OR_LOCK_CONTENTION",
      weight: 32,
      hypothesis: `Connection pool exhaustion or blocking locks on ${svc} are stalling queries and backing up upstream request queues.`,
      containment: `Cap DB pool size per instance on ${svc}, terminate stuck idle-in-transaction sessions safely, and enable read/cached fallback where safe.`,
      step2Action: `Inspect active DB connections, waiting lock queries, and long-running transactions correlated with ${svc}.`,
      step2Verify: `Available pool connections recover and lock wait times drop to baseline.`,
      rollbackTrigger: `If terminating sessions disrupts active writes, pause background jobs first and restore normal pool allocation.`,
    });
  }

  if (
    text.includes("oom") ||
    text.includes("137") ||
    text.includes("memory") ||
    text.includes("heap") ||
    text.includes("gc") ||
    text.includes("killed")
  ) {
    matches.push({
      tag: "MEMORY_PRESSURE_OOM",
      weight: 30,
      hypothesis: `Memory leak or oversized batch payloads on ${svc} are pushing RSS/heap past container limits and triggering OOM kills or GC thrashing.`,
      containment: `Reduce batch/page sizes on ${svc}, roll back recent memory-heavy config/code changes, and scale replicas horizontally with caution.`,
      step2Action: `Compare memory growth rate per batch/request against container limits and inspect restart exit codes on ${svc}.`,
      step2Verify: `Peak memory stabilizes safely below limit with zero OOM restarts over 15+ minutes.`,
      rollbackTrigger: `If horizontal scaling adds downstream pressure, scale back replicas and keep batch limits reduced.`,
    });
  }

  if (
    text.includes("config") ||
    text.includes("env") ||
    text.includes("deploy") ||
    text.includes("auth") ||
    text.includes("cert") ||
    text.includes("tls") ||
    text.includes("401") ||
    text.includes("403")
  ) {
    matches.push({
      tag: "CONFIG_OR_AUTH_DRIFT",
      weight: 24,
      hypothesis: `Recent configuration, secret/credential, or deployment changes on ${svc} introduced invalid parameters or rejected calls.`,
      containment: `Freeze new rollouts on ${svc} and prepare last-known-good configuration or release rollback.`,
      step2Action: `Diff recent environment variables, feature flags, certificates, and deployment revisions for ${svc}.`,
      step2Verify: `Auth/config errors clear across all active instances after restoring known-good config.`,
      rollbackTrigger: `If rollback affects schema compatibility, coordinate forward fix with DB/state check first.`,
    });
  }

  const totalWeight = matches.reduce((acc, m) => acc + m.weight, 0);
  const detailBonus = rawText.trim().length > 40 ? 12 : rawText.trim().length > 10 ? 6 : 0;
  const confidenceScore = Math.min(96, Math.max(54, 48 + Math.min(36, totalWeight) + detailBonus));

  const blastRadius: BlastRadius =
    matches.length >= 2 || rawText.toLowerCase().includes("sev-1") || rawText.toLowerCase().includes("cascade")
      ? "CRITICAL"
      : matches.length === 1
      ? "ELEVATED"
      : "CONTAINED";

  return { matches, confidenceScore, blastRadius };
}

export function buildFallbackTriage(input: TriageInput): TriageReport {
  const svc = input.serviceName.trim() || "legacy-worker";
  const { matches, confidenceScore, blastRadius } = analyzeSignals(svc, input.logsOrNotes);

  const primary = matches[0];
  const secondary = matches[1];

  const detectedSignals =
    matches.length > 0
      ? matches.map((m) => m.tag)
      : ["GENERAL_ANOMALY", "TELEMETRY_REVIEW"];

  const rootCauseHypothesis = primary
    ? secondary
      ? `${primary.hypothesis} Compounding factor: ${secondary.hypothesis}`
      : primary.hypothesis
    : `Likely configuration drift, dependency degradation, or resource saturation on ${svc} triggered by recent traffic or release changes.`;

  const containmentActions: string[] = [];
  if (primary) containmentActions.push(primary.containment);
  if (secondary) containmentActions.push(secondary.containment);
  containmentActions.push(
    `Freeze non-essential deployments and audit recent config/flag changes on ${svc}.`
  );
  if (containmentActions.length < 3) {
    containmentActions.push(
      `Route non-critical traffic to a safe fallback or degraded mode while keeping ${svc} logs & metrics active.`
    );
  }

  const runbook: RunbookStep[] = [
    {
      step: 1,
      title: "Contain Blast Radius",
      phase: "CONTAIN",
      commandOrAction: primary
        ? `${primary.containment} (Confirm alert ownership for ${input.severity} on ${svc}.)`
        : `Throttle ingress or pause high-cost jobs on ${svc} and acknowledge ${input.severity} alert.`,
      rollbackTrigger: primary
        ? primary.rollbackTrigger
        : "Revert containment throttle if legitimate critical traffic is blocked.",
      verification: "Error acceleration halts and active blast radius is contained.",
    },
    {
      step: 2,
      title: "Isolate Root Signature",
      phase: "DIAGNOSE",
      commandOrAction: primary
        ? primary.step2Action
        : `Correlate error spikes, latency percentiles, and recent deploys/config edits on ${svc}.`,
      rollbackTrigger: "Pause deeper probes if diagnostic queries add load to production.",
      verification: primary
        ? primary.step2Verify
        : "Root cause or failing bottleneck is narrowed down with clear timestamps.",
    },
    {
      step: 3,
      title: "Execute Recovery & Drain",
      phase: "RECOVER",
      commandOrAction: `Apply targeted fix or rollback on ${svc}, then gradually ramp traffic and drain queued/pending backlog.`,
      rollbackTrigger: "Immediately roll back change if error rates or latency spike during ramp-up.",
      verification: "Service health, latency, queue lag, and error rates hold steady at baseline.",
    },
  ];

  const timelineDraft = [
    {
      offset: "T-15m",
      event: "Anomaly Onset",
      detail: `Symptoms reported on ${svc} (${input.severity}): ${
        input.logsOrNotes.trim().slice(0, 90) || "Elevated errors or latency observed."
      }`,
    },
    {
      offset: "T+0m",
      event: "Necros Ops Triage",
      detail: `Detected [${detectedSignals.join(", ")}] with ${confidenceScore}% signal confidence (${blastRadius} blast radius).`,
    },
    {
      offset: "T+5m",
      event: "Containment & Runbook",
      detail: containmentActions[0],
    },
    {
      offset: "T+15m",
      event: "Verification & Recovery",
      detail: "Confirm metrics normalize across all 3 runbook stages before closing incident.",
    },
  ];

  const postmortemSummary = [
    `**Service:** ${svc} (${input.severity}) | **Blast Radius:** ${blastRadius} | **Confidence:** ${confidenceScore}%`,
    `**Signals:** ${detectedSignals.join(", ")}`,
    `**Hypothesis:** ${rootCauseHypothesis}`,
    `**Next Follow-Up:** Add automated alerting, rate/retry caps, and load/chaos verification for ${svc}.`,
  ].join("\n");

  return {
    headline: `${input.severity} NECRO-TRIAGE • ${svc.toUpperCase()}`,
    confidenceScore,
    blastRadius,
    detectedSignals,
    rootCauseHypothesis,
    containmentActions,
    runbook,
    timelineDraft,
    postmortemSummary,
  };
}

export function formatReportAsMarkdown(input: TriageInput, report: TriageReport): string {
  const lines = [
    `# ${report.headline}`,
    `- **Service:** ${input.serviceName}`,
    `- **Severity:** ${input.severity}`,
    `- **Blast Radius:** ${report.blastRadius}`,
    `- **Signal Confidence:** ${report.confidenceScore}%`,
    `- **Detected Signals:** ${report.detectedSignals.join(", ")}`,
    ``,
    `## Root Cause Hypothesis`,
    report.rootCauseHypothesis,
    ``,
    `## Immediate Containment`,
    ...report.containmentActions.map((c, i) => `${i + 1}. ${c}`),
    ``,
    `## Recovery Runbook`,
    ...report.runbook.map(
      (r) =>
        `### Step ${r.step} [${r.phase}]: ${r.title}\n- **Action:** ${r.commandOrAction}\n- **Rollback Trigger:** ${r.rollbackTrigger}\n- **Verification:** ${r.verification}`
    ),
    ``,
    `## Incident Timeline Draft`,
    ...report.timelineDraft.map((t) => `- **${t.offset} — ${t.event}:** ${t.detail}`),
    ``,
    `## Postmortem Summary`,
    report.postmortemSummary,
  ];
  return lines.join("\n");
}

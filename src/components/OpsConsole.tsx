"use client";

import { useEffect, useState } from "react";
import { motion } from "framer-motion";
import {
  Terminal,
  ShieldAlert,
  CheckCircle2,
  Play,
  Copy,
  Check,
  Download,
  Sparkles,
  Activity,
  History,
  FileText,
  Radio,
  Pause,
  Zap,
  Flame,
  RotateCcw,
  Cpu,
} from "lucide-react";
import {
  SavedIncidentRecord,
  SeverityLevel,
  TriageReport,
} from "@/types/ops";
import {
  buildFallbackTriage,
  formatReportAsMarkdown,
  INCIDENT_PRESETS,
} from "@/lib/triage";

const SEVERITIES: SeverityLevel[] = ["SEV-1", "SEV-2", "SEV-3"];
const STORAGE_KEY = "necros_ops_history_v1";

const STREAM_LINES = [
  "[INFO] worker-pool heartbeat ok (active_consumers=12, pending_ack=410)",
  "[WARN] retry backoff=0ms triggered on payload batch #8841 (attempt=4/5)",
  "[ERROR] upstream timeout after 5000ms calling payment-auth internal endpoint",
  "[WARN] queue lag rose +340 msg/min on dead-letter-candidate topic",
  "[ERROR] HTTP 502 bad gateway returned on 3.4% of checkout requests",
  "[WARN] db connection pool utilization reached 92% (idle_in_tx=7)",
];

const DEAD_CODE = `// DEAD LEGACY WORKER (0ms tight loop, no max retries)
async function processJob(job: { id: string; shouldFail?: boolean }) {
  if (job.shouldFail) {
    throw new Error("UpstreamTimeoutError on " + job.id);
  }
  return { id: job.id, status: "COMPLETED" };
}

function runDeadQueue(jobs: { id: string; shouldFail?: boolean }[]) {
  for (const job of jobs) {
    // Crashes immediately on first failure without backoff or DLQ
    processJob(job);
  }
}`;

const RESURRECTED_CODE = `// RESURRECTED WORKER (capped retries + backoff + DLQ quarantine)
function runResurrectedQueue(jobs: { id: string; shouldFail?: boolean }[]) {
  const maxRetries = 2;
  const dlq: string[] = [];
  const recovered: string[] = [];

  for (const job of jobs) {
    let attempt = 0;
    let succeeded = false;
    while (attempt <= maxRetries) {
      attempt += 1;
      if (!job.shouldFail) {
        recovered.push(\`\${job.id} (ok on attempt \${attempt})\`);
        succeeded = true;
        break;
      }
    }
    if (!succeeded) {
      dlq.push(\`\${job.id} -> quarantined to DLQ after \${maxRetries} retries\`);
    }
  }
  return { recovered, dlq };
}`;

interface ResurrectionFrame {
  label: string;
  caption: string;
  progress: number;
}

function buildResurrectionFrames(
  serviceName: string,
  severity: SeverityLevel,
  signals: string[]
): ResurrectionFrame[] {
  const svc = serviceName.trim() || "legacy-worker";
  const sig = signals[0] || "SYSTEM_ANOMALY";

  return [
    {
      label: "FRAME 01 • CONTAINMENT LOCK",
      caption: `Isolating ${sig} and throttling ${svc} (${severity})`,
      progress: 28,
    },
    {
      label: "FRAME 02 • CORE REANIMATION",
      caption: `Spooling clean worker slots & clearing stale locks on ${svc}`,
      progress: 64,
    },
    {
      label: "FRAME 03 • HEARTBEAT LIVE",
      caption: `${svc} revived — draining queue & verifying latency SLOs`,
      progress: 100,
    },
  ];
}

export function OpsConsole() {
  const [serviceName, setServiceName] = useState("auth-queue-worker");
  const [severity, setSeverity] = useState<SeverityLevel>("SEV-2");
  const [logsOrNotes, setLogsOrNotes] = useState(
    "Job consumer retries spiked after config update; queue lag rising."
  );
  const [report, setReport] = useState<TriageReport>(() =>
    buildFallbackTriage({
      serviceName: "auth-queue-worker",
      severity: "SEV-2",
      logsOrNotes: "Job consumer retries spiked after config update; queue lag rising.",
    })
  );
  const [loading, setLoading] = useState(false);
  const [copiedMode, setCopiedMode] = useState<"runbook" | "postmortem" | null>(null);
  const [completedSteps, setCompletedSteps] = useState<number[]>([]);
  const [history, setHistory] = useState<SavedIncidentRecord[]>([]);
  const [streaming, setStreaming] = useState(false);
  const [streamCursor, setStreamCursor] = useState(0);
  const [playingReel, setPlayingReel] = useState(true);
  const [frameIndex, setFrameIndex] = useState(0);
  const [codeView, setCodeView] = useState<"dead" | "resurrected">("resurrected");
  const [liveOutput, setLiveOutput] = useState<string>(
    "READY: Click 'Run Live Output' to execute dead vs. resurrected worker."
  );

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as SavedIncidentRecord[];
        if (Array.isArray(parsed)) setHistory(parsed.slice(0, 6));
      }
    } catch {
      // Ignore storage read errors
    }
  }, []);

  useEffect(() => {
    if (!streaming) return;
    const timer = window.setInterval(() => {
      setStreamCursor((idx) => {
        const nextIdx = (idx + 1) % STREAM_LINES.length;
        const line = STREAM_LINES[nextIdx];
        setLogsOrNotes((prev) => (prev ? `${prev}\n${line}` : line));
        return nextIdx;
      });
    }, 1600);
    return () => window.clearInterval(timer);
  }, [streaming]);

  useEffect(() => {
    if (!playingReel) return;
    const reelTimer = window.setInterval(() => {
      setFrameIndex((prev) => (prev + 1) % 3);
    }, 1800);
    return () => window.clearInterval(reelTimer);
  }, [playingReel]);

  const triggerReelReplay = () => {
    setFrameIndex(0);
    setPlayingReel(true);
  };

  const handleRunLiveCode = (targetMode: "dead" | "resurrected" = codeView) => {
    setCodeView(targetMode);
    if (targetMode === "dead") {
      setLiveOutput(
        "[DEAD FAILED] Uncaught Error: UpstreamTimeoutError on job-8841 -> Worker crashed, queue stalled at 410 pending."
      );
      return;
    }
    setFrameIndex(2);
    setLiveOutput(
      "[RESURRECTED PASSED] recovered: [\"job-8840 (ok on attempt 1)\"] | dlq: [\"job-8841 -> quarantined to DLQ after 2 retries\"] | status: HEALTHY"
    );
  };

  const recordIncident = (
    nextInput: { serviceName: string; severity: SeverityLevel; logsOrNotes: string },
    nextReport: TriageReport
  ) => {
    const entry: SavedIncidentRecord = {
      id: `${Date.now()}`,
      timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
      input: nextInput,
      report: nextReport,
    };
    setHistory((prev) => {
      const updated = [
        entry,
        ...prev.filter(
          (item) =>
            item.input.serviceName !== nextInput.serviceName ||
            item.input.severity !== nextInput.severity
        ),
      ].slice(0, 6);
      try {
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(updated));
      } catch {
        // Ignore storage write errors
      }
      return updated;
    });
  };

  const applyPreset = (presetIndex: number) => {
    const preset = INCIDENT_PRESETS[presetIndex];
    if (!preset) return;
    const nextInput = {
      serviceName: preset.serviceName,
      severity: preset.severity,
      logsOrNotes: preset.logsOrNotes,
    };
    setServiceName(nextInput.serviceName);
    setSeverity(nextInput.severity);
    setLogsOrNotes(nextInput.logsOrNotes);
    setCompletedSteps([]);
    triggerReelReplay();
    const nextReport = buildFallbackTriage(nextInput);
    setReport(nextReport);
    recordIncident(nextInput, nextReport);
  };

  const handleInjectSpike = () => {
    const spikeLine = STREAM_LINES[streamCursor % STREAM_LINES.length];
    const nextLogs = logsOrNotes ? `${logsOrNotes}\n${spikeLine}` : spikeLine;
    setLogsOrNotes(nextLogs);
    setStreamCursor((c) => c + 1);
    triggerReelReplay();
    const nextReport = buildFallbackTriage({ serviceName, severity, logsOrNotes: nextLogs });
    setReport(nextReport);
    recordIncident({ serviceName, severity, logsOrNotes: nextLogs }, nextReport);
  };

  const loadSavedRecord = (rec: SavedIncidentRecord) => {
    setServiceName(rec.input.serviceName);
    setSeverity(rec.input.severity);
    setLogsOrNotes(rec.input.logsOrNotes);
    setReport(rec.report);
    setCompletedSteps([]);
    triggerReelReplay();
  };

  const toggleStep = (stepNum: number) => {
    setCompletedSteps((prev) =>
      prev.includes(stepNum) ? prev.filter((s) => s !== stepNum) : [...prev, stepNum]
    );
  };

  const handleRunTriage = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setCompletedSteps([]);
    const payload = { serviceName, severity, logsOrNotes };
    try {
      const res = await fetch("/api/triage", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = (await res.json()) as TriageReport;
      const fallback = buildFallbackTriage(payload);
      const merged: TriageReport = {
        ...fallback,
        ...data,
        confidenceScore: data.confidenceScore ?? fallback.confidenceScore,
        blastRadius: data.blastRadius ?? fallback.blastRadius,
        detectedSignals:
          Array.isArray(data.detectedSignals) && data.detectedSignals.length > 0
            ? data.detectedSignals
            : fallback.detectedSignals,
        timelineDraft:
          Array.isArray(data.timelineDraft) && data.timelineDraft.length > 0
            ? data.timelineDraft
            : fallback.timelineDraft,
        postmortemSummary: data.postmortemSummary || fallback.postmortemSummary,
      };
      setReport(merged);
      triggerReelReplay();
      recordIncident(payload, merged);
    } finally {
      setLoading(false);
    }
  };

  const handleCopyText = async (text: string, mode: "runbook" | "postmortem") => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedMode(mode);
      setTimeout(() => setCopiedMode(null), 2000);
    } catch {
      setCopiedMode(null);
    }
  };

  const handleDownloadMarkdown = () => {
    const md = formatReportAsMarkdown({ serviceName, severity, logsOrNotes }, report);
    const blob = new Blob([md], { type: "text/markdown;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${serviceName || "incident"}-triage-runbook.md`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const frames = buildResurrectionFrames(serviceName, severity, report.detectedSignals);
  const activeFrame = frames[frameIndex % frames.length];
  const barHeights = [28, 68, 46, 92, 58, 84, 40, 96, 62, 78, 44, 88];

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
      <div className="lg:col-span-5 space-y-5">
        <form
          onSubmit={handleRunTriage}
          className="rounded-2xl border border-slate-800 bg-[#0e131c] p-5 space-y-4 shadow-xl"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-mono uppercase tracking-wider text-sky-400">
              <Terminal className="h-4 w-4" />
              <span>Incident Input</span>
            </div>
            <span className="inline-flex items-center gap-1 rounded-full border border-orange-500/30 bg-orange-500/10 px-2.5 py-0.5 font-mono text-[10px] text-orange-300">
              <Sparkles className="h-3 w-3" />
              <span>FORENSICS v2</span>
            </span>
          </div>

          <div>
            <span className="block text-[11px] font-mono uppercase text-slate-400 mb-1.5">
              Quick Demo Scenarios
            </span>
            <div className="flex flex-wrap gap-1.5">
              {INCIDENT_PRESETS.map((preset, idx) => (
                <button
                  key={preset.label}
                  type="button"
                  onClick={() => applyPreset(idx)}
                  className="rounded-lg border border-slate-700/80 bg-[#07090d] px-2.5 py-1 text-[11px] font-mono text-slate-300 hover:border-sky-400 hover:text-sky-300 transition"
                >
                  {preset.label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-xs font-mono uppercase text-slate-400 mb-1.5">
              Target Service / System
            </label>
            <input
              type="text"
              required
              value={serviceName}
              onChange={(e) => setServiceName(e.target.value)}
              className="w-full rounded-xl border border-slate-700 bg-[#07090d] px-3.5 py-2.5 text-sm text-white focus:border-sky-400 focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-mono uppercase text-slate-400 mb-1.5">
              Severity
            </label>
            <div className="grid grid-cols-3 gap-2">
              {SEVERITIES.map((lvl) => (
                <button
                  key={lvl}
                  type="button"
                  onClick={() => setSeverity(lvl)}
                  className={`rounded-xl border py-2 text-xs font-mono font-bold transition ${
                    severity === lvl
                      ? "border-orange-400 bg-orange-500/15 text-orange-300"
                      : "border-slate-800 bg-[#07090d] text-slate-400 hover:border-slate-600"
                  }`}
                >
                  {lvl}
                </button>
              ))}
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between gap-2 mb-1.5">
              <label className="block text-xs font-mono uppercase text-slate-400">
                Logs / Symptoms
              </label>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setStreaming((s) => !s)}
                  className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[10px] font-mono transition ${
                    streaming
                      ? "border-emerald-400/60 bg-emerald-500/15 text-emerald-300"
                      : "border-slate-700 bg-[#07090d] text-slate-300 hover:border-sky-400"
                  }`}
                >
                  {streaming ? <Pause className="h-3 w-3" /> : <Radio className="h-3 w-3" />}
                  <span>{streaming ? "Pause Stream" : "Stream Logs"}</span>
                </button>
                <button
                  type="button"
                  onClick={handleInjectSpike}
                  className="inline-flex items-center gap-1 rounded-md border border-slate-700 bg-[#07090d] px-2 py-0.5 text-[10px] font-mono text-orange-300 hover:border-orange-400 transition"
                >
                  <Zap className="h-3 w-3" />
                  <span>Inject Line</span>
                </button>
              </div>
            </div>
            <textarea
              rows={5}
              value={logsOrNotes}
              onChange={(e) => setLogsOrNotes(e.target.value)}
              placeholder="Paste error lines, latency notes, or recent changes..."
              className="w-full rounded-xl border border-slate-700 bg-[#07090d] px-3.5 py-2.5 text-xs sm:text-sm font-mono text-white focus:border-sky-400 focus:outline-none"
            />
          </div>

          <button
            type="submit"
            disabled={loading}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-sky-500 px-4 py-3 text-sm font-bold text-slate-950 hover:bg-sky-400 transition disabled:opacity-60"
          >
            <Play className="h-4 w-4" />
            <span>{loading ? "Running Forensics..." : "Generate Triage Runbook"}</span>
          </button>
        </form>

        {history.length > 0 && (
          <div className="rounded-2xl border border-slate-800 bg-[#0e131c] p-4 space-y-2.5">
            <div className="flex items-center gap-2 text-xs font-mono uppercase tracking-wider text-slate-400">
              <History className="h-3.5 w-3.5 text-sky-400" />
              <span>Recent Session Triage</span>
            </div>
            <div className="space-y-1.5">
              {history.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => loadSavedRecord(item)}
                  className="w-full flex items-center justify-between rounded-xl border border-slate-800/80 bg-[#07090d] px-3 py-2 text-left text-xs hover:border-sky-500/60 transition"
                >
                  <div className="truncate pr-2">
                    <span className="font-mono text-orange-300 mr-2">{item.input.severity}</span>
                    <span className="font-medium text-white">{item.input.serviceName}</span>
                  </div>
                  <span className="font-mono text-[10px] text-slate-400 shrink-0">
                    {item.report.confidenceScore}% • {item.timestamp}
                  </span>
                </button>
              ))}
            </div>
          </div>
        )}

        <div className="rounded-2xl border border-slate-800 bg-[#0e131c] p-4 space-y-3 shadow-xl">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-mono uppercase tracking-wider text-orange-300">
              <Flame className="h-4 w-4 text-orange-400" />
              <span>Live Resurrection Reel</span>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setPlayingReel((p) => !p)}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-[#07090d] px-2 py-1 text-[10px] font-mono text-slate-200 hover:border-sky-400 transition"
              >
                {playingReel ? <Pause className="h-3 w-3 text-orange-400" /> : <Play className="h-3 w-3 text-emerald-400" />}
                <span>{playingReel ? "Pause" : "Play"}</span>
              </button>
              <button
                type="button"
                onClick={triggerReelReplay}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-[#07090d] px-2 py-1 text-[10px] font-mono text-sky-300 hover:border-sky-400 transition"
              >
                <RotateCcw className="h-3 w-3" />
                <span>Replay</span>
              </button>
            </div>
          </div>

          <div className="relative overflow-hidden rounded-xl border border-slate-800 bg-[#07090d] p-3.5 space-y-2.5">
            <div className="flex items-center justify-between text-[10px] font-mono">
              <span className="text-sky-300 font-bold">{activeFrame.label}</span>
              <span className="text-emerald-300">{activeFrame.progress}% REVIVED</span>
            </div>

            <div className="flex items-end justify-between gap-1 h-11 px-0.5">
              {barHeights.map((baseH, idx) => {
                const animatedH = playingReel
                  ? Math.max(18, ((baseH + frameIndex * 19 + idx * 7) % 92) + 8)
                  : Math.max(22, Math.round(baseH * 0.55));
                return (
                  <motion.div
                    key={idx}
                    animate={{ height: `${animatedH}%` }}
                    transition={{ duration: 0.45, ease: "easeInOut" }}
                    className={`flex-1 rounded-t ${
                      idx % 3 === frameIndex % 3
                        ? "bg-orange-400"
                        : "bg-sky-500/75"
                    }`}
                  />
                );
              })}
            </div>

            <div className="h-1.5 w-full rounded-full bg-slate-800 overflow-hidden">
              <motion.div
                animate={{ width: `${activeFrame.progress}%` }}
                transition={{ duration: 0.5 }}
                className="h-full bg-gradient-to-r from-sky-400 via-orange-400 to-emerald-400"
              />
            </div>

            <p className="text-xs text-slate-300 leading-relaxed">{activeFrame.caption}</p>

            <div className="pt-2 border-t border-slate-800/80 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-[10px] font-mono uppercase text-slate-400">
                  <Cpu className="h-3 w-3 text-sky-400" />
                  <span>Dead vs. Resurrected Code</span>
                </div>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => handleRunLiveCode("dead")}
                    className={`rounded px-2 py-0.5 text-[10px] font-mono border transition ${
                      codeView === "dead"
                        ? "border-red-400/60 bg-red-500/15 text-red-300"
                        : "border-slate-700 bg-[#0e131c] text-slate-400 hover:text-slate-200"
                    }`}
                  >
                    Dead (Fails)
                  </button>
                  <button
                    type="button"
                    onClick={() => handleRunLiveCode("resurrected")}
                    className={`rounded px-2 py-0.5 text-[10px] font-mono border transition ${
                      codeView === "resurrected"
                        ? "border-emerald-400/60 bg-emerald-500/15 text-emerald-300"
                        : "border-slate-700 bg-[#0e131c] text-slate-400 hover:text-slate-200"
                    }`}
                  >
                    Resurrected (Runs)
                  </button>
                </div>
              </div>

              <pre className="max-h-36 overflow-auto rounded-lg border border-slate-800 bg-[#0e131c] p-2.5 text-[10px] font-mono text-slate-200 leading-relaxed">
                {codeView === "dead" ? DEAD_CODE : RESURRECTED_CODE}
              </pre>

              <div className="rounded-lg border border-slate-800 bg-[#0e131c] p-2.5 text-[11px] font-mono text-emerald-300 leading-relaxed">
                {liveOutput}
              </div>
            </div>
          </div>
        </div>
      </div>

      <motion.div
        key={report.headline + report.rootCauseHypothesis}
        initial={{ opacity: 0.75, y: 6 }}
        animate={{ opacity: 1, y: 0 }}
        className="lg:col-span-7 space-y-4"
      >
        <div className="rounded-2xl border border-slate-800 bg-[#0e131c] p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-mono uppercase tracking-wider text-orange-400">
              <ShieldAlert className="h-4 w-4" />
              <span>{report.headline}</span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() =>
                  handleCopyText(
                    formatReportAsMarkdown({ serviceName, severity, logsOrNotes }, report),
                    "runbook"
                  )
                }
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-[#07090d] px-2.5 py-1 text-xs font-mono text-slate-200 hover:border-sky-400 transition"
              >
                {copiedMode === "runbook" ? (
                  <Check className="h-3.5 w-3.5 text-emerald-400" />
                ) : (
                  <Copy className="h-3.5 w-3.5 text-sky-400" />
                )}
                <span>{copiedMode === "runbook" ? "Copied MD" : "Copy Runbook"}</span>
              </button>
              <button
                type="button"
                onClick={() => handleCopyText(report.postmortemSummary, "postmortem")}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-[#07090d] px-2.5 py-1 text-xs font-mono text-slate-200 hover:border-purple-400 transition"
              >
                {copiedMode === "postmortem" ? (
                  <Check className="h-3.5 w-3.5 text-emerald-400" />
                ) : (
                  <FileText className="h-3.5 w-3.5 text-purple-400" />
                )}
                <span>{copiedMode === "postmortem" ? "Copied Summary" : "Copy Postmortem"}</span>
              </button>
              <button
                type="button"
                onClick={handleDownloadMarkdown}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-[#07090d] px-2.5 py-1 text-xs font-mono text-slate-200 hover:border-orange-400 transition"
              >
                <Download className="h-3.5 w-3.5 text-orange-400" />
                <span>Export .MD</span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 pt-1">
            <div className="rounded-xl border border-slate-800 bg-[#07090d] p-3">
              <div className="text-[10px] font-mono uppercase text-slate-400">Blast Radius</div>
              <div
                className={`font-mono text-sm font-bold mt-0.5 ${
                  report.blastRadius === "CRITICAL"
                    ? "text-red-400"
                    : report.blastRadius === "ELEVATED"
                    ? "text-orange-300"
                    : "text-emerald-300"
                }`}
              >
                {report.blastRadius}
              </div>
            </div>
            <div className="rounded-xl border border-slate-800 bg-[#07090d] p-3">
              <div className="text-[10px] font-mono uppercase text-slate-400">Signal Confidence</div>
              <div className="font-mono text-sm font-bold text-sky-300 mt-0.5">
                {report.confidenceScore}%
              </div>
            </div>
            <div className="col-span-2 sm:col-span-1 rounded-xl border border-slate-800 bg-[#07090d] p-3">
              <div className="text-[10px] font-mono uppercase text-slate-400">Active Signals</div>
              <div className="flex flex-wrap gap-1 mt-1">
                {report.detectedSignals.map((sig) => (
                  <span
                    key={sig}
                    className="rounded bg-sky-500/15 border border-sky-400/25 px-1.5 py-0.5 font-mono text-[10px] text-sky-200"
                  >
                    {sig}
                  </span>
                ))}
              </div>
            </div>
          </div>

          <p className="text-sm text-slate-200 leading-relaxed">{report.rootCauseHypothesis}</p>

          <div className="pt-2 border-t border-slate-800/80 space-y-2">
            <div className="text-xs font-mono uppercase text-slate-400">Immediate Containment</div>
            <ul className="space-y-1.5 text-sm text-slate-300">
              {report.containmentActions.map((item, idx) => (
                <li key={idx} className="flex items-start gap-2">
                  <span className="font-mono text-xs text-sky-400 mt-0.5">0{idx + 1}</span>
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>

        <div className="rounded-2xl border border-slate-800 bg-[#0e131c] p-5 space-y-3">
          <div className="flex items-center justify-between text-xs font-mono uppercase tracking-wider text-sky-400">
            <span>Recovery Runbook</span>
            <span className="text-slate-400">
              {completedSteps.length}/{report.runbook.length} VERIFIED
            </span>
          </div>

          <div className="space-y-3">
            {report.runbook.map((item) => {
              const done = completedSteps.includes(item.step);
              return (
                <button
                  key={item.step}
                  type="button"
                  onClick={() => toggleStep(item.step)}
                  className={`w-full text-left rounded-xl border p-4 space-y-1.5 transition ${
                    done
                      ? "border-emerald-500/50 bg-emerald-950/15"
                      : "border-slate-800/90 bg-[#07090d] hover:border-slate-700"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-sm text-white">
                      Step {item.step} [{item.phase}]: {item.title}
                    </span>
                    <CheckCircle2
                      className={`h-4 w-4 shrink-0 ${
                        done ? "text-emerald-400" : "text-slate-600"
                      }`}
                    />
                  </div>
                  <p className="text-xs text-slate-300 leading-relaxed">{item.commandOrAction}</p>
                  <p className="text-xs font-mono text-amber-300/90">
                    Rollback Trigger: {item.rollbackTrigger}
                  </p>
                  <p className="text-xs font-mono text-emerald-300/90">
                    Verify: {item.verification}
                  </p>
                </button>
              );
            })}
          </div>
        </div>

        <div className="rounded-2xl border border-slate-800 bg-[#0e131c] p-5 space-y-3">
          <div className="flex items-center gap-2 text-xs font-mono uppercase tracking-wider text-purple-300">
            <Activity className="h-4 w-4 text-purple-400" />
            <span>Incident Timeline Draft</span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {report.timelineDraft.map((t) => (
              <div
                key={t.offset}
                className="rounded-xl border border-slate-800/90 bg-[#07090d] p-3 space-y-1"
              >
                <div className="flex items-center justify-between text-xs font-mono">
                  <span className="text-orange-300 font-bold">{t.offset}</span>
                  <span className="text-slate-400">{t.event}</span>
                </div>
                <p className="text-xs text-slate-300 leading-relaxed">{t.detail}</p>
              </div>
            ))}
          </div>
        </div>
      </motion.div>
    </div>
  );
}

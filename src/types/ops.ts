export type SeverityLevel = "SEV-1" | "SEV-2" | "SEV-3";

export type BlastRadius = "CRITICAL" | "ELEVATED" | "CONTAINED";

export interface TriageInput {
  serviceName: string;
  severity: SeverityLevel;
  logsOrNotes: string;
}

export interface RunbookStep {
  step: number;
  title: string;
  phase: "CONTAIN" | "DIAGNOSE" | "RECOVER";
  commandOrAction: string;
  rollbackTrigger: string;
  verification: string;
}

export interface TimelineEntry {
  offset: string;
  event: string;
  detail: string;
}

export interface TriageReport {
  headline: string;
  confidenceScore: number;
  blastRadius: BlastRadius;
  detectedSignals: string[];
  rootCauseHypothesis: string;
  containmentActions: string[];
  runbook: RunbookStep[];
  timelineDraft: TimelineEntry[];
  postmortemSummary: string;
}

export interface SavedIncidentRecord {
  id: string;
  timestamp: string;
  input: TriageInput;
  report: TriageReport;
}

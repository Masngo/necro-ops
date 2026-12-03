import { NextRequest, NextResponse } from "next/server";
import { buildFallbackTriage } from "@/lib/triage";
import { TriageInput, TriageReport } from "@/types/ops";

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as Partial<TriageInput>;
    const input: TriageInput = {
      serviceName: (body.serviceName ?? "legacy-worker").trim(),
      severity:
        body.severity === "SEV-1" || body.severity === "SEV-2" || body.severity === "SEV-3"
          ? body.severity
          : "SEV-2",
      logsOrNotes: (body.logsOrNotes ?? "").trim(),
    };

    const apiKey = process.env.OPENAI_API_KEY;
    if (!apiKey) {
      return NextResponse.json(buildFallbackTriage(input));
    }

    const model = process.env.OPENAI_MODEL || "gpt-4o-mini";
    const response = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model,
        temperature: 0.3,
        response_format: { type: "json_object" },
        messages: [
          {
            role: "system",
            content:
              'You are Necros Ops, an incident and legacy-system triage assistant. Return ONLY valid JSON matching: { "headline": string, "rootCauseHypothesis": string, "containmentActions": string[], "runbook": [ { "step": number, "title": string, "commandOrAction": string, "verification": string } ] }',
          },
          {
            role: "user",
            content: JSON.stringify(input),
          },
        ],
      }),
    });

    if (!response.ok) {
      return NextResponse.json(buildFallbackTriage(input));
    }

    const data = await response.json();
    const content = data?.choices?.[0]?.message?.content;
    if (!content) {
      return NextResponse.json(buildFallbackTriage(input));
    }

    const parsed = JSON.parse(content) as Partial<TriageReport>;
    const fallback = buildFallbackTriage(input);

    return NextResponse.json({
      headline: parsed.headline || fallback.headline,
      rootCauseHypothesis: parsed.rootCauseHypothesis || fallback.rootCauseHypothesis,
      containmentActions:
        Array.isArray(parsed.containmentActions) && parsed.containmentActions.length > 0
          ? parsed.containmentActions
          : fallback.containmentActions,
      runbook:
        Array.isArray(parsed.runbook) && parsed.runbook.length > 0
          ? parsed.runbook
          : fallback.runbook,
    });
  } catch {
    return NextResponse.json(
      buildFallbackTriage({
        serviceName: "legacy-worker",
        severity: "SEV-2",
        logsOrNotes: "",
      })
    );
  }
}

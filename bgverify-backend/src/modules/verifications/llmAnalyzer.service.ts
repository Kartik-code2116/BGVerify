import config from '../../config';
import { logger } from '../../utils/logger';

export interface LlmObservationResult {
  observations: string;
  hiringRecommendation: string;
  mismatchHighlights: string[];
  source: 'llm' | 'heuristic';
}

function heuristicObservations(params: {
  candidateName: string;
  verificationType: string;
  result: string;
  summary: string;
  fieldComparisons: Array<{ field: string; submitted: string; found: string; isMatch: boolean }>;
  flags: string[];
  roleFit?: { fitScore?: number; verdict?: string; summary?: string };
}): LlmObservationResult {
  const mismatches = (params.fieldComparisons || []).filter((f) => !f.isMatch);
  const mismatchHighlights = mismatches.map(
    (f) => `${f.field}: submitted "${f.submitted}" vs found "${f.found}"`
  );
  if (params.flags?.length) {
    mismatchHighlights.push(...params.flags.slice(0, 4));
  }

  const observations = [
    `Analyst notes for ${params.candidateName} (${params.verificationType.replace(/_/g, ' ')}).`,
    params.summary,
    mismatches.length
      ? `${mismatches.length} field mismatch(es) require HR attention before a hire decision.`
      : 'Submitted claims aligned with collected evidence on this check.',
    params.roleFit?.summary ? `Role fit: ${params.roleFit.summary}` : '',
  ]
    .filter(Boolean)
    .join(' ');

  let hiringRecommendation = 'Proceed with remaining checks, then review the consolidated hiring report.';
  if (params.result === 'no_match' || params.result === 'partial_match') {
    hiringRecommendation = 'Do not hire on this check alone. Route to the review queue and request original documents.';
  } else if (params.result === 'match' && (params.roleFit?.fitScore || 70) >= 75) {
    hiringRecommendation = 'Clearance on this check supports a hire decision after the remaining package checks complete.';
  } else if (params.result === 'needs_review') {
    hiringRecommendation = 'Hold the offer until a human reviewer signs off on flagged items.';
  }

  return {
    observations,
    hiringRecommendation,
    mismatchHighlights,
    source: 'heuristic',
  };
}

export async function analyzeVerificationWithLlm(params: {
  candidateName: string;
  verificationType: string;
  result: string;
  summary: string;
  fieldComparisons: Array<{ field: string; submitted: string; found: string; isMatch: boolean }>;
  flags: string[];
  roleFit?: Record<string, any>;
  evidenceExcerpt?: string;
}): Promise<LlmObservationResult> {
  const fallback = heuristicObservations({
    candidateName: params.candidateName,
    verificationType: params.verificationType,
    result: params.result,
    summary: params.summary,
    fieldComparisons: params.fieldComparisons,
    flags: params.flags,
    roleFit: params.roleFit,
  });

  if (!config.llm.apiKey) {
    return fallback;
  }

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 18000);
    const response = await fetch(`${config.llm.baseUrl.replace(/\/$/, '')}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${config.llm.apiKey}`,
      },
      body: JSON.stringify({
        model: config.llm.model,
        temperature: 0.2,
        response_format: { type: 'json_object' },
        messages: [
          {
            role: 'system',
            content:
              'You are a background-verification analyst for an HR hiring platform. Use only the provided evidence. Do not invent government database results. Return JSON with keys: observations (string), hiringRecommendation (string), mismatchHighlights (string array). Keep observations under 120 words.',
          },
          {
            role: 'user',
            content: JSON.stringify({
              candidateName: params.candidateName,
              verificationType: params.verificationType,
              result: params.result,
              summary: params.summary,
              fieldComparisons: params.fieldComparisons,
              flags: params.flags,
              roleFit: params.roleFit || null,
              evidenceExcerpt: (params.evidenceExcerpt || '').slice(0, 2500),
            }),
          },
        ],
      }),
      signal: controller.signal,
    });
    clearTimeout(timeout);

    if (!response.ok) {
      logger.warn(`LLM analyzer HTTP ${response.status}; using heuristic observations`);
      return fallback;
    }

    const payload = (await response.json()) as any;
    const content = payload?.choices?.[0]?.message?.content;
    const parsed = typeof content === 'string' ? JSON.parse(content) : content;
    return {
      observations: String(parsed?.observations || fallback.observations),
      hiringRecommendation: String(parsed?.hiringRecommendation || fallback.hiringRecommendation),
      mismatchHighlights: Array.isArray(parsed?.mismatchHighlights)
        ? parsed.mismatchHighlights.map(String)
        : fallback.mismatchHighlights,
      source: 'llm',
    };
  } catch (err: any) {
    logger.warn(`LLM analyzer fallback: ${err.message}`);
    return fallback;
  }
}

export async function synthesizeHiringReportWithLlm(params: {
  candidateName: string;
  roleTitle: string;
  checks: Array<{ type: string; result: string; status: string; summary?: string }>;
  discrepancies: string[];
  roleFit?: Record<string, any>;
}): Promise<{ narrative: string; recommendation: string; source: 'llm' | 'heuristic' }> {
  const mismatchCount = params.discrepancies.length;
  const completed = params.checks.filter((c) => c.status === 'completed' || c.result === 'match').length;
  const heuristicNarrative = `${params.candidateName} was screened for "${params.roleTitle || 'the open role'}". ${completed}/${params.checks.length} checks completed. ${
    mismatchCount
      ? `${mismatchCount} discrepancy item(s) were flagged for HR review.`
      : 'No material mismatches were recorded on completed checks.'
  } ${params.roleFit?.summary || ''}`.trim();

  const heuristicRec =
    mismatchCount > 0
      ? 'Hold hiring until flagged discrepancies are cleared in the review queue.'
      : 'Package is clear on completed checks. HR may proceed to offer subject to remaining policy checks.';

  if (!config.llm.apiKey) {
    return { narrative: heuristicNarrative, recommendation: heuristicRec, source: 'heuristic' };
  }

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 18000);
    const response = await fetch(`${config.llm.baseUrl.replace(/\/$/, '')}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${config.llm.apiKey}`,
      },
      body: JSON.stringify({
        model: config.llm.model,
        temperature: 0.2,
        response_format: { type: 'json_object' },
        messages: [
          {
            role: 'system',
            content:
              'Summarize a candidate background-verification package for an HR manager. Use only provided facts. JSON keys: narrative, recommendation. Max 140 words in narrative.',
          },
          { role: 'user', content: JSON.stringify(params) },
        ],
      }),
      signal: controller.signal,
    });
    clearTimeout(timeout);
    if (!response.ok) {
      return { narrative: heuristicNarrative, recommendation: heuristicRec, source: 'heuristic' };
    }
    const payload = (await response.json()) as any;
    const content = payload?.choices?.[0]?.message?.content;
    const parsed = typeof content === 'string' ? JSON.parse(content) : content;
    return {
      narrative: String(parsed?.narrative || heuristicNarrative),
      recommendation: String(parsed?.recommendation || heuristicRec),
      source: 'llm',
    };
  } catch {
    return { narrative: heuristicNarrative, recommendation: heuristicRec, source: 'heuristic' };
  }
}

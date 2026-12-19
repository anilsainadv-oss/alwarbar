import { NextResponse } from 'next/server';
import { getCurrentUser, assertAuthenticated } from '@/lib/auth/guards';
import { rateLimiter } from '@/lib/security/rate-limit';
import { legalResearchRepository } from '@/lib/db/repositories/legal-research';
import { z } from 'zod';

export const dynamic = 'force-dynamic';

const requestSchema = z.object({
  mode: z.enum(['analyze', 'chat', 'translate']),
  document_id: z.string().optional(),
  citation: z.string().optional(),
  full_text: z.string().optional(),
  paragraphs_to_translate: z.array(z.string()).max(30).optional(),
  batch_index: z.number().int().min(0).optional(),
  question: z.string().max(1500).optional(),
  language: z.enum(['en', 'hi']).optional().default('en'),
  history: z
    .array(
      z.object({
        role: z.enum(['user', 'assistant']),
        content: z.string().max(3000)
      })
    )
    .optional()
});

type JudgmentSectionRole =
  | 'facts'
  | 'issues'
  | 'petitioner_arguments'
  | 'respondent_arguments'
  | 'analysis_of_law'
  | 'precedent_analysis'
  | 'court_reasoning'
  | 'conclusion';

interface JudgmentAnalysisResult {
  held_en: string;
  held_hi: string;
  relief_outcome: string;
  statutes_applied: string[];
  key_precedents_cited: string[];
  courtroom_points_en: string[];
  courtroom_points_hi: string[];
  sections: Record<JudgmentSectionRole, number[]>; // 1-based paragraph indices
  provider: string;
}

const analysisCache = new Map<string, JudgmentAnalysisResult>();
const translationCache = new Map<string, string[]>();

function splitJudgmentIntoParagraphs(fullText: string): string[] {
  const clean = (fullText || '').replace(/\r\n/g, '\n').trim();
  if (!clean) return [];
  // Split on double newlines or numbered legal paragraphs / [Page N] markers
  const rawBlocks = clean
    .split(/\n{2,}|(?=\[Page\s+\d+\])|(?=\n\s*\d{1,3}\.\s+[A-Z])/g)
    .map(p => p.replace(/\n+/g, ' ').replace(/\s+/g, ' ').trim())
    .filter(p => p.length > 25);

  if (rawBlocks.length >= 3) return rawBlocks.slice(0, 120);

  // Fallback: split by single newlines or ~450-char sentences
  const lineBlocks = clean
    .split(/\n+/)
    .map(p => p.trim())
    .filter(p => p.length > 20);
  return lineBlocks.slice(0, 120);
}

function resolveGeminiConfig() {
  const apiKey = (process.env.AI_API_KEY || process.env.GEMINI_API_KEY || '').trim();
  const configured = (process.env.AI_MODEL_NAME || '').trim();
  const primary =
    !configured || configured === 'gemini-1.5-flash' || configured === 'gemini-2.5-flash'
      ? 'gemini-flash-latest'
      : configured;
  const models = Array.from(new Set([primary, 'gemini-3.5-flash-lite', 'gemini-3.5-flash']));
  return { apiKey, model: primary, models };
}

async function callGeminiGenerateContent(
  apiKey: string,
  models: string[],
  payload: Record<string, any>
): Promise<{ ok: boolean; status: number; modelUsed: string; data?: any; errorText?: string }> {
  let lastStatus = 500;
  let lastError = '';
  for (const m of models) {
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const res = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(m)}:generateContent?key=${encodeURIComponent(apiKey)}`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
            signal: AbortSignal.timeout(25000)
          }
        );
        if (res.ok) {
          return { ok: true, status: res.status, modelUsed: m, data: await res.json() };
        }
        lastStatus = res.status;
        lastError = await res.text().catch(() => '');
        if ((res.status === 503 || res.status === 429) && attempt === 0) {
          await new Promise(r => setTimeout(r, 1200));
          continue;
        }
        break; // Move to next fallback model on 503/429/404
      } catch (err: any) {
        lastStatus = 504;
        lastError = err?.message || 'Network timeout';
        if (attempt === 0) {
          await new Promise(r => setTimeout(r, 1000));
          continue;
        }
      }
    }
  }
  return { ok: false, status: lastStatus, modelUsed: models[models.length - 1], errorText: lastError };
}

function buildFallbackAnalysis(paragraphs: string[], citation: string): JudgmentAnalysisResult {
  const sections: Record<JudgmentSectionRole, number[]> = {
    facts: [],
    issues: [],
    petitioner_arguments: [],
    respondent_arguments: [],
    analysis_of_law: [],
    precedent_analysis: [],
    court_reasoning: [],
    conclusion: []
  };

  paragraphs.forEach((p, idx) => {
    const n = idx + 1;
    const low = p.toLowerCase();
    if (/\b(appeal\s+is\s+(allowed|dismissed)|writ\s+petition\s+is\s+(allowed|dismissed)|ordered\s+accordingly|disposed\s+of|no\s+order\s+as\s+to\s+costs)\b/i.test(low)) {
      sections.conclusion.push(n);
    } else if (/\b(learned\s+counsel\s+for\s+the\s+(appellant|petitioner)|submitted\s+on\s+behalf\s+of\s+the\s+(appellant|petitioner))\b/i.test(low)) {
      sections.petitioner_arguments.push(n);
    } else if (/\b(learned\s+counsel\s+for\s+the\s+respondent|per\s+contra|opposed\s+by)\b/i.test(low)) {
      sections.respondent_arguments.push(n);
    } else if (/\b(relied\s+upon|cited|v\.|vs\.|supreme\s+court\s+in|high\s+court\s+in)\b/i.test(low)) {
      sections.precedent_analysis.push(n);
    } else if (/\b(section\s+\d+|article\s+\d+|order\s+\d+|rule\s+\d+|act,\s*\d{4})\b/i.test(low)) {
      sections.analysis_of_law.push(n);
    } else if (/\b(question\s+(arises|for\s+consideration)|issue\s+involved|whether)\b/i.test(low)) {
      sections.issues.push(n);
    } else if (idx < Math.max(3, Math.floor(paragraphs.length * 0.25))) {
      sections.facts.push(n);
    } else {
      sections.court_reasoning.push(n);
    }
  });

  const lastPara = paragraphs[paragraphs.length - 1] || '';
  return {
    held_en: `Analysis for ${citation}: ${lastPara.slice(0, 260) || paragraphs[0]?.slice(0, 260) || 'Judgment on record.'}`,
    held_hi: `${citation} का सारांश: न्यायालय ने तथ्यों एवं विधिक प्रावधानों के आधार पर निर्णय पारित किया।`,
    relief_outcome: 'See Conclusion',
    statutes_applied: [],
    key_precedents_cited: [],
    courtroom_points_en: [
      `Cite ${citation} and refer directly to the concluding reasoning paragraphs.`
    ],
    courtroom_points_hi: [
      `${citation} का हवाला देते हुए न्यायालय के निष्कर्ष पैराग्राफ का उल्लेख करें।`
    ],
    sections,
    provider: 'deterministic_structural_fallback'
  };
}

export async function POST(req: Request) {
  try {
    const user = await getCurrentUser();
    assertAuthenticated(user);

    const limitCheck = rateLimiter.check(`analyze_judgment_${user.id}`, 30, 60);
    if (!limitCheck.allowed) {
      return NextResponse.json(
        { error: 'Rate limit exceeded (30 requests/min). Please wait a moment.' },
        { status: 429 }
      );
    }

    const body = await req.json();
    const parsed = requestSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.errors[0]?.message || 'Invalid payload' }, { status: 400 });
    }

    const { mode, document_id, citation, full_text, paragraphs_to_translate, batch_index, question, language, history } = parsed.data;
    const { apiKey, models } = resolveGeminiConfig();

    // -------------------------------------------------------------------------
    // MODE 0: TRANSLATE PARAGRAPH BATCH TO SIMPLE LEGAL HINDI
    // -------------------------------------------------------------------------
    if (mode === 'translate') {
      const items = paragraphs_to_translate || [];
      if (items.length === 0) {
        return NextResponse.json({ success: true, translated: [] });
      }
      const cacheKey = `${document_id || citation || 'doc'}:hi:${batch_index ?? 0}:${items.length}`;
      const cachedTrans = translationCache.get(cacheKey);
      if (cachedTrans) {
        return NextResponse.json({ success: true, translated: cachedTrans, cached: true });
      }
      if (!apiKey) {
        return NextResponse.json({ error: 'Gemini API key not configured for translation.' }, { status: 503 });
      }

      const numbered = items.map((t, i) => `[${i}] ${t.slice(0, 1200)}`).join('\n\n');
      const transPrompt = `Translate each numbered Indian court judgment paragraph into clear, concise, faithful Hindi (सरल विधिक हिंदी). Keep citations, act names, sections, dates, and point numbers unchanged.
Return ONLY valid JSON: {"translated":["..."]} with EXACTLY ${items.length} strings in the same order.

${numbered}`;

      // Prioritize fastest Flash-Lite model for low-latency batch translation
      const fastModels = Array.from(new Set(['gemini-3.5-flash-lite', ...models]));
      const tRes = await callGeminiGenerateContent(apiKey, fastModels, {
        contents: [{ parts: [{ text: transPrompt }] }],
        generationConfig: { responseMimeType: 'application/json', temperature: 0.1 }
      });

      if (!tRes.ok) {
        return NextResponse.json({ error: `Translation unavailable (HTTP ${tRes.status}).` }, { status: 502 });
      }
      const rawTxt = (tRes.data?.candidates?.[0]?.content?.parts?.[0]?.text || '').trim();
      const cleanedTxt = rawTxt.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();
      let parsedJson: { translated?: unknown[] } | null = null;
      try {
        parsedJson = JSON.parse(cleanedTxt);
      } catch {
        return NextResponse.json({ error: 'Translation format error. Please retry.' }, { status: 502 });
      }
      const translated: string[] = Array.isArray(parsedJson?.translated)
        ? parsedJson.translated.map((s: unknown, idx: number) => (typeof s === 'string' && s.trim() ? s.trim() : items[idx]))
        : items;
      translationCache.set(cacheKey, translated);
      return NextResponse.json({ success: true, translated, modelUsed: tRes.modelUsed, cached: false });
    }

    let rawText = (full_text || '').trim();
    let docCitation = citation || 'Judgment';
    if (document_id && !document_id.startsWith('dyn-')) {
      const dbDoc = await legalResearchRepository.getDocumentById(document_id);
      if (dbDoc) {
        if ((dbDoc as any).full_text && (dbDoc as any).full_text.length > rawText.length) {
          rawText = (dbDoc as any).full_text;
        }
        if (dbDoc.citation) docCitation = dbDoc.citation;
      }
    }

    if (!rawText || rawText.length < 40) {
      return NextResponse.json({ error: 'Judgment full text not available for analysis.' }, { status: 400 });
    }

    const paragraphs = splitJudgmentIntoParagraphs(rawText);

    // -------------------------------------------------------------------------
    // MODE 1: EXECUTIVE HEADNOTE + 8-PART COLOR HIGHLIGHTER
    // -------------------------------------------------------------------------
    if (mode === 'analyze') {
      const cacheKey = `${document_id || docCitation}:${paragraphs.length}`;
      const cached = analysisCache.get(cacheKey);
      if (cached) {
        return NextResponse.json({ success: true, analysis: cached, paragraphs, cached: true });
      }

      if (!apiKey) {
        const fallback = buildFallbackAnalysis(paragraphs, docCitation);
        return NextResponse.json({ success: true, analysis: fallback, paragraphs, cached: false });
      }

      const numberedText = paragraphs
        .slice(0, 75)
        .map((p, i) => `[P${i + 1}] ${p.slice(0, 700)}`)
        .join('\n');

      const prompt = `You are a Senior Indian Legal Research Analyst helping an advocate prepare for court arguments.
Analyze the following judgment (${docCitation}) which is split into numbered paragraphs [P1]..[P${Math.min(paragraphs.length, 75)}].

Return ONLY valid JSON with these exact keys:
{
  "held_en": "2-3 sentence crisp Ratio Decidendi (what the court held) in clear legal English.",
  "held_hi": "2-3 sentence crisp Ratio Decidendi in simple Hindi (सरल विधिक हिंदी) for district/high court advocates.",
  "relief_outcome": "Short outcome label e.g. Appeal Allowed / Appeal Dismissed / Petition Disposed / Remanded",
  "statutes_applied": ["Exact Act & Section referenced, e.g. Order 39 Rule 1 & 2 CPC"],
  "key_precedents_cited": ["Important case citations discussed in the judgment"],
  "courtroom_points_en": ["3 practical oral argument bullet points an advocate can cite in court"],
  "courtroom_points_hi": ["3 practical oral argument bullet points in Hindi"],
  "sections": {
    "facts": [1, 2],
    "issues": [3],
    "petitioner_arguments": [4],
    "respondent_arguments": [5],
    "analysis_of_law": [6],
    "precedent_analysis": [7],
    "court_reasoning": [8, 9],
    "conclusion": [10]
  }
}

Rules:
- Every integer in "sections" must be a valid 1-based paragraph number from [P1]..[P${Math.min(paragraphs.length, 75)}].
- Never invent citations or statutes not present in the text.

JUDGMENT PARAGRAPHS:
${numberedText}`;

      try {
        const res = await callGeminiGenerateContent(apiKey, models, {
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: {
            responseMimeType: 'application/json',
            temperature: 0.1
          }
        });

        if (res.ok) {
          const data = res.data;
          const txt = data?.candidates?.[0]?.content?.parts?.[0]?.text;
          if (txt) {
            const p = JSON.parse(txt);
            const cleanIndices = (arr: unknown) =>
              Array.isArray(arr)
                ? arr.filter((n): n is number => typeof n === 'number' && n >= 1 && n <= paragraphs.length)
                : [];
            const analysis: JudgmentAnalysisResult = {
              held_en: p.held_en || '',
              held_hi: p.held_hi || '',
              relief_outcome: p.relief_outcome || 'Judgment on Record',
              statutes_applied: Array.isArray(p.statutes_applied) ? p.statutes_applied.slice(0, 12) : [],
              key_precedents_cited: Array.isArray(p.key_precedents_cited) ? p.key_precedents_cited.slice(0, 12) : [],
              courtroom_points_en: Array.isArray(p.courtroom_points_en) ? p.courtroom_points_en.slice(0, 6) : [],
              courtroom_points_hi: Array.isArray(p.courtroom_points_hi) ? p.courtroom_points_hi.slice(0, 6) : [],
              sections: {
                facts: cleanIndices(p.sections?.facts),
                issues: cleanIndices(p.sections?.issues),
                petitioner_arguments: cleanIndices(p.sections?.petitioner_arguments),
                respondent_arguments: cleanIndices(p.sections?.respondent_arguments),
                analysis_of_law: cleanIndices(p.sections?.analysis_of_law),
                precedent_analysis: cleanIndices(p.sections?.precedent_analysis),
                court_reasoning: cleanIndices(p.sections?.court_reasoning),
                conclusion: cleanIndices(p.sections?.conclusion)
              },
              provider: `google_${res.modelUsed}`
            };
            analysisCache.set(cacheKey, analysis);
            return NextResponse.json({ success: true, analysis, paragraphs, cached: false });
          }
        }
      } catch (err) {
        console.warn('[analyze-judgment] Gemini analyze failed, using structural fallback:', err);
      }

      const fallback = buildFallbackAnalysis(paragraphs, docCitation);
      return NextResponse.json({ success: true, analysis: fallback, paragraphs, cached: false });
    }

    // -------------------------------------------------------------------------
    // MODE 2: TALK WITH THIS JUDGMENT (GROUNDED Q&A + COUNTER-ARGUMENT)
    // -------------------------------------------------------------------------
    if (!question || question.trim().length < 2) {
      return NextResponse.json({ error: 'Question must be at least 2 characters.' }, { status: 400 });
    }

    if (!apiKey) {
      return NextResponse.json({
        success: true,
        answer: `AI key not configured. Relevant excerpt from ${docCitation}: ${paragraphs[0]?.slice(0, 350) || ''}`,
        provider: 'offline_fallback'
      });
    }

    const contextText = paragraphs
      .slice(0, 80)
      .map((p, i) => `[P${i + 1}] ${p}`)
      .join('\n\n')
      .slice(0, 32000);

    const histText = (history || [])
      .slice(-4)
      .map(m => `${m.role.toUpperCase()}: ${m.content}`)
      .join('\n');

    const chatPrompt = `You are a Senior Legal Research Assistant helping an advocate analyze THIS SPECIFIC JUDGMENT (${docCitation}).
Answer strictly from the judgment text below. Always cite paragraph numbers like [P4] when stating facts, arguments, or holdings.
Respond in ${language === 'hi' ? 'clear Hindi (सरल विधिक हिंदी)' : 'clear Legal English'}.
If the judgment does not mention something, state clearly that it is not discussed in this judgment.

${histText ? `PREVIOUS CHAT:\n${histText}\n\n` : ''}JUDGMENT TEXT:
${contextText}

ADVOCATE QUESTION:
"${question.trim()}"`;

    const chatRes = await callGeminiGenerateContent(apiKey, models, {
      contents: [{ parts: [{ text: chatPrompt }] }],
      generationConfig: { temperature: 0.15 }
    });

    if (!chatRes.ok) {
      return NextResponse.json(
        { error: `AI server busy (HTTP ${chatRes.status}). Please retry in a few seconds.` },
        { status: 502 }
      );
    }

    const chatData = chatRes.data;
    const answer = chatData?.candidates?.[0]?.content?.parts?.[0]?.text || 'No response generated.';
    return NextResponse.json({ success: true, answer, provider: `google_${chatRes.modelUsed}` });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Judgment analysis failed';
    const status = msg.includes('UNAUTHORIZED') || msg.includes('Authentication') ? 401 : 500;
    return NextResponse.json({ error: msg }, { status });
  }
}

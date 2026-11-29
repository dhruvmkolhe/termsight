import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  buildSentenceWindowIndex,
  classifyDomain,
  detectSections,
  executeRagQuery,
  searchSentenceWindows,
  synthesizeRagAnswer,
  tokenizeLegalSentences,
} from '../ragEngine';
import { RAG_PRESET_CONTRACTS } from '../../constants/ragContracts';
import ragQueryHandler from '../../../api/rag-query.js';

const SAMPLE_LEGAL_TEXT = `
SECTION 1. DEFINITIONS AND SCOPE
This Master Agreement is entered into by CloudCorp Inc. and Customer. The platform is provided as an enterprise service.

SECTION 2. FEES AND PAYMENT TERMS
Customer shall pay all subscription fees within thirty (30) days of invoice date. Any overdue payments shall accrue interest at 1.5% per month. Late fees apply immediately.

SECTION 3. INDEMNIFICATION AND LIABILITIES
Customer shall defend, indemnify, and hold harmless CloudCorp Inc. against all third-party claims, liabilities, and defense legal costs. CloudCorp's aggregate liability under this agreement shall be strictly capped at $100.00.

SECTION 4. TERM AND TERMINATION
Either party may terminate this agreement upon sixty (60) days written notice. Upon termination, all licenses granted hereunder shall immediately cease.
`;

describe('RAG Engine & Sentence Window Parsing', () => {
  it('should tokenize sentences without breaking on abbreviations or clause numbers', () => {
    const text = 'CloudCorp Inc. provides services under Sec. 4.1 for $5,000.00 per month. Customer agrees to pay promptly.';
    const sentences = tokenizeLegalSentences(text);
    expect(sentences.length).toBe(2);
    expect(sentences[0].text).toContain('CloudCorp Inc.');
    expect(sentences[0].text).toContain('$5,000.00');
    expect(sentences[1].text).toContain('Customer agrees to pay promptly.');
  });

  it('should detect legal section headings accurately', () => {
    const sections = detectSections(SAMPLE_LEGAL_TEXT);
    expect(sections.length).toBeGreaterThanOrEqual(4);
    expect(sections[0].title).toContain('SECTION 1');
    expect(sections[1].title).toContain('SECTION 2');
  });

  it('should classify legal domains correctly', () => {
    expect(classifyDomain('Customer shall indemnify and hold harmless the company.')).toBe('indemnity');
    expect(classifyDomain('The total cumulative liability is capped at $500.')).toBe('liability');
    expect(classifyDomain('Either party may terminate this agreement with 30 days notice.')).toBe('termination');
    expect(classifyDomain('Invoices are payable net 30 days with interest.')).toBe('payment_fees');
    expect(classifyDomain('All disputes shall be settled by binding arbitration in New York.')).toBe('dispute_arbitration');
  });

  it('should build sentence window index with focal and surrounding context', () => {
    const index = buildSentenceWindowIndex(SAMPLE_LEGAL_TEXT, 2, 'Test Contract');
    expect(index.sentenceCount).toBeGreaterThanOrEqual(7);
    expect(index.windows.length).toBe(index.sentenceCount);

    const firstWindow = index.windows[0];
    expect(firstWindow.focalSentence).toBeDefined();
    expect(firstWindow.windowText).toBeDefined();
    expect(firstWindow.windowSentences.length).toBeGreaterThanOrEqual(1);
    expect(firstWindow.lineNumber).toBeGreaterThanOrEqual(1);
  });

  it('should execute hybrid retrieval for termination queries', () => {
    const index = buildSentenceWindowIndex(SAMPLE_LEGAL_TEXT, 2, 'Test Contract');
    const results = searchSentenceWindows('Summarize the termination clause and cancellation notice', index, 3);

    expect(results.length).toBeGreaterThan(0);
    const topResult = results[0];
    expect(topResult.domainCategory).toBe('termination');
    expect(topResult.focalSentence.toLowerCase()).toContain('terminate');
    expect(topResult.relevanceScore).toBeGreaterThan(50);
  });

  it('should execute hybrid retrieval for indemnity queries', () => {
    const index = buildSentenceWindowIndex(SAMPLE_LEGAL_TEXT, 2, 'Test Contract');
    const results = searchSentenceWindows('Identify indemnity liabilities and hold harmless', index, 3);

    expect(results.length).toBeGreaterThan(0);
    const topResult = results[0];
    expect(topResult.domainCategory).toBe('indemnity');
    expect(topResult.focalSentence.toLowerCase()).toContain('indemnif');
  });

  it('should synthesize legal answers with risk verdict and actionable advice', () => {
    const index = buildSentenceWindowIndex(SAMPLE_LEGAL_TEXT, 2, 'Test Contract');
    const results = searchSentenceWindows('What are the indemnity obligations?', index, 3);
    const synthesized = synthesizeRagAnswer('What are the indemnity obligations?', results, 'Test Contract', performance.now());

    expect(synthesized.riskVerdict).toBeDefined();
    expect(synthesized.answer).toContain('Indemnity');
    expect(synthesized.actionableAdvice).toBeDefined();
    expect(synthesized.keyInsights.length).toBeGreaterThan(0);
    expect(synthesized.synthesisMode).toBe('local-hybrid');
  });

  it('preserves exact 1-to-1 startChar/endChar offsets and lineNumbers in rawText across abbreviations and decimals', () => {
    const msa = RAG_PRESET_CONTRACTS[0].text;
    const index = buildSentenceWindowIndex(msa, 2, 'Enterprise MSA');

    for (const win of index.windows) {
      const sliced = msa.slice(win.startChar, win.endChar).replace(/\s+/g, ' ').trim();
      expect(sliced).toBe(win.focalSentence);
      const expectedLine = (msa.slice(0, win.startChar).match(/\n/g) || []).length + 1;
      expect(win.lineNumber).toBe(expectedLine);
    }
  });

  it('does not treat lowercase colon prose or metadata lines as section headings', () => {
    const text = `Effective Date: January 15, 2025
Parties: CloudScale Inc. and Customer

SECTION 1. USAGE RULES
Customer covenants that it shall not, directly or indirectly:
(a) reverse engineer the service.`;
    const sections = detectSections(text);
    expect(sections.map((s) => s.title)).toEqual(['SECTION 1. USAGE RULES']);
  });

  it('retrieves AI model training clauses using short tokens (AI, IP) and classifies them as ip_ownership', () => {
    const msa = RAG_PRESET_CONTRACTS[0].text;
    const index = buildSentenceWindowIndex(msa, 2, 'Enterprise MSA');
    const results = searchSentenceWindows('Can they train AI on my data?', index, 3);

    expect(results.length).toBeGreaterThan(0);
    expect(results[0].focalSentence.toLowerCase()).toContain('artificial intelligence');
    expect(results[0].domainCategory).toBe('ip_ownership');

    const synthesized = synthesizeRagAnswer('Can they train AI on my data?', results, 'Enterprise MSA', performance.now());
    expect(synthesized.riskVerdict).toBe('HIGH RISK');
  });

  it('does not index Markdown bold/numbered headings as focal sentences and cites true section titles', () => {
    const mdContract = `**1. Data Collection and Privacy**
We reserve the right to collect, store, analyze, and share user activity, uploaded documents, prompts, and generated outputs with our affiliates, advertising partners, and third-party service providers.

**2. Unilateral Changes**
We may modify, suspend, or discontinue any feature, pricing structure, or provision of these terms at any time without prior notice. Continued use of the platform constitutes acceptance of all updated terms.

**3. Limitation of Liability**
Our total liability for any claim arising from the use of our services shall not exceed the amount paid by the user during the preceding 30 days.

**4. Indemnification**
You agree to indemnify, defend, and hold harmless the company, its directors, employees, affiliates, and partners against any claims, damages, legal expenses, or losses arising from your use of the platform, including claims resulting from content generated by our AI system.

**5. Account Termination**
We reserve the right to suspend or permanently terminate your account at our sole discretion, without prior notice, explanation, or refund of any prepaid subscription fees.`;

    const index = buildSentenceWindowIndex(mdContract, 2, 'Markdown ToS');
    // Ensure no focal sentence is a bare heading or contains raw markdown "**"
    for (const win of index.windows) {
      expect(win.focalSentence).not.toContain('**');
      expect(win.focalSentence).not.toMatch(/^(?:\d+\.\s*)?(?:Indemnification|Limitation of Liability|Account Termination|Unilateral Changes)$/i);
    }

    const indemnityResults = searchSentenceWindows('Identify indemnity liabilities', index, 3);
    expect(indemnityResults[0].sectionTitle).toBe('4. Indemnification');
    expect(indemnityResults[0].focalSentence).toContain('You agree to indemnify, defend, and hold harmless');

    const unilateralWin = index.windows.find((w) => w.focalSentence.includes('modify, suspend, or discontinue'));
    expect(unilateralWin?.sectionTitle).toBe('2. Unilateral Changes');
    expect(unilateralWin?.domainCategory).toBe('unilateral_changes');
  });

  it('returns empty retrieval and explicit no-match message for unrelated queries', () => {
    const index = buildSentenceWindowIndex(SAMPLE_LEGAL_TEXT, 2, 'Test Contract');
    const results = searchSentenceWindows('quantum banana spaceship recipe', index, 3);
    expect(results).toEqual([]);

    const synthesized = synthesizeRagAnswer('quantum banana spaceship recipe', results, 'Test Contract', performance.now());
    expect(synthesized.answer).toContain('No relevant clauses');
    expect(synthesized.retrievedWindows).toEqual([]);
  });
});

describe('executeRagQuery & /api/rag-query integration', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('falls back to local-hybrid synthesis when server returns { fallback: true }', async () => {
    const index = buildSentenceWindowIndex(SAMPLE_LEGAL_TEXT, 2, 'Test Contract');
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response(JSON.stringify({ fallback: true, reason: 'no_llm_configured' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        })
      )
    );

    const res = await executeRagQuery('What are the indemnity obligations?', index, true, 'en');
    expect(res.synthesisMode).toBe('local-hybrid');
    expect(res.answer).toContain('Indemnity');
    expect(res.retrievedWindows.length).toBeGreaterThan(0);
  });

  it('normalizes and uses server-ai response when LLM succeeds', async () => {
    const index = buildSentenceWindowIndex(SAMPLE_LEGAL_TEXT, 2, 'Test Contract');
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            answer: 'Customer must indemnify CloudCorp Inc. under Section 3.',
            riskVerdict: 'HIGH RISK',
            confidenceScore: 93,
            keyInsights: ['One-sided third-party indemnity obligation.'],
            actionableAdvice: 'Make indemnification mutual.',
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        )
      )
    );

    const res = await executeRagQuery('What are the indemnity obligations?', index, true, 'en');
    expect(res.synthesisMode).toBe('server-ai');
    expect(res.riskVerdict).toBe('HIGH RISK');
    expect(res.confidenceScore).toBe(93);
    expect(res.answer).toContain('Section 3');
  });

  it('/api/rag-query returns { fallback: true } when no LLM keys are configured', async () => {
    const req = {
      method: 'POST',
      headers: { origin: 'http://localhost:5173', 'x-forwarded-for': '10.0.0.99' },
      body: {
        query: 'What is the termination notice?',
        windows: [
          {
            sectionTitle: 'SECTION 4. TERMINATION',
            lineNumber: 12,
            focalSentence: 'Either party may terminate upon 60 days notice.',
            windowText: 'Either party may terminate upon 60 days notice.',
            domainCategory: 'termination',
          },
        ],
      },
    };
    const resState: { statusCode: number; body: unknown; headers: Record<string, string> } = {
      statusCode: 200,
      body: null,
      headers: {},
    };
    const res = {
      setHeader(k: string, v: string) {
        resState.headers[k] = v;
      },
      status(code: number) {
        resState.statusCode = code;
        return this;
      },
      json(data: unknown) {
        resState.body = data;
        return this;
      },
      end() {
        return this;
      },
    };

    const origEnv = { ...process.env };
    delete process.env.NVIDIA_API_KEY;
    delete process.env.OPENAI_API_KEY;
    delete process.env.ANTHROPIC_API_KEY;
    delete process.env.GEMINI_API_KEY;
    delete process.env.GOOGLE_API_KEY;
    delete process.env.GROQ_API_KEY;

    try {
      await ragQueryHandler(req, res);
      expect(resState.statusCode).toBe(200);
      expect(resState.body).toEqual({ fallback: true, reason: 'no_llm_configured' });
    } finally {
      process.env = origEnv;
    }
  });
});

import type { LegalDomain, RagIndex, RagQueryResult, RagRetrievedWindow, SentenceWindow } from '../types/rag';
import { safeFetchJson } from './fetchHelper';

const LEGAL_ABBREVIATIONS = [
  'e.g.', 'i.e.', 'vs.', 'v.', 'inc.', 'llc.', 'ltd.', 'corp.', 'no.', 'sec.', 'art.',
  'para.', 'p.m.', 'a.m.', 'jan.', 'feb.', 'mar.', 'apr.', 'jun.', 'jul.', 'aug.',
  'sep.', 'sept.', 'oct.', 'nov.', 'dec.', 'mr.', 'mrs.', 'ms.', 'dr.', 'prof.',
  'approx.', 'est.', 'et al.', 'cf.', 'id.', 'ibid.', 'u.s.', 'u.k.', 'e.u.', 'co.'
];

const STOP_WORDS = new Set([
  'a', 'about', 'above', 'after', 'again', 'against', 'all', 'am', 'an', 'and', 'any', 'are', 'as', 'at',
  'be', 'because', 'been', 'before', 'being', 'below', 'between', 'both', 'but', 'by',
  'can', 'cannot', 'could', 'did', 'do', 'does', 'doing', 'down', 'during',
  'each', 'few', 'for', 'from', 'further', 'had', 'has', 'have', 'having', 'he', 'her', 'here', 'hers',
  'how', 'i', 'if', 'in', 'into', 'is', 'it', 'its', 'itself', 'just', 'me', 'more', 'most', 'my', 'myself',
  'no', 'nor', 'not', 'of', 'off', 'on', 'once', 'only', 'or', 'other', 'ought', 'our', 'ours', 'ourselves',
  'out', 'over', 'own', 'same', 'should', 'so', 'some', 'such', 'than', 'that', 'the', 'their', 'theirs',
  'them', 'themselves', 'then', 'there', 'these', 'they', 'this', 'those', 'through', 'to', 'too', 'under',
  'until', 'up', 'very', 'was', 'we', 'were', 'what', 'when', 'where', 'which', 'while', 'who', 'whom',
  'why', 'will', 'with', 'would', 'you', 'your', 'yours', 'yourself', 'yourselves', 'tell', 'show', 'explain',
  'find', 'summarize', 'identify', 'what', 'is', 'the', 'are', 'there'
]);

const DOMAIN_KEYWORDS: Record<LegalDomain, RegExp> = {
  indemnity: /\b(?:indemn(?:if\w*|it\w*|ee|itor)|hold harmless|defend against)\b/gi,
  liability: /\b(?:liabilit\w*|damages?|limitation of liability|consequential damages|punitive damages|cap on|aggregate liability|direct damages)\b/gi,
  termination: /\b(?:terminat\w*|cancellation|cure period|without cause|for cause|post-termination|discontinue (?:using|access|the service|all access)|non-renewal|auto-renew\w*|automatically renew\w*)\b/gi,
  ip_ownership: /\b(?:intellectual property|copyright|patent|trademark|trade secret|work made for hire|work product|assign\w*|proprietary rights|ownership of|license grant|training license|machine learning|artificial intelligence|neural network\w*|generative ai|ai model\w*)\b/gi,
  payment_fees: /\b(?:payment|fee|fees|invoice|invoicing|billing|interest|late charge|milestone|compensation|reimbursement|taxes|net \d+|non-refundable|non-cancelable)\b/gi,
  dispute_arbitration: /\b(?:arbitrat\w*|governing law|jurisdiction|venue|class action waiver|class-action|class action|jury trial|waives? all rights to a trial by jury|dispute resolution|mediation|american arbitration association|jams)\b/gi,
  privacy_data: /\b(?:privacy|personal data|gdpr|ccpa|pii|data protection|security incident|data breach|subprocessor\w*|telemetry|tracking)\b/gi,
  restrictive_covenants: /\b(?:non-compet\w*|non-solicit\w*|restrictive covenant\w*|restraint of trade|exclusivity|non-disparagement)\b/gi,
  unilateral_changes: /\b(?:modify|amend|update|revise)(?:,\s*\w+)*(?:\s+(?:or\s+)?\w+){0,8}\s+(?:these\s+)?terms\b|\bamend from time to time\b|\bsole discretion\b|\bunilateral\w*\b|\b(?:at any time\s+)?without prior notice\b|\bupdated terms\b|\bcontinued use[^.]{0,50}constitutes acceptance\b/gi,
  warranties: /\b(?:warrant\w*|disclaimer|as-is|merchantability|fitness for a particular purpose|express warranty)\b/gi,
  confidentiality: /\b(?:confidential\w*|non-disclosure|proprietary information|trade secret|recipient shall protect|receiving party|disclosing party)\b/gi,
  general: /.*/,
};

const SHORT_LEGAL_TOKENS = new Set(['ai', 'ip', 'eu', 'uk', 'us', 'ca', 'ny', 'tx']);
const DOT_SENTINEL = '\uE000';

/**
 * Lightweight Legal Word Stemmer
 * Normalizes legal word variations (e.g. indemnity -> indemn, indemnification -> indemn,
 * terminate -> termin, termination -> termin, liability -> liab, liabilities -> liab)
 */
export function stemLegalWord(word: string): string {
  if (word.length <= 2) return word.toLowerCase();
  let w = word.toLowerCase().trim();

  // Common legal suffixes
  if (w.startsWith('indemnif') || w.startsWith('indemni')) return 'indemn';
  if (w.startsWith('liabilit') || w.startsWith('liabl')) return 'liab';
  if (w.startsWith('terminat') || w.startsWith('termin')) return 'termin';
  if (w.startsWith('arbitrat') || w.startsWith('arbitr')) return 'arbitr';
  if (w.startsWith('cancellat') || w.startsWith('cancel')) return 'cancel';
  if (w.startsWith('confidenti')) return 'confident';
  if (w.startsWith('restrict')) return 'restrict';
  if (w.startsWith('warrant')) return 'warrant';
  if (w.startsWith('renew')) return 'renew';
  if (w.startsWith('compensat')) return 'compens';
  if (w.startsWith('obligat')) return 'oblig';

  // Standard suffix stripping
  w = w
    .replace(/(?:ing|edly|ingly|ed|es|s|tion|tions|ment|ments|able|ible|ity|ities|ive|al|ally|ness)$/i, '')
    .trim();

  return w.length >= 3 ? w : word.toLowerCase();
}

function stripMarkdownHeadingMarkers(line: string): string {
  return line
    .trim()
    .replace(/^#{1,6}\s+/, '')
    .replace(/^(?:\*\*|__)+/, '')
    .replace(/(?:\*\*|__)+$/, '')
    .replace(/\*\*/g, '')
    .trim();
}

function isTitleCaseHeading(cleaned: string): boolean {
  if (cleaned.length < 3 || cleaned.length > 65 || /[.!?;,]$/.test(cleaned)) return false;
  const words = cleaned.split(/\s+/);
  if (words.length < 1 || words.length > 7) return false;
  if (/^(?:Effective Date|Date of Issuance|Document Reference|Parties|Company|Executive|Landlord|Tenant|Lead Investor|Premises|Last Updated):/i.test(cleaned)) {
    return false;
  }
  if (/\b(?:shall|will|may|must|agrees?|means|represents|warrants|covenants|includes?|is|are|was|were|have|has|had|cannot|should|would|could)\b/i.test(cleaned)) {
    return false;
  }
  const minorWords = new Set(['of', 'and', 'or', 'the', 'for', 'in', 'on', 'to', 'with', 'by', 'at', 'as', 'from', '&']);
  return words.every((w, i) => {
    const cleanW = w.replace(/^["'(]+|["'),:]+$/g, '');
    if (!cleanW) return true;
    if (i > 0 && minorWords.has(cleanW.toLowerCase())) return true;
    return /^[A-Z]/.test(cleanW);
  });
}

function isStandaloneHeadingLine(line: string): boolean {
  const rawTrimmed = line.trim();
  if (!rawTrimmed) return false;

  const hasMdHeading = /^#{1,6}\s+/.test(rawTrimmed);
  const hasMdBoldWrap = /^(?:\*\*|__).+(?:\*\*|__)$/.test(rawTrimmed) || /^[^.!?]{2,80}\*\*$/.test(rawTrimmed);
  const cleaned = stripMarkdownHeadingMarkers(rawTrimmed);
  if (!cleaned) return false;

  if (/^(?:SECTION|ARTICLE|CLAUSE)\s+[\dIVXLCDM]+(?:[.:]\s*[^\n.]{0,100})?$/i.test(cleaned)) {
    return true;
  }
  if (/^\d+[.)]\s+[A-Z0-9\s,&/()\-–]{3,100}$/.test(cleaned)) {
    return true;
  }
  if (/^(?:RECITALS|PREAMBLE|EXHIBIT\s+[A-Z0-9]+|SCHEDULE\s+[A-Z0-9]+|APPENDIX\s+[A-Z0-9]+)$/i.test(cleaned)) {
    return true;
  }
  if (/^[A-Z][A-Z0-9\s,&/()\-–]{4,100}$/.test(cleaned) && /[A-Z]{3}/.test(cleaned) && !cleaned.endsWith('.')) {
    return true;
  }
  if (
    (hasMdHeading || hasMdBoldWrap) &&
    cleaned.length <= 100 &&
    !/[.!?]$/.test(cleaned) &&
    cleaned.split(/\s+/).length <= 12
  ) {
    return true;
  }
  // Title-case numbered heading on its own line (e.g. "5. Indemnification" or "4. Limitation of Liability")
  if (
    /^\d+(?:\.\d+)*[.)]\s+[A-Z][A-Za-z0-9\s,&/()\-–]{2,85}$/.test(cleaned) &&
    !/[.!?]$/.test(cleaned) &&
    cleaned.split(/\s+/).length <= 10 &&
    !/\b(?:shall|will|may|must|agrees?|means|represents|warrants|covenants|includes?|is|are|was|were|have|has|had|cannot|should)\b/i.test(cleaned)
  ) {
    return true;
  }
  if (isTitleCaseHeading(cleaned)) {
    return true;
  }
  return false;
}

/**
 * Tokenize raw contract text into discrete sentences while protecting legal abbreviations,
 * section headers, numbers, and bullet points, preserving exact 1-to-1 rawText character offsets.
 */
export function tokenizeLegalSentences(rawText: string): Array<{ text: string; startChar: number; endChar: number; lineNumber: number }> {
  if (!rawText || !rawText.trim()) return [];

  // Replace only non-terminating dots with a 1-char sentinel so processed.length === rawText.length
  let processed = rawText;

  // Protect legal abbreviations by replacing internal dots with sentinel (same length)
  LEGAL_ABBREVIATIONS.forEach((abbr) => {
    const regex = new RegExp(`\\b${abbr.replace(/\./g, '\\.')}`, 'gi');
    processed = processed.replace(regex, (match) => match.replace(/\./g, DOT_SENTINEL));
  });

  // Protect decimals, currency amounts, and multi-part clause numbers like "1.1", "$5,000.00", "1.5%"
  processed = processed.replace(/(\d)\.(\d)/g, `$1${DOT_SENTINEL}$2`);
  // Run twice for chained numbers like "1.1.1"
  processed = processed.replace(/(\d)\.(\d)/g, `$1${DOT_SENTINEL}$2`);

  // Protect trailing dot on clause/section numbers at line start (including optional Markdown bold/heading prefixes like "**5. Title**" or "### 5. Title")
  processed = processed.replace(
    /(^|\n)([ \t]*(?:#{1,6}[ \t]+)?(?:\*\*|__)?(?:(?:SECTION|ARTICLE|CLAUSE)\s+[\dIVXLCDM]+|\d+(?:\uE000\d+)*))\.(?=\s|$)/gi,
    `$1$2${DOT_SENTINEL}`
  );

  // Protect short title-case lead-in sub-clause headings like "3.1. Provider Proprietary Rights. Provider and..."
  processed = processed.replace(
    /(^|\n)([ \t]*(?:\*\*|__)?\d+(?:\uE000\d+)+\uE000\s+(?:[A-Z][A-Za-z0-9,&/()-]*\s+){0,5}[A-Z][A-Za-z0-9,&/()-]*(?:\*\*|__)?)\.(?=\s+[A-Z"'(*])/g,
    (full, prefix, leadIn) => {
      if (/\b(?:shall|will|may|must|agrees|means|represents|warrants|covenants|is|are)\b/i.test(leadIn)) {
        return full;
      }
      return `${prefix}${leadIn}${DOT_SENTINEL}`;
    }
  );

  // Split by sentence delimiters: period, question mark, exclamation, or double newline
  const sentenceEndRegex = /([.!?]+(?:\s+|$)|(?:\r?\n){2,})/g;
  const rawSentences: Array<{ text: string; startChar: number; endChar: number; lineNumber: number }> = [];

  const pushChunk = (chunkStartOffset: number, chunkEndOffset: number) => {
    let startOffset = chunkStartOffset;
    let endOffset = chunkEndOffset;

    // Trim leading/trailing whitespace accurately in rawText coordinates
    while (startOffset < endOffset && /\s/.test(rawText[startOffset])) {
      startOffset++;
    }
    while (endOffset > startOffset && /\s/.test(rawText[endOffset - 1])) {
      endOffset--;
    }

    // Strip any standalone heading lines at the start of this chunk so headings aren't glued onto body sentences
    while (startOffset < endOffset) {
      const slice = rawText.slice(startOffset, endOffset);
      const nlIdx = slice.indexOf('\n');
      if (nlIdx === -1) break;
      const firstLine = slice.slice(0, nlIdx).replace(/\r$/, '');
      if (isStandaloneHeadingLine(firstLine)) {
        startOffset += nlIdx + 1;
        while (startOffset < endOffset && /\s/.test(rawText[startOffset])) {
          startOffset++;
        }
      } else {
        break;
      }
    }

    if (startOffset >= endOffset) return;

    const rawSlice = rawText.slice(startOffset, endOffset);
    const cleanText = rawSlice.replace(/\*\*/g, '').replace(/__/g, '').replace(/\s+/g, ' ').trim();
    if (cleanText.length < 10) return;
    if (isStandaloneHeadingLine(rawSlice) || isStandaloneHeadingLine(cleanText)) return;

    const lineNumber = (rawText.slice(0, startOffset).match(/\n/g) || []).length + 1;
    rawSentences.push({
      text: cleanText,
      startChar: startOffset,
      endChar: endOffset,
      lineNumber,
    });
  };

  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = sentenceEndRegex.exec(processed)) !== null) {
    const chunkEnd = match.index + match[0].length;
    pushChunk(lastIndex, chunkEnd);
    lastIndex = chunkEnd;
  }

  if (lastIndex < processed.length) {
    pushChunk(lastIndex, processed.length);
  }

  return rawSentences;
}

/**
 * Classifies a sentence or window into a primary legal domain by counting keyword matches
 */
export function classifyDomain(text: string): LegalDomain {
  let bestDomain: LegalDomain = 'general';
  let bestCount = 0;

  for (const [domain, regex] of Object.entries(DOMAIN_KEYWORDS) as [LegalDomain, RegExp][]) {
    if (domain === 'general') continue;
    regex.lastIndex = 0;
    const matches = text.match(regex);
    if (matches && matches.length > bestCount) {
      bestCount = matches.length;
      bestDomain = domain;
    }
  }
  return bestDomain;
}

/**
 * Detects section headings across the document to provide context hierarchy
 */
export function detectSections(fullText: string): Array<{ title: string; startIndex: number; endIndex: number }> {
  const sections: Array<{ title: string; startIndex: number; endIndex: number }> = [];
  const lineRegex = /[^\r\n]+/g;
  let match: RegExpExecArray | null;

  while ((match = lineRegex.exec(fullText)) !== null) {
    const line = match[0];
    const trimmed = line.trim();
    if (trimmed.length <= 3) continue;

    const cleaned = stripMarkdownHeadingMarkers(trimmed);
    const hasMdHeading = /^#{1,6}\s+/.test(trimmed);
    const hasMdBoldWrap = /^(?:\*\*|__).+(?:\*\*|__)$/.test(trimmed) || /^[^.!?]{2,80}\*\*$/.test(trimmed);

    const isNamedSection = /^(?:SECTION|ARTICLE|CLAUSE)\s+[\dIVXLCDM]+(?:[.:]\s*[^\n]{1,100})?$/i.test(cleaned);
    const isNumberedUpper = /^\d+[.)]\s+[A-Z0-9\s,&/()\-–]{3,100}$/.test(cleaned);
    const isNumberedTitle =
      /^\d+(?:\.\d+)*[.)]\s+[A-Z][A-Za-z0-9\s,&/()\-–]{2,85}$/.test(cleaned) &&
      !/[.!?]$/.test(cleaned) &&
      cleaned.split(/\s+/).length <= 10 &&
      !/\b(?:shall|will|may|must|agrees?|means|represents|warrants|covenants|includes?|is|are|was|were|have|has|had|cannot|should)\b/i.test(cleaned);
    const isUpperColonHeading = /^[A-Z][A-Z0-9\s,&/()-]{3,80}:$/.test(cleaned);
    const isMdHeading =
      (hasMdHeading || hasMdBoldWrap) &&
      cleaned.length >= 3 &&
      cleaned.length <= 100 &&
      !/[.!?]$/.test(cleaned) &&
      cleaned.split(/\s+/).length <= 12 &&
      !/^(?:Effective Date|Date of Issuance|Document Reference|Parties|Company|Executive|Landlord|Tenant|Lead Investor|Premises):?/i.test(cleaned);

    if (isNamedSection || isNumberedUpper || isNumberedTitle || isUpperColonHeading || isMdHeading || isTitleCaseHeading(cleaned)) {
      const leadingWs = line.length - line.trimStart().length;
      sections.push({
        title: cleaned.slice(0, 100),
        startIndex: match.index + leadingWs,
        endIndex: match.index + line.trimEnd().length,
      });
    }
  }

  return sections;
}

/**
 * Get nearest section heading for a character index
 */
function findNearestSection(sections: Array<{ title: string; startIndex: number }>, charOffset: number): string {
  if (sections.length === 0) return 'General Provisions';
  let nearest = sections[0].title;
  for (const sec of sections) {
    if (sec.startIndex <= charOffset) {
      nearest = sec.title;
    } else {
      break;
    }
  }
  return nearest;
}

/**
 * Builds the complete Sentence Window Index from raw contract text.
 * Each sentence acts as an atomic focal search point, coupled with a sliding window of surrounding context sentences.
 */
export function buildSentenceWindowIndex(
  fullText: string,
  windowRadius = 2,
  documentTitle = 'Legal Contract'
): RagIndex {
  const tokenized = tokenizeLegalSentences(fullText);
  const sections = detectSections(fullText);
  const totalSentences = tokenized.length;

  const windows: SentenceWindow[] = tokenized.map((item, idx) => {
    const startWindowIdx = Math.max(0, idx - windowRadius);
    const endWindowIdx = Math.min(totalSentences - 1, idx + windowRadius);

    const windowSentences = tokenized.slice(startWindowIdx, endWindowIdx + 1).map(s => s.text);
    const windowText = windowSentences.join(' ');
    const sectionTitle = findNearestSection(sections, item.startChar);
    const domainCategory = classifyDomain(item.text + ' ' + sectionTitle);

    return {
      id: `win_${idx + 1}`,
      index: idx,
      focalSentence: item.text,
      windowText,
      windowSentences,
      sectionTitle,
      startChar: item.startChar,
      endChar: item.endChar,
      lineNumber: item.lineNumber,
      domainCategory,
    };
  });

  return {
    documentTitle,
    fullText,
    sentenceCount: totalSentences,
    windowCount: windows.length,
    windows,
    sections,
    indexedAt: new Date().toISOString(),
    windowRadius,
  };
}

/**
 * Extract tokens for dense/sparse vector scoring
 */
function tokenizeWords(text: string): string[] {
  const rawParts = text
    .toLowerCase()
    .replace(/[^\w\s-]/g, ' ')
    .split(/\s+/)
    .filter(Boolean);

  const tokens: string[] = [];
  for (const part of rawParts) {
    if ((part.length > 2 || SHORT_LEGAL_TOKENS.has(part) || /^\d{2,}$/.test(part)) && !STOP_WORDS.has(part)) {
      tokens.push(part);
    }
    if (part.includes('-')) {
      for (const sub of part.split('-')) {
        if ((sub.length > 2 || SHORT_LEGAL_TOKENS.has(sub) || /^\d{2,}$/.test(sub)) && !STOP_WORDS.has(sub)) {
          tokens.push(sub);
        }
      }
      const joined = part.replace(/-/g, '');
      if (joined.length > 2 && !STOP_WORDS.has(joined)) {
        tokens.push(joined);
      }
    }
  }
  return tokens;
}

/**
 * Compute term frequency vector
 */
function getTermFrequencies(tokens: string[]): Map<string, number> {
  const map = new Map<string, number>();
  for (const t of tokens) {
    map.set(t, (map.get(t) || 0) + 1);
  }
  return map;
}

/**
 * Compute BM25 Lexical Score for a query against a sentence window
 */
function scoreBM25(
  queryTokens: string[],
  docTokens: string[],
  avgDocLen: number,
  docCount: number,
  docFreqs: Map<string, number>,
  k1 = 1.2,
  b = 0.75
): number {
  const docLen = docTokens.length;
  if (docLen === 0) return 0;
  const tfMap = getTermFrequencies(docTokens);
  let score = 0;

  for (const term of queryTokens) {
    const tf = tfMap.get(term) || 0;
    if (tf === 0) continue;

    const df = docFreqs.get(term) || 1;
    // Standard Okapi BM25 IDF
    const idf = Math.log(1 + (docCount - df + 0.5) / (df + 0.5));
    const numerator = tf * (k1 + 1);
    const denominator = tf + k1 * (1 - b + b * (docLen / avgDocLen));
    score += idf * (numerator / denominator);
  }

  return score;
}

/**
 * Compute Dense Cosine Similarity using N-gram / Subword Semantic TF-IDF Vectors
 * Prioritizes the focal sentence and its section heading to prevent neighbor-window bleed.
 */
function scoreDenseCosine(
  queryText: string,
  focalSentence: string,
  windowText: string,
  sectionTitle = ''
): number {
  const qTokens = tokenizeWords(queryText);
  if (qTokens.length === 0) return 0;
  const qStems = qTokens.map(w => stemLegalWord(w));

  const focalTokens = tokenizeWords(`${focalSentence} ${sectionTitle}`);
  const windowTokens = tokenizeWords(windowText);
  const focalStems = focalTokens.map(w => stemLegalWord(w));
  const windowStems = windowTokens.map(w => stemLegalWord(w));

  const focalTf = getTermFrequencies([...focalTokens, ...focalStems]);
  const windowTf = getTermFrequencies([...windowTokens, ...windowStems]);

  let matchFocal = 0;
  let matchWindow = 0;

  for (let i = 0; i < qTokens.length; i++) {
    const q = qTokens[i];
    const qStem = qStems[i];

    if (focalTf.has(q)) {
      matchFocal += (focalTf.get(q) || 0) * 3;
    } else if (focalTf.has(qStem)) {
      matchFocal += (focalTf.get(qStem) || 0) * 2.5;
    } else {
      // Partial subword / stem match
      for (const [fKey] of focalTf) {
        if (fKey.length >= 4 && (fKey.includes(qStem) || qStem.includes(fKey))) {
          matchFocal += 1.5;
          break;
        }
      }
    }

    if (windowTf.has(q)) {
      matchWindow += windowTf.get(q) || 0;
    } else if (windowTf.has(qStem)) {
      matchWindow += (windowTf.get(qStem) || 0) * 0.8;
    }
  }

  if (matchFocal === 0) return 0;

  const focalMag = Math.sqrt(focalTokens.length || 1);
  const queryMag = Math.sqrt(qTokens.length || 1);

  const simFocal = matchFocal / (focalMag * queryMag);
  const simWindow = matchWindow / (Math.sqrt(windowTokens.length || 1) * queryMag);

  const combined = 0.88 * simFocal + 0.12 * simWindow;
  return Math.min(1, Math.max(0, combined));
}

/**
 * Hybrid Search Engine: Executes Dense Semantic + Sparse BM25 Retrieval with Reciprocal Rank Fusion (RRF)
 * on Sentence Windows.
 */
export function searchSentenceWindows(
  query: string,
  index: RagIndex,
  topK = 5
): RagRetrievedWindow[] {
  if (!query.trim() || index.windows.length === 0) return [];

  const queryTokens = tokenizeWords(query);
  if (queryTokens.length === 0) return [];
  const queryTokensAndStems = Array.from(new Set([...queryTokens, ...queryTokens.map(stemLegalWord)]));

  const docCount = index.windows.length;
  // Index focal sentences + section titles (without neighbor windowText) to prevent neighbor bleed
  const docTokensList = index.windows.map(w => {
    const focalRaw = tokenizeWords(w.focalSentence);
    const sectionRaw = tokenizeWords(w.sectionTitle);
    const raw = [...focalRaw, ...focalRaw, ...sectionRaw];
    const stems = raw.map(stemLegalWord);
    return [...raw, ...stems];
  });
  const totalTokens = docTokensList.reduce((acc, curr) => acc + curr.length, 0);
  const avgDocLen = Math.max(1, totalTokens / docCount);

  const docFreqs = new Map<string, number>();
  for (const tokens of docTokensList) {
    const unique = new Set(tokens);
    unique.forEach(term => {
      docFreqs.set(term, (docFreqs.get(term) || 0) + 1);
    });
  }

  // 1. Calculate BM25 scores
  const bm25Scores = index.windows.map((_, idx) => {
    return scoreBM25(queryTokensAndStems, docTokensList[idx], avgDocLen, docCount, docFreqs);
  });

  // 2. Calculate Dense Cosine scores
  const denseScores = index.windows.map((w) => {
    return scoreDenseCosine(query, w.focalSentence, w.windowText, w.sectionTitle);
  });

  // 3. Domain boost check
  const queryDomain = classifyDomain(query);

  // 4. Combine with Reciprocal Rank Fusion (RRF)
  // Sort by BM25
  const bm25Ranked = bm25Scores
    .map((score, idx) => ({ idx, score }))
    .sort((a, b) => b.score - a.score);
  const bm25RankMap = new Map<number, number>();
  bm25Ranked.forEach((item, rank) => bm25RankMap.set(item.idx, rank + 1));

  // Sort by Dense
  const denseRanked = denseScores
    .map((score, idx) => ({ idx, score }))
    .sort((a, b) => b.score - a.score);
  const denseRankMap = new Map<number, number>();
  denseRanked.forEach((item, rank) => denseRankMap.set(item.idx, rank + 1));

  const k_rrf = 50;
  const scoredWindows = index.windows.map((win, idx) => {
    const bRank = bm25RankMap.get(idx) || docCount;
    const dRank = denseRankMap.get(idx) || docCount;
    const bScore = bm25Scores[idx];
    const dScore = denseScores[idx];

    let rrfScore = (1 / (k_rrf + bRank)) + (1.3 / (k_rrf + dRank));

    // Boost if domain matches query intention
    if (queryDomain !== 'general' && win.domainCategory === queryDomain) {
      rrfScore *= 1.35;
    }

    return {
      window: win,
      idx,
      bm25Score: bScore,
      similarityScore: dScore,
      rrfScore,
    };
  });

  // Sort by combined RRF score
  scoredWindows.sort((a, b) => b.rrfScore - a.rrfScore);

  // Filter to genuine lexical or semantic matches (prevent hallucinating irrelevant results)
  const matchingCandidates = scoredWindows.filter(
    (item) => item.bm25Score > 0 || item.similarityScore >= 0.08
  );

  if (matchingCandidates.length === 0) {
    return [];
  }

  const maxRrf = matchingCandidates[0].rrfScore || 1;
  const maxBm25 = Math.max(0.01, ...matchingCandidates.map((c) => c.bm25Score));
  const retrieved: RagRetrievedWindow[] = [];
  const pickedIndices = new Set<number>();

  const toRetrieved = (item: (typeof matchingCandidates)[number], rank: number): RagRetrievedWindow => {
    const rrfRatio = item.rrfScore / maxRrf;
    const absoluteStrength = Math.min(
      1,
      0.55 * item.similarityScore + 0.45 * (item.bm25Score / Math.max(maxBm25, 3))
    );
    const blended = 0.72 * rrfRatio + 0.28 * absoluteStrength;
    const relevanceScore = Math.min(99, Math.max(25, Math.round(blended * 97)));

    return {
      ...item.window,
      relevanceScore,
      similarityScore: Math.round(item.similarityScore * 100) / 100,
      bm25Score: Math.round(item.bm25Score * 100) / 100,
      rank,
    };
  };

  // Pass 1: Prefer diverse, non-adjacent focal sentences
  for (const item of matchingCandidates) {
    if (retrieved.length >= topK) break;

    let isAdjacent = false;
    for (const picked of pickedIndices) {
      if (Math.abs(picked - item.idx) <= 1) {
        isAdjacent = true;
        break;
      }
    }

    if (isAdjacent && matchingCandidates.length > topK) {
      continue;
    }

    pickedIndices.add(item.idx);
    retrieved.push(toRetrieved(item, retrieved.length + 1));
  }

  // Pass 2: Fill remaining slots if adjacent suppression left fewer than topK
  if (retrieved.length < topK) {
    for (const item of matchingCandidates) {
      if (retrieved.length >= topK) break;
      if (pickedIndices.has(item.idx)) continue;
      pickedIndices.add(item.idx);
      retrieved.push(toRetrieved(item, retrieved.length + 1));
    }
  }

  return retrieved;
}

/**
 * Intelligent Client-Side Plain-Language Legal Synthesis Engine.
 * Synthesizes comprehensive answers, risk verdict, and actionable advice from retrieved sentence windows.
 */
export function synthesizeRagAnswer(
  query: string,
  retrievedWindows: RagRetrievedWindow[],
  _documentTitle: string,
  startTimeMs: number
): RagQueryResult {
  const executionTimeMs = Math.max(12, Math.round(performance.now() - startTimeMs));
  const primaryDomain = retrievedWindows[0]?.domainCategory || classifyDomain(query);

  if (retrievedWindows.length === 0) {
    return {
      query,
      answer: `No relevant clauses or sentence windows were found matching "${query}" in this document. The contract may not explicitly address this topic or uses alternate legal phrasing.`,
      riskVerdict: 'SAFE',
      confidenceScore: 40,
      retrievedWindows: [],
      keyInsights: [
        'No direct contractual language was retrieved for this specific query.',
        'Standard default commercial or statutory rules apply in the absence of explicit terms.',
      ],
      actionableAdvice: 'Verify if related sections (such as General Provisions or Miscellaneous) contain relevant stipulations.',
      primaryDomain: 'general',
      executionTimeMs,
      synthesisMode: 'local-hybrid',
    };
  }

  // Assess Risk Verdict from the retrieved focal sentences
  let redFlagCount = 0;
  let yellowFlagCount = 0;

  const riskTriggers = {
    red: /\b(?:perpetual|irrevocable|unilateral\w*|indemnif\w*[^.]{0,80}(?:own|contributory|ordinary) negligence|non-refundable|non-cancelable|sole discretion|waive[sd]? (?:all )?(?:claims|right|rights)|class action waiver|waiver of class action|binding (?:individual )?arbitration|forfeit|immediately accelerated|train(?:ing)?[^.]{0,50}(?:machine learning|artificial intelligence|neural network|model))\b/i,
    yellow: /\b(?:limit(?:ation)? of liability|aggregate liability|\$[\d,.]+|capped at|disclaim\w*|non-compet\w*|non-solicit\w*|terminate without notice|60\s*(?:calendar\s*)?days|automatically renew|withhold|clawback|subordinate|jury trial)\b/i,
  };

  retrievedWindows.forEach((win) => {
    const combinedText = `${win.focalSentence} ${win.windowText}`;
    if (riskTriggers.red.test(combinedText)) {
      redFlagCount++;
    } else if (riskTriggers.yellow.test(combinedText)) {
      yellowFlagCount++;
    }
  });

  const riskVerdict: 'SAFE' | 'CAUTION' | 'HIGH RISK' =
    redFlagCount > 0 ? 'HIGH RISK' : yellowFlagCount > 0 ? 'CAUTION' : 'SAFE';

  const topWindow = retrievedWindows[0];
  const topRelevance = topWindow.relevanceScore;

  // Build key insights
  const keyInsights: string[] = retrievedWindows.slice(0, 3).map((win, idx) => {
    const snippet =
      win.focalSentence.length > 180
        ? `${win.focalSentence.slice(0, 180).trimEnd()}...`
        : win.focalSentence;
    return `Clause Window #${idx + 1} (${win.sectionTitle}, Line ${win.lineNumber}): "${snippet}"`;
  });

  // Domain-specific tailored plain-language synthesis
  let plainSummary = '';
  let actionableAdvice = '';

  switch (primaryDomain) {
    case 'termination':
      plainSummary = `The termination and cancellation terms in "${topWindow.sectionTitle}" specify how and when this agreement can be ended. Key focal sentence (Line ${topWindow.lineNumber}): "${topWindow.focalSentence}".`;
      actionableAdvice = 'Verify notice requirements (e.g., written notice period) and confirm whether fees already paid are refundable upon termination.';
      break;

    case 'indemnity':
      plainSummary = `Indemnity and hold harmless provisions were identified under "${topWindow.sectionTitle}". The agreement states: "${topWindow.focalSentence}".`;
      actionableAdvice = 'Ensure indemnification is mutual and strictly exclude claims arising from the other party’s gross negligence or willful misconduct.';
      break;

    case 'liability':
      plainSummary = `Limitation of liability and damage exclusions are set under "${topWindow.sectionTitle}". The primary provision states: "${topWindow.focalSentence}".`;
      actionableAdvice = 'Review liability monetary caps (e.g., aggregate 12-month fees paid vs. fixed dollar amounts) and ensure critical data breach or IP breaches have reasonable liability carve-outs.';
      break;

    case 'ip_ownership':
      plainSummary = `Intellectual property ownership and licensing rights are governed under "${topWindow.sectionTitle}". The focal clause specifies: "${topWindow.focalSentence}".`;
      actionableAdvice = 'Ensure you retain ownership of your pre-existing IP, trademarks, and confidential assets, granting only a limited operational license necessary to provide the service.';
      break;

    case 'payment_fees':
      plainSummary = `Payment terms, billing schedules, and fee mechanisms are defined in "${topWindow.sectionTitle}". The contract stipulates: "${topWindow.focalSentence}".`;
      actionableAdvice = 'Check net payment timelines (e.g., Net 30), dispute withholding grace periods, and verify whether late payment interest rates are reasonable.';
      break;

    case 'dispute_arbitration':
      plainSummary = `Dispute resolution mechanisms, arbitration requirements, and governing laws are located in "${topWindow.sectionTitle}". The agreement states: "${topWindow.focalSentence}".`;
      actionableAdvice = 'Look for a 30-day arbitration opt-out procedure if you prefer preserving public court dispute rights, and confirm neutral jurisdiction venue.';
      break;

    case 'privacy_data':
      plainSummary = `Data protection, telemetry, and privacy protocols are detailed in "${topWindow.sectionTitle}". Key retrieved sentence: "${topWindow.focalSentence}".`;
      actionableAdvice = 'Verify GDPR/CCPA compliance, subprocessor notification commitments, and data deletion timelines upon contract termination.';
      break;

    case 'restrictive_covenants':
      plainSummary = `Restrictive covenants and non-solicitation/non-compete clauses are set out in "${topWindow.sectionTitle}". The contract requires: "${topWindow.focalSentence}".`;
      actionableAdvice = 'Confirm geographic scope and duration (e.g., 6–12 months maximum) are narrowly tailored to protect legitimate business interests.';
      break;

    case 'unilateral_changes':
      plainSummary = `Amendment and unilateral modification terms were found in "${topWindow.sectionTitle}" (Line ${topWindow.lineNumber}): "${topWindow.focalSentence}".`;
      actionableAdvice = 'Request at least 30 days advance individual written notice for material changes and a penalty-free right to terminate if you object to updated terms.';
      break;

    case 'warranties':
      plainSummary = `Warranty commitments and statutory disclaimers are stated in "${topWindow.sectionTitle}" (Line ${topWindow.lineNumber}): "${topWindow.focalSentence}".`;
      actionableAdvice = 'Confirm express performance warranties align with your SLA requirements and that broad "as-is" disclaimers do not undermine core deliverables.';
      break;

    case 'confidentiality':
      plainSummary = `Confidentiality and non-disclosure obligations appear in "${topWindow.sectionTitle}" (Line ${topWindow.lineNumber}): "${topWindow.focalSentence}".`;
      actionableAdvice = 'Ensure confidentiality duties are mutual, exclude publicly available or independently developed data, and specify a reasonable survival term.';
      break;

    default:
      plainSummary = `Based on sentence window retrieval in "${topWindow.sectionTitle}", the agreement establishes: "${topWindow.focalSentence}".`;
      actionableAdvice = 'Review the surrounding sentence context window to understand all contingent obligations before signing.';
      break;
  }

  return {
    query,
    answer: plainSummary,
    riskVerdict,
    confidenceScore: topRelevance,
    retrievedWindows,
    keyInsights,
    actionableAdvice,
    primaryDomain,
    executionTimeMs,
    synthesisMode: 'local-hybrid',
  };
}

interface RagServerResponse {
  fallback?: boolean;
  answer?: string;
  riskVerdict?: 'SAFE' | 'CAUTION' | 'HIGH RISK';
  risk_verdict?: 'SAFE' | 'CAUTION' | 'HIGH RISK';
  confidenceScore?: number;
  keyInsights?: string[];
  actionableAdvice?: string;
}

function normalizeRiskVerdict(val: unknown): 'SAFE' | 'CAUTION' | 'HIGH RISK' {
  if (typeof val === 'string') {
    const upper = val.trim().toUpperCase();
    if (upper === 'HIGH RISK' || upper === 'HIGH_RISK' || upper === 'RED') return 'HIGH RISK';
    if (upper === 'SAFE' || upper === 'LOW RISK' || upper === 'GREEN') return 'SAFE';
    if (upper === 'CAUTION' || upper === 'MEDIUM' || upper === 'YELLOW') return 'CAUTION';
  }
  return 'CAUTION';
}

/**
 * High-Level RAG Query Execution.
 * Dispatches to backend AI endpoint if available, falling back seamlessly to local hybrid engine.
 */
export async function executeRagQuery(
  query: string,
  index: RagIndex,
  useServerAi = true,
  language = 'en'
): Promise<RagQueryResult> {
  const startTime = performance.now();
  // Retrieve top 4 sentence windows
  const retrievedWindows = searchSentenceWindows(query, index, 4);

  if (!useServerAi || retrievedWindows.length === 0) {
    return synthesizeRagAnswer(query, retrievedWindows, index.documentTitle, startTime);
  }

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 15000);

  try {
    const res = await safeFetchJson<RagServerResponse>('/api/rag-query', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: controller.signal,
      body: JSON.stringify({
        query,
        windows: retrievedWindows,
        documentTitle: index.documentTitle,
        language,
      }),
    });

    if (!res.ok || !res.data || res.data.fallback) {
      throw new Error(res.error || 'Server AI unavailable; using local hybrid synthesis.');
    }

    const data = res.data;
    const localFallback = synthesizeRagAnswer(query, retrievedWindows, index.documentTitle, startTime);
    const executionTimeMs = Math.round(performance.now() - startTime);

    const validInsights = Array.isArray(data.keyInsights)
      ? data.keyInsights.filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
      : [];

    const rawConfidence = typeof data.confidenceScore === 'number' && Number.isFinite(data.confidenceScore)
      ? Math.min(99, Math.max(25, Math.round(data.confidenceScore)))
      : localFallback.confidenceScore;

    return {
      query,
      answer: typeof data.answer === 'string' && data.answer.trim() ? data.answer.trim() : localFallback.answer,
      riskVerdict: normalizeRiskVerdict(data.riskVerdict ?? data.risk_verdict ?? localFallback.riskVerdict),
      confidenceScore: rawConfidence,
      retrievedWindows,
      keyInsights: validInsights.length > 0 ? validInsights : localFallback.keyInsights,
      actionableAdvice:
        typeof data.actionableAdvice === 'string' && data.actionableAdvice.trim()
          ? data.actionableAdvice.trim()
          : localFallback.actionableAdvice,
      primaryDomain: retrievedWindows[0]?.domainCategory || 'general',
      executionTimeMs,
      synthesisMode: 'server-ai',
    };
  } catch {
    // Fallback to local engine immediately
    return synthesizeRagAnswer(query, retrievedWindows, index.documentTitle, startTime);
  } finally {
    clearTimeout(timeoutId);
  }
}

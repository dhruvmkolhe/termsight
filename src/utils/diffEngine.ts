import type {
  Analysis,
  Clause,
  ClauseTopic,
  ContractDiffResult,
  DiffClauseItem,
  DiffConsumerImpact,
  DiffScoreCategory,
  DiffSeverity,
  RiskLevel,
} from '../types/contract';
import { analyzeSection, splitContractSections } from './fallbackAnalyzer';

type NormalizedClause = {
  index: number;
  heading: string;
  body: string;
  clause: Clause;
  primaryTopic: ClauseTopic;
  secondaryTopics: Set<ClauseTopic>;
  tokens: Set<string>;
  bigrams: Set<string>;
  headingTokens: Set<string>;
};

const STOP_WORDS = new Set([
  'the', 'and', 'for', 'that', 'this', 'with', 'from', 'your', 'you', 'are', 'will', 'shall',
  'may', 'any', 'all', 'not', 'such', 'have', 'has', 'had', 'been', 'being', 'into', 'upon',
  'under', 'over', 'other', 'their', 'they', 'them', 'these', 'those', 'which', 'where', 'when',
  'who', 'whom', 'can', 'could', 'would', 'should', 'company', 'user', 'users', 'platform',
  'service', 'services', 'agreement', 'terms', 'section', 'clause', 'including', 'without',
]);

const TOPIC_KEYWORDS: Array<{ topic: ClauseTopic; headingPatterns: RegExp[]; bodyPatterns: RegExp[] }> = [
  {
    topic: 'refund_policy',
    headingPatterns: [/\brefund\b/i, /\bmoney.?back\b/i],
    bodyPatterns: [
      /request\s+a\s+refund/i,
      /\bfull\s+refund\b/i,
      /\brefund\s+policy\b/i,
      /refund\s+within\s+\d+\s+days/i,
      /dissatisfied\s+with\s+the\s+service/i,
    ],
  },
  {
    topic: 'subscription_renewal',
    headingPatterns: [/\bsubscription/i, /\brenewal\b/i, /\bcancellation\b/i, /\bbilling\b/i],
    bodyPatterns: [
      /auto(?:matic(?:ally)?)?.?renew/i,
      /\bbilling\s+(?:date|cycle|period)\b/i,
      /\bcancel(?:lation)?\s+(?:requests?|window|at\s+any\s+time)/i,
      /\bmonthly\s+or\s+annually\b/i,
      /non-refundable/i,
    ],
  },
  {
    topic: 'intellectual_property',
    headingPatterns: [/\bintellectual\s+property\b/i, /\bcontent\s+licens/i, /\buser\s+content\b/i, /\bwork\s+product\b/i, /\bownership\b/i],
    bodyPatterns: [
      /\bownership\b/i,
      /\bperpetual\b/i,
      /\birrevocable\b/i,
      /\blicense\b/i,
      /\bderivative\s+works\b/i,
      /\bsublicensable\b/i,
      /\bcommercialize\b/i,
      /\buploaded\s+content\b/i,
    ],
  },
  {
    topic: 'confidentiality_data_usage',
    headingPatterns: [/\bconfidential/i, /\bdata\s+usage\b/i, /\bnon-disclosure\b/i],
    bodyPatterns: [
      /\bconfidential(?:\s+business)?\s+documents?\b/i,
      /\bre-?identif/i,
      /\banonymized\b/i,
      /\bsubmitted\s+content\b/i,
      /\bresearch,\s*marketing,\s*analytics/i,
    ],
  },
  {
    topic: 'data_privacy_sharing',
    headingPatterns: [/\bdata\s+privacy\b/i, /\bdata\s+collection\b/i, /\bdata\s+sharing\b/i, /\bprivacy\b/i],
    bodyPatterns: [
      /\badvertisers\b/i,
      /\bdata\s+brokers\b/i,
      /\bcommercial\s+partners\b/i,
      /\baffiliates\b/i,
      /\bsold\s+to\s+third/i,
      /\btrain\s+(?:public\s+)?ai\s+models\b/i,
      /\buploaded\s+documents,\s*prompts/i,
    ],
  },
  {
    topic: 'pricing_changes',
    headingPatterns: [/\bpricing\b/i, /\bprice\b/i, /\bfee\s+changes\b/i],
    bodyPatterns: [
      /\bsubscription\s+pric(?:e|ing)\b/i,
      /\bprice\s+increases?\b/i,
      /\bmodify\s+subscription\s+pricing\b/i,
      /\bnew\s+pricing\b/i,
    ],
  },
  {
    topic: 'terms_modification',
    headingPatterns: [/\bterms\s+modification\b/i, /\bunilateral\s+modifications?\b/i, /\bupdated\s+acceptance\b/i, /\bmodification/i, /\bamendment/i],
    bodyPatterns: [
      /\bmaterial\s+changes\s+to\s+these\s+terms\b/i,
      /\brevised\s+terms\b/i,
      /\beffective\s+immediately\s+upon\s+publication\b/i,
      /\bcontinued\s+(?:platform\s+)?us(?:e|age)\s+constitutes\s+(?:unconditional\s+)?acceptance\b/i,
      /\bindividual\s+notification\b/i,
      /\bmodify\s+(?:these\s+)?terms\b/i,
    ],
  },
  {
    topic: 'limitation_of_liability',
    headingPatterns: [/\blimitation\s+of\s+liability\b/i, /\bliability\b/i],
    bodyPatterns: [
      /\bmaximum\s+(?:aggregate\s+)?liability\b/i,
      /\baggregate\s+(?:cumulative\s+)?liability\b/i,
      /\bshall\s+not\s+be\s+liable\b/i,
      /\bdata\s+loss\b/i,
      /\bunauthorized\s+access\b/i,
      /\bbusiness\s+interruption\b/i,
      /\bconsequential\b/i,
      /\bliability\s+will\s+be\s+determined\b/i,
    ],
  },
  {
    topic: 'indemnification',
    headingPatterns: [/\bindemnif/i, /\bhold\s+harmless\b/i],
    bodyPatterns: [
      /\bindemnify\b/i,
      /\bhold\s+harmless\b/i,
      /\bdefend\b.*\bclaims\b/i,
      /\bplatform\s+errors\b/i,
      /\bcontributory\s+negligence\b/i,
    ],
  },
  {
    topic: 'account_termination',
    headingPatterns: [/\btermination\b/i, /\bsuspension\b/i, /\baccount\s+deletion\b/i],
    bodyPatterns: [
      /\bterminate\s+(?:their|any)\s+account/i,
      /\bsuspend\s+(?:or\s+permanently\s+terminate\s+)?(?:any\s+)?account/i,
      /\bprepaid\s+subscription\s+amounts\b/i,
      /\bforfeited\s+upon\s+termination\b/i,
      /\bsole\s+discretion\b.*\bterminate\b/i,
    ],
  },
  {
    topic: 'dispute_resolution',
    headingPatterns: [/\bdispute\s+resolution\b/i, /\barbitration\b/i],
    bodyPatterns: [
      /\bbinding\s+(?:individual\s+)?arbitration\b/i,
      /\bclass.?action\b/i,
      /\blocal\s+courts\b/i,
      /\bconsumer\s+protection\s+laws\b/i,
      /\blocal\s+jurisdiction\b/i,
      /\bordinary\s+civil\s+courts\b/i,
    ],
  },
  {
    topic: 'governing_law',
    headingPatterns: [/\bgoverning\s+law\b/i, /\bvenue\b/i],
    bodyPatterns: [/\bgoverned\s+by\b/i, /\blaws\s+of\s+(?:the\s+)?state\b/i],
  },
  {
    topic: 'tracking_analytics',
    headingPatterns: [/\bcookie/i, /\btelemetry\b/i, /\btracking\b/i],
    bodyPatterns: [/\bcookies?\b/i, /\btelemetry\b/i, /\bdevice\s+identifier/i],
  },
  {
    topic: 'user_accounts',
    headingPatterns: [/\buser\s+account/i, /\bregistration\b/i, /\bacceptance\b/i],
    bodyPatterns: [/\blogin\s+credentials\b/i, /\bpassword\b/i, /\bregistration\b/i],
  },
  {
    topic: 'payment_terms',
    headingPatterns: [/\bpayment\s+terms\b/i, /\bmilestones?\b/i],
    bodyPatterns: [/\bwithhold\b/i, /\b60\s+business\s+days\b/i, /\bmilestone\b/i],
  },
  {
    topic: 'revisions_scope',
    headingPatterns: [/\bscope\s+of\s+work\b/i, /\brevisions\b/i],
    bodyPatterns: [/\breasonable\s+revisions\b/i, /\bstatement\s+of\s+work\b/i],
  },
  {
    topic: 'late_penalties',
    headingPatterns: [/\bdelays?\s+and\s+penalties\b/i, /\bpenalties\b/i],
    bodyPatterns: [/\blate\s+delivery\s+penalty\b/i, /\btime\s+is\s+of\s+the\s+essence\b/i],
  },
];

function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9$\s]/g, ' ')
    .split(/\s+/)
    .filter((tok) => tok.length >= 3 && !STOP_WORDS.has(tok));
}

function buildBigrams(tokens: string[]): Set<string> {
  const bigrams = new Set<string>();
  for (let i = 0; i < tokens.length - 1; i++) {
    bigrams.add(`${tokens[i]}_${tokens[i + 1]}`);
  }
  return bigrams;
}

function jaccardSimilarity(a: Set<string>, b: Set<string>): number {
  if (a.size === 0 || b.size === 0) return 0;
  let intersection = 0;
  for (const item of a) {
    if (b.has(item)) intersection++;
  }
  const union = a.size + b.size - intersection;
  return union === 0 ? 0 : intersection / union;
}

function classifyClauseTopic(heading: string, body: string): {
  primaryTopic: ClauseTopic;
  secondaryTopics: Set<ClauseTopic>;
} {
  const scores = new Map<ClauseTopic, number>();

  for (const entry of TOPIC_KEYWORDS) {
    let score = 0;
    for (const pat of entry.headingPatterns) {
      if (pat.test(heading)) score += 3;
    }
    for (const pat of entry.bodyPatterns) {
      if (pat.test(body)) score += 1.5;
    }
    if (score > 0) {
      scores.set(entry.topic, score);
    }
  }

  if (scores.size === 0) {
    return { primaryTopic: 'general', secondaryTopics: new Set() };
  }

  const ranked = [...scores.entries()].sort((a, b) => b[1] - a[1]);
  const primaryTopic = ranked[0][0];
  const secondaryTopics = new Set(ranked.slice(1).filter(([, s]) => s >= 1.5).map(([t]) => t));
  return { primaryTopic, secondaryTopics };
}

function cleanHeadingLabel(heading: string): string {
  return heading
    .replace(/^#+\s*/, '')
    .replace(/\*\*/g, '')
    .replace(/^\d+(?:\.\d+)?[.)]\s*/, '')
    .trim();
}

function extractNormalizedClauses(analysis: Analysis): NormalizedClause[] {
  const sourceText = (analysis.source_text || '').trim();
  const parsedSections = sourceText ? splitContractSections(sourceText) : [];

  if (parsedSections.length > 0) {
    return parsedSections.map((section, idx) => {
      // Find best matching Clause from analysis.clauses (works for both LLM and fallbackAnalyzer)
      const secTokens = new Set(tokenize(`${section.heading} ${section.body}`));
      let bestClause: Clause | null = null;
      let bestOverlap = 0;

      for (const c of analysis.clauses) {
        const clauseTokens = new Set(tokenize(`${c.title} ${c.quote}`));
        const sim = jaccardSimilarity(secTokens, clauseTokens);
        const quotePrefix = c.quote.slice(0, 60).toLowerCase().replace(/\s+/g, ' ').trim();
        const bodyNorm = section.body.toLowerCase().replace(/\s+/g, ' ');
        const directMatch = quotePrefix.length > 20 && bodyNorm.includes(quotePrefix);
        const score = directMatch ? sim + 0.8 : sim;
        if (score > bestOverlap) {
          bestOverlap = score;
          bestClause = c;
        }
      }

      const fallbackClause = analyzeSection(section);
      const effectiveClause = bestClause && bestOverlap >= 0.4 ? bestClause : fallbackClause;
      const cleanHeading = cleanHeadingLabel(section.heading);
      const { primaryTopic, secondaryTopics } = classifyClauseTopic(cleanHeading, section.body);
      const bodyTokens = tokenize(section.body);

      return {
        index: idx + 1,
        heading: section.heading,
        body: section.body.replace(/\s+/g, ' ').trim(),
        clause: effectiveClause,
        primaryTopic,
        secondaryTopics,
        tokens: new Set(bodyTokens),
        bigrams: buildBigrams(bodyTokens),
        headingTokens: new Set(tokenize(cleanHeading)),
      };
    });
  }

  // Fallback when source_text is absent (e.g., synthetic unit tests passing clauses only)
  return analysis.clauses.map((clause, idx) => {
    const cleanHeading = cleanHeadingLabel(clause.title);
    const body = clause.quote.replace(/\s+/g, ' ').trim();
    const { primaryTopic, secondaryTopics } = classifyClauseTopic(cleanHeading, body);
    const bodyTokens = tokenize(body);
    return {
      index: idx + 1,
      heading: clause.title,
      body,
      clause,
      primaryTopic,
      secondaryTopics,
      tokens: new Set(bodyTokens),
      bigrams: buildBigrams(bodyTokens),
      headingTokens: new Set(tokenize(cleanHeading)),
    };
  });
}

function normalizeForEquality(text: string): string {
  return text
    .toLowerCase()
    .replace(/\*\*/g, '')
    .replace(/^\d+(?:\.\d+)?[.)]\s*/, '')
    .replace(/[^\w\s$%]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function computeAlignmentScore(a: NormalizedClause, b: NormalizedClause): number {
  const tokSim = jaccardSimilarity(a.tokens, b.tokens);
  const biSim = jaccardSimilarity(a.bigrams, b.bigrams);
  const headSim = jaccardSimilarity(a.headingTokens, b.headingTokens);
  const lexicalScore = 0.6 * tokSim + 0.4 * biSim;

  // Guard against matching incompatible specific legal topics purely due to generic boilerplate
  const hasSpecificMismatch =
    a.primaryTopic !== 'general' &&
    b.primaryTopic !== 'general' &&
    a.primaryTopic !== b.primaryTopic &&
    !a.secondaryTopics.has(b.primaryTopic) &&
    !b.secondaryTopics.has(a.primaryTopic);

  if (hasSpecificMismatch && tokSim < 0.45 && headSim < 0.5) {
    return 0;
  }

  let topicScore = 0;
  if (a.primaryTopic === b.primaryTopic && a.primaryTopic !== 'general') {
    topicScore = 0.55;
  } else if (a.secondaryTopics.has(b.primaryTopic) || b.secondaryTopics.has(a.primaryTopic)) {
    topicScore = 0.25;
  }

  return topicScore + 0.45 * lexicalScore + 0.15 * headSim;
}

const TOPIC_DISPLAY_NAMES: Record<ClauseTopic, string> = {
  subscription_renewal: 'Subscription & Automatic Renewal',
  refund_policy: 'Refund Policy',
  intellectual_property: 'Intellectual Property & Content Licensing',
  data_privacy_sharing: 'Data Privacy & Third-Party Sharing',
  confidentiality_data_usage: 'Confidentiality & Data Usage',
  pricing_changes: 'Pricing & Policy Changes',
  terms_modification: 'Terms Modification & Acceptance',
  limitation_of_liability: 'Limitation of Liability',
  indemnification: 'Indemnification',
  account_termination: 'Account Suspension & Termination',
  dispute_resolution: 'Dispute Resolution',
  governing_law: 'Governing Law',
  tracking_analytics: 'Telemetry & Cookies',
  user_accounts: 'User Accounts & Credentials',
  payment_terms: 'Payment Terms & Milestones',
  revisions_scope: 'Scope of Work & Revisions',
  late_penalties: 'Late Delivery Penalties',
  general: 'Contract Provision',
};

function joinList(items: string[]): string {
  if (items.length === 0) return '';
  if (items.length === 1) return items[0];
  if (items.length === 2) return `${items[0]} and ${items[1]}`;
  return `${items.slice(0, -1).join(', ')}, and ${items[items.length - 1]}`;
}

function extractFactMatches(text: string, specs: Array<[RegExp, string]>): string[] {
  const out: string[] = [];
  for (const [re, label] of specs) {
    if (re.test(text) && !out.includes(label)) out.push(label);
  }
  return out;
}

function assessClauseRiskSignals(body: string, heading: string): {
  riskRank: number; // 0 = protective/fair, 1 = neutral/minor, 2 = moderate caution, 3 = high risk, 4 = critical
  protections: string[];
  restrictions: string[];
  details: string[];
} {
  const protections: string[] = [];
  const restrictions: string[] = [];
  const details: string[] = [];
  let riskRank = 1;

  const combined = `${heading}\n${body}`;

  // Protective signals
  if (/cancel.*at\s+any\s+time/i.test(body) && !/non-refundable|at\s+least\s+\d+\s+days?\s+before/i.test(body)) {
    protections.push('allows cancellation at any time');
    riskRank = 0;
  }
  if (/refund\s+within\s+\d+\s+days|full\s+refund/i.test(body) && !/non-refundable/i.test(body)) {
    const m = body.match(/(\d+\s+days)/i);
    protections.push(`${m ? m[1] : 'initial'} refund right`);
    riskRank = 0;
  }
  if (/retain(?:s)?\s+full\s+ownership/i.test(body) && !/perpetual|irrevocable/i.test(body)) {
    protections.push('retains full user ownership with limited service license');
    riskRank = 0;
  }
  if (/not\s+(?:be\s+)?(?:sold|sell).*advertisers|not\s+(?:be\s+)?used\s+to\s+train.*ai/i.test(body)) {
    protections.push('prohibits selling data to advertisers and non-consensual AI training');
    riskRank = 0;
  }
  if (/at\s+least\s+\d+\s+days['’]?\s*(?:advance\s+)?(?:notice|before\s+implementation)/i.test(body) && !/without\s+prior\s+notice/i.test(body)) {
    const m = body.match(/(\d+\s+days)/i);
    protections.push(`requires at least ${m ? m[1] : 'advance'} notice before changes`);
    riskRank = 0;
  }
  if (/applicable\s+consumer\s+protection\s+laws|local\s+jurisdiction|ordinary\s+civil\s+courts/i.test(body) && !/arbitration/i.test(body)) {
    protections.push('preserves consumer protection laws and local court rights');
    riskRank = 0;
  }
  if (/reasonable\s+notice\s+and\s+an\s+opportunity\s+to\s+resolve/i.test(body)) {
    protections.push('requires reasonable notice and opportunity to resolve violations');
    riskRank = 0;
  }
  if (/liability\s+will\s+be\s+determined\s+in\s+accordance\s+with\s+applicable\s+laws/i.test(body)) {
    protections.push('determines liability under applicable law');
    riskRank = 0;
  }

  // Restrictive / Risk signals (strictly grounded in actual text)
  if (/perpetual.*irrevocable|irrevocable.*worldwide.*royalty-free/i.test(body)) {
    const scope = extractFactMatches(body, [
      [/perpetual/i, 'perpetual'],
      [/irrevocable/i, 'irrevocable'],
      [/worldwide/i, 'worldwide'],
      [/royalty-free/i, 'royalty-free'],
      [/transferable/i, 'transferable'],
      [/sublicensable/i, 'sublicensable'],
    ]);
    const uses = extractFactMatches(body, [
      [/commercialize/i, 'commercialize'],
      [/modify/i, 'modify'],
      [/distribute/i, 'distribute'],
      [/derivative\s+works/i, 'create derivative works'],
      [/ai\s+model\s+training|train.*(?:ai|machine\s+learning)/i, 'train AI models'],
    ]);
    restrictions.push(`grants a ${scope.join(', ')} license${uses.length ? ` to ${joinList(uses)}` : ''}`);
    riskRank = Math.max(riskRank, 4);
  }

  if (/(?:share|sell|disclose|transfer).*(?:affiliates|advertisers|data\s+brokers|commercial\s+partners)/i.test(body)) {
    const rec = extractFactMatches(body, [
      [/affiliates/i, 'affiliates'],
      [/advertisers/i, 'advertisers'],
      [/data\s+brokers/i, 'data brokers'],
      [/commercial\s+partners/i, 'commercial partners'],
    ]);
    const noConsent = /without\s+(?:additional\s+)?notification\s+or\s+consent/i.test(body);
    restrictions.push(`allows sharing user content and data with ${joinList(rec)}${noConsent ? ' without additional notification or consent' : ''}`);
    riskRank = Math.max(riskRank, 4);
  }

  if (/confidential(?:\s+business)?\s+documents?.*(?:research|marketing|analytics|ai\s+development|commercial\s+purposes)|no\s+guarantee.*re-?identif/i.test(body)) {
    const purposes = extractFactMatches(body, [
      [/research/i, 'research'],
      [/marketing/i, 'marketing'],
      [/analytics/i, 'analytics'],
      [/ai\s+development/i, 'AI development'],
      [/commercial\s+purposes/i, 'commercial purposes'],
    ]);
    const reId = /no\s+guarantee.*re-?identif/i.test(body);
    restrictions.push(`allows using confidential business documents for ${joinList(purposes)}${reId ? ' with no guarantee against re-identification' : ''}`);
    riskRank = Math.max(riskRank, 4);
  }

  if (/cancellation\s+requests?\s+must\s+be\s+submitted\s+at\s+least\s+[^.]+|cancellations?\s+must\s+be\s+made\s+at\s+least\s+[^.]+|non-refundable/i.test(body)) {
    const winMatch = body.match(/at\s+least\s+([^,.]+?\s+(?:before|prior\s+to)\s+[^,.]+)/i);
    if (winMatch) details.push(`requires cancelling at least ${winMatch[1].trim()}`);
    if (/strictly\s+non-refundable|non-refundable/i.test(body)) details.push('makes payments strictly non-refundable');
    restrictions.push(joinList(details));
    riskRank = Math.max(riskRank, 3);
  }

  if (/(?:modify|change|update).*(?:without\s+prior\s+notice|at\s+any\s+time)|effective\s+immediately\s+upon\s+publication|without\s+(?:prior\s+notice|individual\s+notification)|unconditional\s+acceptance/i.test(body)) {
    const items = extractFactMatches(body, [
      [/subscription\s+pricing|pricing/i, 'pricing'],
      [/service\s+features/i, 'service features'],
      [/refund\s+policies/i, 'refund policies'],
      [/contractual\s+provisions|revised\s+terms|these\s+terms/i, 'contract terms'],
    ]);
    const immediate = /effective\s+immediately\s+upon\s+publication/i.test(body);
    const noIndiv = /have\s+not\s+received\s+individual\s+notification/i.test(body);
    const noPrior = /without\s+prior\s+notice/i.test(body);
    restrictions.push(
      `permits unilateral changes to ${items.length ? joinList(items) : 'terms'}${noPrior ? ' without prior notice' : immediate ? ' effective immediately upon publication' : ''}${noIndiv ? ' even without individual notification' : ''}`
    );
    riskRank = Math.max(riskRank, noPrior || immediate || noIndiv ? 3 : 2);
  }

  if (/(?:maximum\s+aggregate\s+liability|total\s+aggregate\s+liability|shall\s+not\s+be\s+liable)/i.test(body) && !/12\s*months|twelve\s*\(?12\)?\s*months/i.test(body)) {
    const dollarMatch = body.match(/\$\s?\d[\d,]*(?:\.\d{2})?/);
    const periodMatch = body.match(/(?:preceding|prior)\s+((?:\d+|one|two|three|six)\s*(?:\(\d+\)\s*)?(?:days?|months?))/i);
    const disclaimed = extractFactMatches(body, [
      [/data\s+loss/i, 'data loss'],
      [/unauthorized\s+access/i, 'unauthorized access'],
      [/financial\s+losses/i, 'financial losses'],
      [/business\s+interruption/i, 'business interruption'],
      [/ai-generated\s+content/i, 'AI-generated content damages'],
      [/indirect|consequential|incidental|punitive/i, 'consequential damages'],
    ]);
    const capPart = dollarMatch
      ? `caps aggregate liability at ${dollarMatch[0]}`
      : periodMatch
        ? `caps aggregate liability at amounts paid during the preceding ${periodMatch[1]}`
        : 'limits aggregate liability';
    restrictions.push(`${capPart}${disclaimed.length ? ` and disclaims liability for ${joinList(disclaimed)}` : ''}`);
    riskRank = Math.max(riskRank, dollarMatch || periodMatch || disclaimed.length >= 2 ? 3 : 2);
  }

  if (/(?:indemnif|hold\s+harmless)/i.test(combined) && /(?:platform\s+errors|inaccuracies|own\s+negligence|contributory\s+negligence|ai-generated\s+outputs|arising\s+from\s+platform\s+usage)/i.test(body)) {
    const fault = extractFactMatches(body, [
      [/platform\s+errors/i, 'platform errors'],
      [/inaccuracies/i, 'inaccuracies'],
      [/(?:own|contributory)\s+negligence/i, "the company's own negligence"],
      [/ai-generated\s+outputs/i, 'AI-generated outputs'],
    ]);
    restrictions.push(`requires users to indemnify and defend the company for claims${fault.length ? `, including ${joinList(fault)}` : ''}`);
    riskRank = Math.max(riskRank, 3);
  }

  if (/suspend\s+or\s+permanently\s+terminate|terminat.*sole\s+discretion|forfeited\s+upon\s+termination/i.test(body)) {
    const parts = extractFactMatches(body, [
      [/sole\s+discretion/i, 'at its sole discretion'],
      [/without\s+prior\s+notice/i, 'without prior notice'],
      [/without.*explanation/i, 'without explanation'],
      [/forfeited\s+upon\s+termination|without.*refund/i, 'with forfeiture of prepaid subscription amounts'],
    ]);
    restrictions.push(`allows account suspension or termination ${parts.join(', ')}`);
    riskRank = Math.max(riskRank, 3);
  }

  if (/binding\s+(?:individual\s+)?arbitration/i.test(body)) {
    const venueMatch = body.match(/in\s+([A-Z][a-zA-Z]+(?:,\s*[A-Z][a-zA-Z\s]+)?)(?:\.|,|\s+with|\s+under)/);
    const classWaiver = /class.?action/i.test(body);
    const localWaiver = /local\s+courts/i.test(body);
    restrictions.push(
      `mandates binding arbitration${venueMatch ? ` in ${venueMatch[1].trim()}` : ''}${classWaiver ? ', waives class-action lawsuits' : ''}${localWaiver ? ', and bars local court proceedings' : ''}`
    );
    riskRank = Math.max(riskRank, classWaiver || localWaiver || venueMatch ? 3 : 2);
  }

  return { riskRank, protections, restrictions, details };
}

function rankToSeverity(rank: number): DiffSeverity {
  if (rank >= 4) return 'critical';
  if (rank === 3) return 'high';
  if (rank === 2) return 'medium';
  return 'low';
}

function riskLevelToRank(level: RiskLevel): number {
  if (level === 'red') return 3;
  if (level === 'yellow') return 2;
  return 0;
}

function computeClauseDeltaPoints(
  changeType: 'NEW' | 'MODIFIED' | 'REMOVED',
  severity: DiffSeverity,
  impact: DiffConsumerImpact
): number {
  const magnitude =
    severity === 'critical' ? 14 :
    severity === 'high' ? 10 :
    severity === 'medium' ? 5 : 2;

  if (impact === 'disadvantages') {
    return changeType === 'MODIFIED' || changeType === 'NEW' || changeType === 'REMOVED' ? -magnitude : 0;
  }
  if (impact === 'benefits') {
    return Math.round(magnitude * 0.8);
  }
  return 0;
}

function buildModifiedItem(orig: NormalizedClause, upd: NormalizedClause, idx: number): DiffClauseItem {
  const origSignals = assessClauseRiskSignals(orig.body, orig.heading);
  const updSignals = assessClauseRiskSignals(upd.body, upd.heading);

  const origEffectiveRank = Math.max(origSignals.riskRank, riskLevelToRank(orig.clause.risk_level));
  const updEffectiveRank = Math.max(updSignals.riskRank, riskLevelToRank(upd.clause.risk_level));

  let consumerImpact: DiffConsumerImpact = 'neutral';
  if (updEffectiveRank > origEffectiveRank || (updSignals.restrictions.length > origSignals.restrictions.length) || (origSignals.protections.length > updSignals.protections.length)) {
    consumerImpact = 'disadvantages';
  } else if (updEffectiveRank < origEffectiveRank || (updSignals.protections.length > origSignals.protections.length && updSignals.restrictions.length <= origSignals.restrictions.length)) {
    consumerImpact = 'benefits';
  }

  const severity = consumerImpact === 'benefits'
    ? 'low'
    : rankToSeverity(Math.max(updSignals.riskRank, origSignals.riskRank === 0 && updEffectiveRank >= 3 ? 3 : updEffectiveRank));

  const topic = upd.primaryTopic !== 'general' ? upd.primaryTopic : orig.primaryTopic;
  const clauseName = cleanHeadingLabel(upd.heading) || TOPIC_DISPLAY_NAMES[topic];

  let explanation = '';
  if (consumerImpact === 'disadvantages') {
    const removedPart = origSignals.protections.length > 0
      ? `Removes or replaces original protection (${joinList(origSignals.protections)}). `
      : '';
    const addedPart = updSignals.restrictions.length > 0
      ? `Updated clause ${joinList(updSignals.restrictions)}.`
      : `Updated wording introduces more restrictive terms than the original clause: ${upd.clause.plain_english}`;
    explanation = `${removedPart}${addedPart}`.trim();
  } else if (consumerImpact === 'benefits') {
    explanation = updSignals.protections.length > 0
      ? `Updated clause strengthens consumer rights: ${joinList(updSignals.protections)}.`
      : `Updated wording reduces contractual risk compared to Version 1: ${upd.clause.plain_english}`;
  } else {
    explanation = `Clause wording was updated from Version 1 without materially shifting consumer risk.`;
  }

  const riskShiftSummary =
    consumerImpact === 'disadvantages'
      ? `More restrictive (${orig.clause.risk_level.toUpperCase()} → ${upd.clause.risk_level.toUpperCase()})`
      : consumerImpact === 'benefits'
        ? `Improved for consumer (${orig.clause.risk_level.toUpperCase()} → ${upd.clause.risk_level.toUpperCase()})`
        : 'Substantively neutral change';

  return {
    id: `diff-mod-${idx}`,
    topic,
    clauseName,
    changeType: 'MODIFIED',
    severity,
    consumerImpact,
    originalSectionLabel: `Original Section ${orig.index}`,
    updatedSectionLabel: `Updated Section ${upd.index}`,
    originalQuote: orig.body,
    updatedQuote: upd.body,
    explanation,
    riskShiftSummary,
    originalRiskLevel: orig.clause.risk_level,
    updatedRiskLevel: upd.clause.risk_level,
    deltaPoints: computeClauseDeltaPoints('MODIFIED', severity, consumerImpact),
  };
}

function buildNewItem(upd: NormalizedClause, idx: number): DiffClauseItem {
  const updSignals = assessClauseRiskSignals(upd.body, upd.heading);
  const rank = Math.max(updSignals.riskRank, riskLevelToRank(upd.clause.risk_level));

  let consumerImpact: DiffConsumerImpact = 'neutral';
  if (updSignals.restrictions.length > 0 || rank >= 2) {
    consumerImpact = 'disadvantages';
  } else if (updSignals.protections.length > 0) {
    consumerImpact = 'benefits';
  }

  const severity = consumerImpact === 'benefits' ? 'low' : rankToSeverity(rank);
  const clauseName = cleanHeadingLabel(upd.heading) || TOPIC_DISPLAY_NAMES[upd.primaryTopic];

  const explanation = updSignals.restrictions.length > 0
    ? `New provision added in Version 2 that ${joinList(updSignals.restrictions)}.`
    : updSignals.protections.length > 0
      ? `New consumer-friendly provision added in Version 2: ${joinList(updSignals.protections)}.`
      : upd.clause.plain_english;

  return {
    id: `diff-new-${idx}`,
    topic: upd.primaryTopic,
    clauseName,
    changeType: 'NEW',
    severity,
    consumerImpact,
    originalSectionLabel: null,
    updatedSectionLabel: `Updated Section ${upd.index}`,
    originalQuote: null,
    updatedQuote: upd.body,
    explanation,
    riskShiftSummary: consumerImpact === 'disadvantages' ? 'Newly introduced risk' : consumerImpact === 'benefits' ? 'Newly added protection' : 'Newly added standard clause',
    originalRiskLevel: null,
    updatedRiskLevel: upd.clause.risk_level,
    deltaPoints: computeClauseDeltaPoints('NEW', severity, consumerImpact),
  };
}

function buildRemovedItem(orig: NormalizedClause, idx: number): DiffClauseItem {
  const origSignals = assessClauseRiskSignals(orig.body, orig.heading);
  const wasProtective = origSignals.protections.length > 0 || orig.clause.risk_level === 'green';
  const wasRisky = origSignals.restrictions.length > 0 || orig.clause.risk_level === 'red';

  let consumerImpact: DiffConsumerImpact = 'neutral';
  let severity: DiffSeverity = 'low';
  let explanation = '';
  let riskShiftSummary = '';

  if (wasProtective && !wasRisky) {
    consumerImpact = 'disadvantages';
    // Removing refund, cancellation, privacy, or court protections is High risk
    severity = origSignals.protections.length > 0 ? 'high' : 'medium';
    explanation = origSignals.protections.length > 0
      ? `Consumer protection removed in Version 2: the original agreement ${joinList(origSignals.protections)}, which is no longer provided in the updated terms.`
      : `Original standard provision ("${cleanHeadingLabel(orig.heading)}") was removed from Version 2.`;
    riskShiftSummary = 'Removed consumer protection';
  } else if (wasRisky) {
    consumerImpact = 'benefits';
    severity = 'low';
    explanation = `Restrictive clause from Version 1 ("${cleanHeadingLabel(orig.heading)}") was removed in Version 2.`;
    riskShiftSummary = 'Removed risk clause';
  } else {
    explanation = `Provision ("${cleanHeadingLabel(orig.heading)}") from Version 1 does not appear in Version 2.`;
    riskShiftSummary = 'Clause removed';
  }

  return {
    id: `diff-rem-${idx}`,
    topic: orig.primaryTopic,
    clauseName: cleanHeadingLabel(orig.heading) || TOPIC_DISPLAY_NAMES[orig.primaryTopic],
    changeType: 'REMOVED',
    severity,
    consumerImpact,
    originalSectionLabel: `Original Section ${orig.index}`,
    updatedSectionLabel: null,
    originalQuote: orig.body,
    updatedQuote: null,
    explanation,
    riskShiftSummary,
    originalRiskLevel: orig.clause.risk_level,
    updatedRiskLevel: null,
    deltaPoints: computeClauseDeltaPoints('REMOVED', severity, consumerImpact),
  };
}

function buildUnchangedItem(orig: NormalizedClause, upd: NormalizedClause, idx: number): DiffClauseItem {
  return {
    id: `diff-unchanged-${idx}`,
    topic: upd.primaryTopic !== 'general' ? upd.primaryTopic : orig.primaryTopic,
    clauseName: cleanHeadingLabel(upd.heading) || cleanHeadingLabel(orig.heading),
    changeType: 'UNCHANGED',
    severity: 'low',
    consumerImpact: 'neutral',
    originalSectionLabel: `Original Section ${orig.index}`,
    updatedSectionLabel: `Updated Section ${upd.index}`,
    originalQuote: orig.body,
    updatedQuote: upd.body,
    explanation: 'This clause is substantively unchanged between Version 1 and Version 2.',
    riskShiftSummary: 'Unchanged',
    originalRiskLevel: orig.clause.risk_level,
    updatedRiskLevel: upd.clause.risk_level,
    deltaPoints: 0,
  };
}

function buildScoreCategories(changedItems: DiffClauseItem[]): DiffScoreCategory[] {
  const buckets: Record<DiffScoreCategory['key'], DiffScoreCategory> = {
    removed_protections: {
      key: 'removed_protections',
      label: 'Removed Consumer Protections',
      pointsDelta: 0,
      count: 0,
      description: 'Refund rights, cancellation safeguards, or protective terms eliminated in Version 2.',
    },
    liability_dispute: {
      key: 'liability_dispute',
      label: 'Liability, Indemnity & Dispute Shifts',
      pointsDelta: 0,
      count: 0,
      description: 'New or tightened liability caps, one-sided indemnities, and arbitration/court waivers.',
    },
    transparency_privacy: {
      key: 'transparency_privacy',
      label: 'Transparency & Privacy Erosion',
      pointsDelta: 0,
      count: 0,
      description: 'Third-party data sharing, commercial use of confidential data, or removal of advance notice.',
    },
    escalated_risks: {
      key: 'escalated_risks',
      label: 'Escalated Existing Clauses',
      pointsDelta: 0,
      count: 0,
      description: 'Existing provisions (IP licensing, auto-renewal, termination) made substantially more restrictive.',
    },
    new_risks: {
      key: 'new_risks',
      label: 'Other Newly Introduced Risks',
      pointsDelta: 0,
      count: 0,
      description: 'Additional unfavorable clauses introduced for the first time in Version 2.',
    },
    consumer_improvements: {
      key: 'consumer_improvements',
      label: 'Consumer-Friendly Improvements',
      pointsDelta: 0,
      count: 0,
      description: 'Added protections or removed/softened restrictive obligations.',
    },
  };

  for (const item of changedItems) {
    if (item.consumerImpact === 'benefits') {
      buckets.consumer_improvements.count += 1;
      buckets.consumer_improvements.pointsDelta += item.deltaPoints;
      continue;
    }
    if (item.consumerImpact !== 'disadvantages') continue;

    if (item.changeType === 'REMOVED') {
      buckets.removed_protections.count += 1;
      buckets.removed_protections.pointsDelta += item.deltaPoints;
    } else if (
      item.topic === 'limitation_of_liability' ||
      item.topic === 'indemnification' ||
      item.topic === 'dispute_resolution'
    ) {
      buckets.liability_dispute.count += 1;
      buckets.liability_dispute.pointsDelta += item.deltaPoints;
    } else if (
      item.topic === 'data_privacy_sharing' ||
      item.topic === 'confidentiality_data_usage' ||
      item.topic === 'pricing_changes' ||
      item.topic === 'terms_modification' ||
      item.topic === 'tracking_analytics'
    ) {
      buckets.transparency_privacy.count += 1;
      buckets.transparency_privacy.pointsDelta += item.deltaPoints;
    } else if (item.changeType === 'MODIFIED') {
      buckets.escalated_risks.count += 1;
      buckets.escalated_risks.pointsDelta += item.deltaPoints;
    } else {
      buckets.new_risks.count += 1;
      buckets.new_risks.pointsDelta += item.deltaPoints;
    }
  }

  return Object.values(buckets).filter((b) => b.count > 0);
}

/**
 * Semantically aligns clauses between Original (Version 1) and Updated (Version 2)
 * agreements independent of section numbering, classifies NEW / MODIFIED / REMOVED / UNCHANGED,
 * and computes a grounded, explainable risk-change breakdown.
 */
export function compareContractAnalyses(
  originalAnalysis: Analysis,
  updatedAnalysis: Analysis
): ContractDiffResult {
  const origList = extractNormalizedClauses(originalAnalysis);
  const updList = extractNormalizedClauses(updatedAnalysis);

  const candidates: Array<{ i: number; j: number; score: number }> = [];
  for (let i = 0; i < origList.length; i++) {
    for (let j = 0; j < updList.length; j++) {
      const score = computeAlignmentScore(origList[i], updList[j]);
      if (score >= 0.35) {
        candidates.push({ i, j, score });
      }
    }
  }

  // Greedy maximum-weight 1-to-1 matching
  candidates.sort((a, b) => b.score - a.score);
  const matchedOrig = new Set<number>();
  const matchedUpd = new Set<number>();
  const pairs: Array<{ i: number; j: number }> = [];

  for (const cand of candidates) {
    if (!matchedOrig.has(cand.i) && !matchedUpd.has(cand.j)) {
      matchedOrig.add(cand.i);
      matchedUpd.add(cand.j);
      pairs.push({ i: cand.i, j: cand.j });
    }
  }

  // Sort matched pairs by Version 2 order for clean reading
  pairs.sort((a, b) => a.j - b.j);

  const items: DiffClauseItem[] = [];
  let seq = 1;

  // Map updated index -> diff item so Version 2 ordering is preserved, followed by removed V1 clauses
  const updItemMap = new Map<number, DiffClauseItem>();

  for (const { i, j } of pairs) {
    const orig = origList[i];
    const upd = updList[j];
    const normOrig = normalizeForEquality(orig.body);
    const normUpd = normalizeForEquality(upd.body);

    if (normOrig === normUpd) {
      updItemMap.set(j, buildUnchangedItem(orig, upd, seq++));
    } else {
      updItemMap.set(j, buildModifiedItem(orig, upd, seq++));
    }
  }

  for (let j = 0; j < updList.length; j++) {
    if (updItemMap.has(j)) {
      items.push(updItemMap.get(j)!);
    } else {
      items.push(buildNewItem(updList[j], seq++));
    }
  }

  for (let i = 0; i < origList.length; i++) {
    if (!matchedOrig.has(i)) {
      items.push(buildRemovedItem(origList[i], seq++));
    }
  }

  const unchangedItems = items.filter((it) => it.changeType === 'UNCHANGED');
  const changedItems = items.filter((it) => it.changeType !== 'UNCHANGED');

  const counts = {
    new: items.filter((it) => it.changeType === 'NEW').length,
    modified: items.filter((it) => it.changeType === 'MODIFIED').length,
    removed: items.filter((it) => it.changeType === 'REMOVED').length,
    unchanged: unchangedItems.length,
    disadvantagesConsumer: changedItems.filter((it) => it.consumerImpact === 'disadvantages').length,
    benefitsConsumer: changedItems.filter((it) => it.consumerImpact === 'benefits').length,
    removedProtections: changedItems.filter((it) => it.changeType === 'REMOVED' && it.consumerImpact === 'disadvantages').length,
  };

  const scoreCategories = buildScoreCategories(changedItems);
  const methodologySummary =
    changedItems.length === 0
      ? 'Version 1 and Version 2 are substantively identical; no risk shifts or removed protections were detected.'
      : `Evaluated ${origList.length} original sections against ${updList.length} updated sections using semantic topic alignment. Detected ${counts.modified} modified, ${counts.new} new, and ${counts.removed} removed clauses (${counts.unchanged} unchanged hidden by default). Health shift reflects added risks, severity escalations, removed consumer protections, and liability/privacy shifts rather than raw clause counts.`;

  return {
    items,
    changedItems,
    unchangedItems,
    counts,
    originalSectionCount: origList.length,
    updatedSectionCount: updList.length,
    scoreCategories,
    methodologySummary,
  };
}

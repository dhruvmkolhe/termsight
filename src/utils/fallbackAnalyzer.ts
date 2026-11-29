import type { Analysis, Clause, ContractSection } from '../types/contract';

function getDocumentTitle(text: string): string {
  const firstLine = text.split('\n').map((line) => line.trim()).find(Boolean) || 'Untitled agreement';
  return firstLine.replace(/^#+\s*/, '').replace(/^\*\*|\*\*$/g, '').replace(/\s+/g, ' ').slice(0, 100);
}

function stripMarkdownDecorators(line: string): string {
  return line
    .trim()
    .replace(/^#{1,6}\s+/, '')
    .replace(/^(?:\*\*|__)(.*)(?:\*\*|__)$/, '$1')
    .replace(/\*\*/g, '')
    .trim();
}

function isDocumentHeaderLine(cleanedLine: string): boolean {
  if (/^\d+[.)]\s+/.test(cleanedLine)) return false;
  if (/^(?:SECTION|ARTICLE|CLAUSE)\s+[\dIVXLCDM]+/i.test(cleanedLine)) return false;
  if (/^(?:last updated|effective date|updated|version\s+\d+)\s*[:\-–]/i.test(cleanedLine)) return true;
  if (
    cleanedLine.length < 180 &&
    /(?:terms of (?:service|use)|privacy policy|eula|user agreement|service agreement|contractor agreement|renewal agreement|agreement \(amended\)|independent contractor)/i.test(
      cleanedLine
    )
  ) {
    return true;
  }
  return false;
}

function parseHeadingCandidate(rawLine: string): { isHeading: boolean; heading: string; inlineBody: string } {
  const trimmed = rawLine.trim();
  if (!trimmed) return { isHeading: false, heading: '', inlineBody: '' };

  const hasMarkdownHeading = /^#{1,6}\s+/.test(trimmed);
  const hasBoldWrap = /^(?:\*\*|__).+(?:\*\*|__)$/.test(trimmed);
  const stripped = stripMarkdownDecorators(trimmed);

  // Numbered heading: "1. Subscription and Renewal" or "1) ACCEPTANCE"
  const numberedMatch = stripped.match(/^(\d+(?:\.\d+)?[.)]\s+)(.+)$/);
  if (numberedMatch) {
    const rest = numberedMatch[2].trim();
    const sentenceCount = (rest.match(/[.!?](?:\s|$)/g) || []).length;
    // Standalone heading if short, wrapped in markdown, ALL CAPS, or no mid-line sentence split
    if (hasMarkdownHeading || hasBoldWrap || (rest.length <= 95 && sentenceCount === 0 && !rest.endsWith('.'))) {
      return { isHeading: true, heading: stripped, inlineBody: '' };
    }
    // Check "1. Heading: Body..." pattern
    const colonSplit = rest.match(/^([^:]{3,65}):\s+(.+)$/);
    if (colonSplit && colonSplit[2].length > 20) {
      return { isHeading: true, heading: `${numberedMatch[1]}${colonSplit[1].trim()}`, inlineBody: colonSplit[2].trim() };
    }
    // Full numbered paragraph on a single line
    return { isHeading: true, heading: `${numberedMatch[1]}${rest.slice(0, 60).trim()}`, inlineBody: rest };
  }

  // Named section: "SECTION 1: ..." / "ARTICLE II - ..."
  const namedMatch = stripped.match(/^((?:SECTION|ARTICLE|CLAUSE)\s+[\dIVXLCDM]+)(?:[:.\-\s]+(.*))?$/i);
  if (namedMatch) {
    const rest = (namedMatch[2] || '').trim();
    if (!rest || rest.length <= 85 && !rest.endsWith('.')) {
      return { isHeading: true, heading: stripped, inlineBody: '' };
    }
    return { isHeading: true, heading: namedMatch[1].trim(), inlineBody: rest };
  }

  // Standalone markdown subheading (## ...), bold heading (**Refund Policy**), or ALL-CAPS heading
  const isAllCaps = /^[A-Z][A-Z0-9\s,&/()\-–]{3,80}:?$/.test(stripped) && /[A-Z]{3}/.test(stripped);
  if (
    (hasMarkdownHeading || hasBoldWrap || isAllCaps) &&
    stripped.length <= 100 &&
    !stripped.endsWith('.') &&
    !isDocumentHeaderLine(stripped)
  ) {
    return { isHeading: true, heading: stripped.replace(/:$/, ''), inlineBody: '' };
  }

  return { isHeading: false, heading: '', inlineBody: '' };
}

function truncateAtWordBoundary(text: string, maxLen = 650): string {
  const normalized = text.replace(/\s+/g, ' ').trim();
  if (normalized.length <= maxLen) return normalized;
  const slice = normalized.slice(0, maxLen);
  const lastSpace = slice.lastIndexOf(' ');
  return `${(lastSpace > maxLen * 0.6 ? slice.slice(0, lastSpace) : slice).trim()}…`;
}

/**
 * Splits a contract into structured sections, keeping each section's heading attached
 * to its contractual body so headings are never analyzed as standalone clauses.
 */
export function splitContractSections(text: string): ContractSection[] {
  const cleanedText = text
    .replace(/\r\n/g, '\n')
    .replace(/\[\s*(?:🔴|🟡|🟢)?\s*(?:RED|YELLOW|GREEN)\s*FLAG[^\]]*\]/gi, '')
    .trim();

  if (!cleanedText) return [];

  const lines = cleanedText.split('\n');
  const sections: ContractSection[] = [];
  let currentHeading = '';
  let currentBodyLines: string[] = [];
  let seenFirstSection = false;

  const flushCurrent = () => {
    const body = currentBodyLines.join('\n').replace(/\n{3,}/g, '\n\n').trim();
    if (!body && !currentHeading) return;
    // Never emit a bare heading with no contractual body unless no sections exist at all
    if (!body) {
      currentHeading = '';
      currentBodyLines = [];
      return;
    }
    const raw = currentHeading ? `${currentHeading}\n${body}` : body;
    sections.push({
      index: sections.length + 1,
      heading: currentHeading || `Section ${sections.length + 1}`,
      body,
      raw,
    });
    currentHeading = '';
    currentBodyLines = [];
  };

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) {
      if (currentBodyLines.length > 0 && currentBodyLines[currentBodyLines.length - 1] !== '') {
        currentBodyLines.push('');
      }
      continue;
    }

    const stripped = stripMarkdownDecorators(trimmed);

    // Skip document-level title/metadata lines before the first clause (or standalone doc headers)
    if (isDocumentHeaderLine(stripped) && (!seenFirstSection || /^#\s+/.test(trimmed))) {
      continue;
    }

    const candidate = parseHeadingCandidate(trimmed);
    if (candidate.isHeading) {
      flushCurrent();
      seenFirstSection = true;
      currentHeading = candidate.heading;
      if (candidate.inlineBody) {
        currentBodyLines.push(candidate.inlineBody);
      }
      continue;
    }

    seenFirstSection = true;
    currentBodyLines.push(trimmed);
  }

  flushCurrent();

  // Fallback for unheaded multi-paragraph prose
  if (sections.length === 0) {
    const paragraphs = cleanedText
      .split(/\n\s*\n/)
      .map((p) => p.trim())
      .filter((p) => p.length > 0 && !isDocumentHeaderLine(stripMarkdownDecorators(p)));

    for (let i = 0; i < paragraphs.length; i++) {
      const p = paragraphs[i];
      const stripped = stripMarkdownDecorators(p);
      const isShortHeadingLike =
        stripped.length < 95 &&
        !/[.!?]$/.test(stripped) &&
        i + 1 < paragraphs.length;

      if (isShortHeadingLike) {
        const body = paragraphs[i + 1];
        sections.push({
          index: sections.length + 1,
          heading: stripped,
          body,
          raw: `${stripped}\n${body}`,
        });
        i++;
      } else if (p.length >= 25) {
        sections.push({
          index: sections.length + 1,
          heading: `Clause ${sections.length + 1}`,
          body: p,
          raw: p,
        });
      }
    }
  }

  return sections;
}

function extractMatchedTerms(text: string, candidates: Array<[RegExp, string]>): string[] {
  const found: string[] = [];
  for (const [regex, label] of candidates) {
    if (regex.test(text) && !found.includes(label)) {
      found.push(label);
    }
  }
  return found;
}

function joinList(items: string[]): string {
  if (items.length === 0) return '';
  if (items.length === 1) return items[0];
  if (items.length === 2) return `${items[0]} and ${items[1]}`;
  return `${items.slice(0, -1).join(', ')}, and ${items[items.length - 1]}`;
}

export function analyzeSection(section: ContractSection): Clause {
  const heading = section.heading;
  const body = section.body;
  const combined = `${heading}\n${body}`;
  const cleanQuote = truncateAtWordBoundary(body, 650);
  const cleanTitle = heading.replace(/^\d+(?:\.\d+)?[.)]\s+/, '').trim().slice(0, 100);

  // 1. Consumer-Friendly Protections (checked before risk triggers so negations aren't misflagged)

  // Fair Data Privacy / No Selling / No AI Training Without Consent
  if (
    /(?:will|shall|do)\s+not\s+(?:be\s+)?(?:sold|sell|shared?|disclosed?)\s+to\s+(?:third.?part|advertisers)/i.test(body) ||
    /(?:not|never)\s+(?:be\s+)?used\s+to\s+train\s+(?:public\s+)?(?:ai|artificial intelligence|machine learning)\s+models?(?:\s+without\s+explicit\s+(?:user\s+)?consent)?/i.test(body) ||
    /never\s+license,\s*sell,\s*or\s*train\s+ai\s+models/i.test(body)
  ) {
    const protections = extractMatchedTerms(body, [
      [/(?:not|never).*(?:sold|sell).*advertisers/i, 'prohibits selling user data to third-party advertisers'],
      [/(?:not|never).*(?:used to )?train.*(?:ai|machine learning)/i, 'prohibits training AI models on uploaded documents without explicit consent'],
      [/processed securely/i, 'commits to secure document processing'],
    ]);
    return {
      title: cleanTitle || 'Data Privacy & Safeguards',
      plain_english: protections.length > 0
        ? `This privacy clause ${joinList(protections)}.`
        : 'User data is protected against unauthorized sale and non-consensual AI model training.',
      risk_level: 'green',
      risk_label: 'Privacy & AI Safeguard',
      what_to_do: 'Save a copy of this privacy commitment for your records.',
      quote: cleanQuote,
    };
  }

  // Fair Refund Guarantee
  if (
    /refund\s+within\s+\d+\s+days|full,\s*no-questions-asked\s+refund|within\s+the\s+first\s+\d+\s+days,\s*you\s+receive\s+a\s+full\s+refund/i.test(body) &&
    !/non-refundable/i.test(body)
  ) {
    const windowMatch = body.match(/(\d+\s+days)/i);
    const windowStr = windowMatch ? windowMatch[1] : 'the stated period';
    return {
      title: cleanTitle || 'Refund Policy',
      plain_english: `You may request a refund within ${windowStr} if you are dissatisfied with the service.`,
      risk_level: 'green',
      risk_label: 'Consumer Refund Right',
      what_to_do: `Note the ${windowStr} refund window after your initial subscription date.`,
      quote: cleanQuote,
    };
  }

  // Fair IP Ownership (Limited License Only)
  if (
    /(?:retain(?:s)?\s+full\s+ownership|own\s+100%\s+of\s+all\s+data)/i.test(body) &&
    /(?:limited,\s*non-exclusive\s+license|minimal\s+technical\s+permission)/i.test(body) &&
    !/perpetual|irrevocable|sublicensable|commercialize/i.test(body)
  ) {
    return {
      title: cleanTitle || 'Intellectual Property Ownership',
      plain_english: 'You retain full ownership of your uploaded content, and the company only receives a limited, non-exclusive license to provide and improve the requested services.',
      risk_level: 'green',
      risk_label: 'Limited Service License',
      what_to_do: 'No action needed; your ownership rights remain intact.',
      quote: cleanQuote,
    };
  }

  // Fair Subscription & Anytime Cancellation
  if (
    /cancel(?:led)?\s+(?:their\s+subscriptions?\s+)?at\s+any\s+time/i.test(body) &&
    !/non-refundable|at\s+least\s+\d+\s+(?:business\s+|calendar\s+)?days?\s+(?:before|prior)/i.test(body)
  ) {
    return {
      title: cleanTitle || 'Subscription & Cancellation',
      plain_english: 'Subscriptions renew automatically unless cancelled before the next billing date, and you can cancel at any time through account settings.',
      risk_level: 'green',
      risk_label: 'Flexible Cancellation',
      what_to_do: 'Cancel via account settings prior to your next billing date if you no longer need the service.',
      quote: cleanQuote,
    };
  }

  // Fair Advance Notice for Pricing / Terms Modifications
  if (
    /(?:at\s+least\s+\d+\s+days['’]?\s*(?:advance\s+)?(?:notice|before\s+implementation)|prior\s+written\s+notice)/i.test(body) &&
    !/without\s+prior\s+notice|effective\s+immediately\s+upon\s+publication|without\s+individual\s+notification/i.test(body) &&
    /(?:pric|terms|material\s+changes|modif)/i.test(combined)
  ) {
    const noticeMatch = body.match(/(\d+\s+days)/i);
    const noticeStr = noticeMatch ? noticeMatch[1] : 'advance notice';
    const canCancelBefore = /cancel\s+before/i.test(body);
    return {
      title: cleanTitle || 'Advance Notice for Changes',
      plain_english: `The company commits to providing at least ${noticeStr} advance notice before changes take effect${canCancelBefore ? ', allowing you to cancel beforehand' : ''}.`,
      risk_level: 'green',
      risk_label: 'Advance Notice Guarantee',
      what_to_do: 'Watch for change notices so you can review or cancel within the notice window.',
      quote: cleanQuote,
    };
  }

  // Fair Dispute Resolution (Consumer Protection Laws / Local Courts)
  if (
    /(?:applicable\s+consumer\s+protection\s+laws|retain\s+any\s+rights\s+available\s+under\s+(?:their|your)\s+local\s+jurisdiction|ordinary\s+civil\s+courts|preserve\s+their\s+full\s+rights\s+to\s+access\s+standard\s+courts)/i.test(body) &&
    !/binding\s+(?:individual\s+)?arbitration|waive.*class.?action/i.test(body)
  ) {
    return {
      title: cleanTitle || 'Dispute Resolution',
      plain_english: 'Disputes remain governed by applicable consumer protection laws and you retain your rights in your local jurisdiction.',
      risk_level: 'green',
      risk_label: 'Preserves Court Rights',
      what_to_do: 'No action needed; your statutory consumer and local court rights are preserved.',
      quote: cleanQuote,
    };
  }

  // Fair Account Termination (User-Initiated + Reasonable Notice & Cure Opportunity)
  if (
    /(?:users?\s+may\s+terminate\s+their\s+accounts?\s+at\s+any\s+time|after\s+providing\s+reasonable\s+notice\s+and\s+an\s+opportunity\s+to\s+resolve)/i.test(body) &&
    !/sole\s+discretion|without\s+(?:prior\s+)?notice|forfeited/i.test(body)
  ) {
    return {
      title: cleanTitle || 'Account Termination',
      plain_english: 'You may terminate your account at any time, and account suspension for violations requires reasonable notice and an opportunity to resolve the issue (outside urgent security or legal cases).',
      risk_level: 'green',
      risk_label: 'Fair Notice & Exit Rights',
      what_to_do: 'Keep backups of your account records when closing or modifying your account.',
      quote: cleanQuote,
    };
  }

  // Fair Statutory / Mutual 12-Month Liability
  if (
    /(?:liability\s+will\s+be\s+determined\s+in\s+accordance\s+with\s+applicable\s+laws|each\s+party['’]s\s+maximum\s+(?:aggregate\s+)?liability.*(?:12|twelve)\s+(?:\(12\)\s+)?months)/i.test(body) &&
    !/\$|30\s+days|one\s+\(1\)\s+month|shall\s+not\s+be\s+liable\s+for\s+data\s+loss/i.test(body)
  ) {
    return {
      title: cleanTitle || 'Limitation of Liability',
      plain_english: /12|twelve/i.test(body)
        ? 'Liability limits apply mutually to both parties based on fees paid during the preceding 12 months.'
        : 'The company commits to reasonable data protection and service measures, with liability governed by applicable laws.',
      risk_level: 'green',
      risk_label: 'Balanced Liability Standard',
      what_to_do: 'Standard balanced liability allocation; keep normal backups of critical files.',
      quote: cleanQuote,
    };
  }

  // 2. Critical Red Flags & High-Risk Clauses

  // Indemnification (Company Negligence, Platform Errors/Inaccuracies, or Broad Usage Indemnity)
  if (
    /(?:indemnif|hold\s+harmless)/i.test(combined) &&
    (/(?:own|contributory)\s+negligence|platform\s+errors|inaccuracies|ai-generated\s+outputs|arising\s+from\s+(?:platform\s+us(?:e|age)|your\s+use)|third-party\s+claims/i.test(body))
  ) {
    const mentionsNegligence = /(?:own|contributory)\s+negligence/i.test(body);
    const mentionsPlatformErrors = /platform\s+errors|inaccuracies/i.test(body);
    const mentionsAiOutputs = /ai-generated\s+outputs?/i.test(body);
    const mentionsIpInfringementOnly = /alleging\s+infringement\s+of\s+intellectual\s+property\s+in\s+the\s+deliverables/i.test(body);

    if (mentionsIpInfringementOnly && !mentionsNegligence && !mentionsPlatformErrors) {
      // Standard contractor IP deliverable indemnity + liability cap check (e.g. Freelance Agreement Section 6)
      const capMatch = body.match(/preceding\s+([^.]+)/i);
      const capText = capMatch ? capMatch[1].trim() : 'recent compensation';
      return {
        title: cleanTitle || 'Limitation of Liability and Indemnity',
        plain_english: `Contractor must indemnify Client for third-party IP infringement claims in deliverables, and cumulative liability is capped at compensation paid in the preceding ${capText}.`,
        risk_level: 'yellow',
        risk_label: 'Deliverable Indemnity & Cap',
        what_to_do: 'Ensure deliverables use properly licensed assets and negotiate mutual indemnification.',
        quote: cleanQuote,
      };
    }

    if (mentionsNegligence) {
      return {
        title: "Indemnification for Company's Own Negligence",
        plain_english: "You are required to defend, indemnify, and hold the company harmless even when claims arise from the company's own or contributory negligence.",
        risk_level: 'red',
        risk_label: "Indemnifies Company's Negligence",
        what_to_do: 'Refuse or challenge this clause; shifting liability for a provider’s own negligence onto users is unconscionable.',
        quote: cleanQuote,
      };
    }

    if (mentionsPlatformErrors) {
      return {
        title: 'One-Sided Indemnification (Including Platform Errors)',
        plain_english: `You must indemnify, defend, and pay legal expenses for the company and its related parties against claims arising from platform usage, uploaded content${mentionsAiOutputs ? ', or AI-generated outputs' : ''}, including claims caused by platform errors or inaccuracies.`,
        risk_level: 'red',
        risk_label: 'Indemnifies Platform Errors',
        what_to_do: 'Do not accept liability for the provider’s own platform errors or inaccuracies; request an exclusion for company fault.',
        quote: cleanQuote,
      };
    }

    return {
      title: 'Broad One-Sided Indemnification',
      plain_english: 'You are required to indemnify, defend, and hold harmless the company against all claims, damages, and legal expenses arising from your use of the platform.',
      risk_level: 'red',
      risk_label: 'One-Sided Indemnification',
      what_to_do: 'Limit indemnification strictly to third-party claims caused by your own unlawful conduct or breach.',
      quote: cleanQuote,
    };
  }

  // Perpetual IP License & AI Model Training
  if (
    /perpetual.*irrevocable.*(?:worldwide|royalty-free)|grant.*license.*perpetual.*irrevocable|license\s+to.*(?:reproduce|modify|distribute|commercialize|train)/i.test(body)
  ) {
    const rights = extractMatchedTerms(body, [
      [/perpetual/i, 'perpetual'],
      [/irrevocable/i, 'irrevocable'],
      [/worldwide/i, 'worldwide'],
      [/royalty-free/i, 'royalty-free'],
      [/transferable/i, 'transferable'],
      [/sublicensable/i, 'sublicensable'],
    ]);
    const uses = extractMatchedTerms(body, [
      [/reproduce/i, 'reproduce'],
      [/modify/i, 'modify'],
      [/distribute/i, 'distribute'],
      [/commercialize/i, 'commercialize'],
      [/derivative\s+works/i, 'create derivative works from'],
      [/(?:ai|machine learning|generative)\s+(?:model\s+)?train|train.*(?:ai|machine learning|models)/i, 'train AI models on'],
    ]);
    const rightsText = rights.length > 0 ? rights.join(', ') : 'broad, perpetual';
    const usesText = uses.length > 0 ? joinList(uses) : 'use and commercialize';
    return {
      title: 'Perpetual IP & Content License',
      plain_english: `You grant the company a ${rightsText} license to ${usesText} your uploaded content${/generated\s+outputs/i.test(body) ? ' and generated outputs' : ''}.`,
      risk_level: 'red',
      risk_label: 'Perpetual IP License',
      what_to_do: 'Avoid uploading proprietary, confidential, or copyrighted materials you do not want commercialized or used for AI training.',
      quote: cleanQuote,
    };
  }

  // Broad Data Collection & Third-Party Sharing (Strictly grounded in stated recipients)
  if (
    /(?:share|sell|disclose|transfer).*(?:affiliates|advertisers|data\s+brokers|commercial\s+partners|third.?part|retargeting|marketing)|legitimate.*interest.*(?:marketing|invest|pitch)|behavioral\s+(?:profile|retargeting|tracking)/i.test(body)
  ) {
    const recipients = extractMatchedTerms(body, [
      [/affiliates/i, 'affiliates'],
      [/advertisers/i, 'advertisers'],
      [/data\s+brokers/i, 'data brokers'],
      [/commercial\s+partners/i, 'commercial partners'],
      [/third.?part(?:y|ies)/i, 'third parties'],
      [/investors?|pitch/i, 'investors'],
      [/retargeting|ad\s+networks/i, 'advertising networks'],
    ]);
    const sharedItems = extractMatchedTerms(body, [
      [/uploaded\s+documents/i, 'uploaded documents'],
      [/prompts/i, 'prompts'],
      [/usage\s+history/i, 'usage history'],
      [/generated\s+outputs/i, 'generated outputs'],
      [/personal\s+data/i, 'personal data'],
    ]);
    const withoutConsent = /without\s+(?:additional\s+)?notification\s+or\s+consent/i.test(body);
    const itemsStr = sharedItems.length > 0 ? joinList(sharedItems) : 'user data';
    const recStr = recipients.length > 0 ? joinList(recipients) : 'third parties';
    return {
      title: 'Broad Third-Party Data Collection & Sharing',
      plain_english: `The company may collect, retain, and share ${itemsStr} with ${recStr}${withoutConsent ? ' without additional notification or consent where permitted by law' : ''}.`,
      risk_level: 'red',
      risk_label: 'Third-Party Data Sharing',
      what_to_do: 'Avoid entering sensitive personal or business data and check privacy settings to limit third-party sharing.',
      quote: cleanQuote,
    };
  }

  // Commercial Use of Confidential Content & Re-Identification Risk
  if (
    /(?:confidential(?:\s+business)?\s+documents?|all\s+submitted\s+content).*(?:research|marketing|analytics|ai\s+development|commercial\s+purposes)|no\s+guarantee\s+that\s+anonymized\s+information\s+cannot\s+be\s+re-identified/i.test(body)
  ) {
    const purposes = extractMatchedTerms(body, [
      [/research/i, 'research'],
      [/marketing/i, 'marketing'],
      [/analytics/i, 'analytics'],
      [/ai\s+development/i, 'AI development'],
      [/commercial\s+purposes/i, 'commercial purposes'],
    ]);
    const reIdRisk = /no\s+guarantee.*re-identified/i.test(body);
    return {
      title: 'Commercial Use of Confidential Content',
      plain_english: `Submitted content, including confidential business documents, may be used for ${purposes.length > 0 ? joinList(purposes) : 'commercial and AI purposes'}${reIdRisk ? ', and the company makes no guarantee that anonymized information cannot be re-identified' : ''}.`,
      risk_level: 'red',
      risk_label: 'Confidential Data Exposure',
      what_to_do: 'Do not upload confidential business documents, client records, or trade secrets to this platform.',
      quote: cleanQuote,
    };
  }

  // Auto-Renewal & Tight Cancellation Window / Non-Refundable Billing
  if (
    /(?:cancel(?:lation)?(?:\s+requests?)?.*(?:at\s+least\s+\d+|within\s+\d+|prior\s+to\s+(?:the\s+)?(?:renewal|expiration)|days?\s+before)|automatic(?:ally)?\s+renew.*(?:non-refundable|then-current\s+price)|(?:renewal\s+payments?|all\s+fees|subscription\s+charges?).*(?:strictly\s+)?non-refundable)/i.test(body)
  ) {
    const windowMatch = body.match(/at\s+least\s+([^,.]+?\s+(?:before|prior\s+to)\s+[^,.]+)/i) || body.match(/(\d+\s+(?:full\s+)?(?:business\s+|calendar\s+)?days?\s+(?:before|prior\s+to)\s+[^,.]+)/i);
    const nonRefundable = /non-refundable/i.test(body);
    const windowDesc = windowMatch ? `Cancellation requests must be submitted ${windowMatch[1].trim()}` : 'Subscriptions auto-renew automatically';
    return {
      title: 'Automatic Renewal & Cancellation Trap',
      plain_english: `${windowDesc}.${nonRefundable ? ' Payments and renewals are explicitly stated as non-refundable.' : ''}`,
      risk_level: 'red',
      risk_label: 'Auto-Renewal & No-Refund Trap',
      what_to_do: windowMatch
        ? `Set a calendar reminder well ahead of the required ${windowMatch[1].trim()} deadline.`
        : 'Set a calendar reminder before your renewal date and avoid storing non-essential cards.',
      quote: cleanQuote,
    };
  }

  // Unilateral Pricing / Policy / Terms Modifications Without Prior Notice
  if (
    /reserves?\s+the\s+right\s+to\s+(?:change|modify|update|revise)|modify\s+(?:these\s+terms|subscription\s+pricing|service\s+features|refund\s+policies).*(?:at\s+any\s+time|without\s+prior\s+notice)|effective\s+immediately\s+upon\s+publication|without\s+(?:prior\s+notice|individual\s+notification)/i.test(body)
  ) {
    const noNotice = /without\s+prior\s+notice|effective\s+immediately\s+upon\s+publication|even\s+if\s+users\s+have\s+not\s+received\s+individual\s+notification/i.test(body);
    const modifiedItems = extractMatchedTerms(body, [
      [/subscription\s+pricing|pricing/i, 'subscription pricing'],
      [/service\s+features|platform\s+features/i, 'service features'],
      [/refund\s+policies/i, 'refund policies'],
      [/contractual\s+provisions|these\s+terms|revised\s+terms/i, 'contractual terms'],
    ]);
    const itemsStr = modifiedItems.length > 0 ? joinList(modifiedItems) : 'terms and policies';
    return {
      title: noNotice ? 'Unilateral Changes Without Advance Notice' : 'Unilateral Terms & Fee Changes',
      plain_english: noNotice
        ? `The company can unilaterally modify ${itemsStr} without prior or individual notice, and continued platform usage is treated as binding acceptance.`
        : `The company reserves the right to modify ${itemsStr} at any time in its sole discretion, with continued use treated as acceptance.`,
      risk_level: noNotice ? 'red' : 'yellow',
      risk_label: noNotice ? 'No-Notice Unilateral Changes' : 'Unilateral Terms Changes',
      what_to_do: 'Monitor billing statements and policy pages regularly, and cancel before updates affect your account.',
      quote: cleanQuote,
    };
  }

  // Limitation of Liability (Strictly grounded in exact cap amount/timeframe & disclaimed damages)
  if (
    /(?:liability|damages?).*(?:cap(?:ped)?|exceed|maximum|greater\s+of|lesser\s+of|limited\s+to|\$)|shall\s+not\s+be\s+liable\s+for\s+(?:any\s+)?(?:indirect|consequential|incidental|punitive|special|data\s+loss|unauthorized\s+access|financial\s+losses|business\s+interruption)/i.test(body)
  ) {
    const dollarMatch = body.match(/\$\s?\d[\d,]*(?:\.\d{2})?/);
    const periodMatch = body.match(/(?:preceding|prior)\s+((?:\d+|one|two|three|six|twelve)\s*(?:\(\d+\)\s*)?(?:days?|months?|years?))/i);
    const disclaimers = extractMatchedTerms(body, [
      [/data\s+loss/i, 'data loss'],
      [/unauthorized\s+access/i, 'unauthorized access'],
      [/financial\s+losses/i, 'financial losses'],
      [/business\s+interruption/i, 'business interruption'],
      [/ai-generated\s+content/i, 'damages from AI-generated content'],
      [/indirect|consequential|incidental|punitive/i, 'indirect or consequential damages'],
    ]);

    let capLabel = 'Liability Cap & Disclaimers';
    let capPhrase = 'limits its aggregate liability';
    if (dollarMatch && periodMatch) {
      capLabel = `Liability Cap (${dollarMatch[0]} / ${periodMatch[1]})`;
      capPhrase = `caps its maximum aggregate liability at the lesser of ${dollarMatch[0]} or fees paid in the preceding ${periodMatch[1]}`;
    } else if (dollarMatch) {
      capLabel = `Liability Cap (${dollarMatch[0]} max)`;
      capPhrase = `caps its total aggregate liability at ${dollarMatch[0]}`;
    } else if (periodMatch) {
      capLabel = `Liability Cap (${periodMatch[1]} fees)`;
      capPhrase = `caps its maximum aggregate liability at the amount paid during the preceding ${periodMatch[1]}`;
    }

    const isSevere =
      Boolean(dollarMatch && Number(dollarMatch[0].replace(/[$,\s]/g, '')) <= 100) ||
      Boolean(periodMatch && /(?:30\s+days|one\s*\(?1\)?\s*month)/i.test(periodMatch[1])) ||
      disclaimers.includes('data loss') ||
      disclaimers.includes('unauthorized access');

    const disclaimText = disclaimers.length > 0 ? ` and disclaims liability for ${joinList(disclaimers)}` : '';
    return {
      title: 'Limitation of Company Liability',
      plain_english: `The company ${capPhrase}${disclaimText}.`,
      risk_level: isSevere ? 'red' : 'yellow',
      risk_label: capLabel,
      what_to_do: 'Do not rely on the platform as a sole backup for critical or high-value workflows given the strict liability cap.',
      quote: cleanQuote,
    };
  }

  // Discretionary Suspension & Termination (with or without prepaid forfeiture)
  if (
    /terminat.*(?:sole\s+discretion|without\s+(?:prior\s+)?notice|immediately)|suspend.*(?:without\s+(?:prior\s+)?notice|sole\s+discretion)/i.test(body)
  ) {
    const forfeitsPrepaid = /forfeit(?:ed)?|without.*refund|no\s+refund/i.test(body);
    const noExplanation = /without.*explanation/i.test(body);
    return {
      title: 'Discretionary Termination Without Notice',
      plain_english: `The company may suspend or terminate your account at its sole discretion without prior notice${noExplanation ? ' or explanation' : ''}${forfeitsPrepaid ? ', and all prepaid subscription amounts are forfeited without refund' : ''}.`,
      risk_level: forfeitsPrepaid || noExplanation ? 'red' : 'yellow',
      risk_label: forfeitsPrepaid ? 'Termination & Fee Forfeiture' : 'Discretionary Termination',
      what_to_do: 'Export backups of important files frequently and avoid large upfront prepaid commitments.',
      quote: cleanQuote,
    };
  }

  // Mandatory Arbitration, Class-Action Waiver & Remote Venue / Asymmetric Court Access
  if (/(?:binding\s+(?:individual\s+)?arbitration|class.?action\s+waiver|waive.*class.?action|jury\s+trial\s+waiver)/i.test(body)) {
    const asymmetricCourt = /(?:notwithstanding|reserves?\s+the\s+(?:sole\s+)?right).*(?:injunctive|equitable|monetary)\s+relief\s+in\s+(?:any\s+)?court/i.test(body);
    const waivesLocalCourts = /not\s+to\s+initiate\s+proceedings\s+in\s+(?:their|your)\s+local\s+courts/i.test(body);
    const waivesClass = /class.?action/i.test(body);
    const venueMatch = body.match(/in\s+([A-Z][a-zA-Z]+(?:,\s*[A-Z][a-zA-Z\s]+)?)(?:\.|,|\s+with|\s+under)/);
    const venueStr = venueMatch ? ` in ${venueMatch[1].trim()}` : '';

    const isHighRisk = asymmetricCourt || (waivesClass && (waivesLocalCourts || Boolean(venueMatch)));
    return {
      title: asymmetricCourt ? 'One-Sided Arbitration & Class Action Waiver' : 'Mandatory Arbitration & Class-Action Waiver',
      plain_english: `All disputes must be resolved through binding individual arbitration${venueStr}${waivesClass ? ', with a waiver of class-action rights' : ''}${waivesLocalCourts ? ' and local court proceedings' : ''}${asymmetricCourt ? ', while the company reserves the right to sue you in court' : ''}.`,
      risk_level: isHighRisk ? 'red' : 'yellow',
      risk_label: asymmetricCourt ? 'Asymmetric Arbitration' : 'Mandatory Arbitration & Waiver',
      what_to_do: 'Check if there is a 30-day written arbitration opt-out window upon signing up.',
      quote: cleanQuote,
    };
  }

  // Freelance / Service Agreement Rules (Yellow)
  if (/withhold.*(?:\d+%|payment)|(?:pay.*within\s+\d+\s+business\s+days|60\s+business\s+days|60\s+days)/i.test(body)) {
    return {
      title: 'Payment Delays & Withholding Rights',
      plain_english: 'Client has an extended payment window (up to 60 business days) and reserves the right to withhold a portion of fees.',
      risk_level: 'yellow',
      risk_label: 'Extended Payment Delay',
      what_to_do: 'Negotiate Net-15 or Net-30 payment terms and objective milestone acceptance criteria.',
      quote: cleanQuote,
    };
  }

  if (/incorporate\s+reasonable\s+revisions.*without.*(?:amendment|adjusting|fee)|revisions.*without.*(?:amendments?|adjustments?|fee)/i.test(body)) {
    return {
      title: 'Ambiguous Revisions & Scope Creep',
      plain_english: 'Client may request ongoing revisions without adjusting the fixed project fee, creating risk of unpaid scope creep.',
      risk_level: 'yellow',
      risk_label: 'Ambiguous Revisions',
      what_to_do: 'Define a strict cap on revision rounds in your Statement of Work.',
      quote: cleanQuote,
    };
  }

  if (/penalty.*(?:\d+%.*per\s+day|\d+%\s+of\s+the\s+project\s+fee)|late\s+delivery\s+penalty/i.test(body)) {
    return {
      title: 'Late Delivery Financial Penalties',
      plain_english: 'Daily percentage penalties are deducted from compensation for milestone delays.',
      risk_level: 'yellow',
      risk_label: 'Late Delivery Penalty',
      what_to_do: 'Add reasonable grace periods and specify that client delays pause all deadline clocks.',
      quote: cleanQuote,
    };
  }

  if (/terminate.*(?:with\s+or\s+without\s+cause.*(?:five|5)\s*.*days|notice.*contractor.*30\s+days)/i.test(body)) {
    return {
      title: 'Asymmetric Notice for Early Termination',
      plain_english: 'Client can cancel on shorter notice (5 days) than the Contractor (30 days).',
      risk_level: 'yellow',
      risk_label: 'Asymmetric Termination',
      what_to_do: 'Request mutual termination notice periods for both parties.',
      quote: cleanQuote,
    };
  }

  // Undefined Data Retention (Yellow)
  if (/retain.*(?:reasonable\s+period|as\s+long\s+as|archival)|retention.*(?:following\s+termination|reasonable\s+period)/i.test(body)) {
    return {
      title: 'Undefined Data Retention Post-Termination',
      plain_english: "The policy allows the company to retain personal data for an unspecified 'reasonable period' after account termination without a strict maximum timeline.",
      risk_level: 'yellow',
      risk_label: 'Undefined Data Retention',
      what_to_do: 'Submit a formal erasure request upon deleting your account.',
      quote: cleanQuote,
    };
  }

  // Telemetry, Cookies & Device Tracking (strictly cookies/telemetry/device tracking — NOT bare "analytics")
  if (/(?:cookie|telemetry|device\s+(?:id|identifier|fingerprint)|web\s+beacon|pixel|browser\s+tracking|cross-site\s+tracking)/i.test(body)) {
    return {
      title: 'Telemetry, Cookies & Device Tracking',
      plain_english: 'The platform collects telemetry, device identifiers, or browser cookies to monitor usage.',
      risk_level: 'yellow',
      risk_label: 'Tracking & Telemetry',
      what_to_do: 'Review cookie preferences or use privacy-focused browser controls.',
      quote: cleanQuote,
    };
  }

  // 3. Standard Green Clauses
  if (/(?:governed\s+by|construed\s+in\s+accordance\s+with|laws\s+of\s+(?:the\s+)?State)/i.test(body)) {
    return {
      title: cleanTitle || 'Governing Law & Jurisdiction',
      plain_english: 'Designates the governing laws that apply to the interpretation and enforcement of this agreement.',
      risk_level: 'green',
      risk_label: 'Governing Law',
      what_to_do: 'Note the designated jurisdiction for legal reference.',
      quote: cleanQuote,
    };
  }

  if (/user\s+accounts?|registration|confidentiality\s+of\s+your\s+(?:login|account)|accurate.*(?:current|complete)\s+information|password/i.test(body)) {
    return {
      title: cleanTitle || 'User Account & Security Obligations',
      plain_english: 'Requires accurate registration details and keeping your login credentials confidential.',
      risk_level: 'green',
      risk_label: 'Account Security',
      what_to_do: 'Use a unique password and enable two-factor authentication if available.',
      quote: cleanQuote,
    };
  }

  if (/acceptance\s+(?:and|of)|by\s+(?:accessing|registering|using)|agree\s+to\s+(?:comply|be\s+bound)|authority\s+to\s+bind/i.test(combined)) {
    return {
      title: cleanTitle || 'Acceptance of Terms & Authority',
      plain_english: 'States that accessing or using the service indicates agreement to be bound by these terms.',
      risk_level: 'green',
      risk_label: 'Acceptance of Terms',
      what_to_do: 'Ensure you have reviewed the agreement before accepting.',
      quote: cleanQuote,
    };
  }

  if (/contact\s+us|support@|questions.*contact|legal@|physical\s+address/i.test(body)) {
    return {
      title: cleanTitle || 'Customer Support & Legal Notices',
      plain_english: 'Specifies the contact channel for reaching customer support and submitting legal inquiries.',
      risk_level: 'green',
      risk_label: 'Customer Contact Channel',
      what_to_do: 'Save the listed contact email for future billing or privacy inquiries.',
      quote: cleanQuote,
    };
  }

  return {
    title: cleanTitle || `Contract Clause ${section.index}`,
    plain_english: 'Standard operational terms for the service with no high-risk or predatory triggers detected in this passage.',
    risk_level: 'green',
    risk_label: 'Standard Contract Terms',
    what_to_do: 'Review this clause to confirm it aligns with your expectations.',
    quote: cleanQuote,
  };
}

// Comprehensive Semantic Legal Clause Parser & Analyzer (Client & Server Heuristic Engine)
export function makeFallbackClauses(text: string): Clause[] {
  const sections = splitContractSections(text);
  const extractedClauses = sections
    .filter((s) => s.body.length >= 20)
    .slice(0, 50)
    .map((section) => analyzeSection(section));

  if (extractedClauses.length === 0) {
    extractedClauses.push({
      title: 'Contract Agreement',
      plain_english: 'General contract terms reviewed. No immediate predatory violations found.',
      risk_level: 'green',
      risk_label: 'General Agreement',
      what_to_do: 'Review the full contract before accepting.',
      quote: text.slice(0, 200).trim(),
    });
  }

  return extractedClauses;
}

export function runClientSideAnalysis(text: string): Analysis {
  const clauses = makeFallbackClauses(text);
  const counts = clauses.reduce(
    (total, clause) => {
      total[clause.risk_level] = (total[clause.risk_level] || 0) + 1;
      return total;
    },
    { red: 0, yellow: 0, green: 0 }
  );

  return {
    id: Date.now(),
    title: getDocumentTitle(text),
    source_text: text,
    clauses,
    red_count: counts.red,
    yellow_count: counts.yellow,
    green_count: counts.green,
    created_at: new Date().toISOString(),
  };
}

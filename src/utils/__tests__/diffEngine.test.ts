import { describe, it, expect } from 'vitest';
import { runClientSideAnalysis } from '../fallbackAnalyzer';
import { compareContractAnalyses } from '../diffEngine';
import { computeFairnessScore } from '../scoring';
import { DIFF_PRESET } from '../../constants/contracts';

const CLOUDNOTE_V1 = `# CloudNote AI – Terms of Service (Version 1)

**1. Subscription and Renewal**

Users may subscribe monthly or annually. Subscriptions renew automatically unless cancelled before the next billing date. Users can cancel their subscriptions at any time through their account settings.

**2. Intellectual Property**

Users retain full ownership of all content, documents, prompts, and files uploaded to the platform. The company receives a limited, non-exclusive license to process uploaded content solely for providing and improving the requested services.

**3. Data Privacy**

User data will not be sold to third-party advertisers. Uploaded documents are processed securely and are not used to train public AI models without explicit user consent.

**4. Pricing Changes**

The company will provide at least 30 days' advance notice before implementing subscription price increases. Users may cancel before the new pricing takes effect.

**5. Limitation of Liability**

The company will take reasonable measures to protect user data and maintain service availability. Liability will be determined in accordance with applicable laws.

**6. Account Termination**

Users may terminate their accounts at any time. The company may suspend accounts for violations of these terms after providing reasonable notice and an opportunity to resolve the issue, except where immediate action is necessary for security or legal reasons.

**7. Refund Policy**

Users may request a refund within 14 days of their initial subscription if they are dissatisfied with the service.

**8. Dispute Resolution**

Disputes will be handled under applicable consumer protection laws. Users retain any rights available under their local jurisdiction.

**9. Terms Modification**

Material changes to these terms will be communicated to users at least 30 days before implementation. Continued use after the effective date constitutes acceptance, subject to applicable law.`;

const CLOUDNOTE_V2 = `# CloudNote AI – Terms of Service (Version 2 – Updated Renewal Agreement)

**1. Subscription and Automatic Renewal**

All subscriptions will automatically renew for the same billing period at the then-current price. Cancellation requests must be submitted at least 45 days before the renewal date. Failure to cancel within this period constitutes acceptance of the next billing cycle. All renewal payments are strictly non-refundable.

**2. Intellectual Property and Content Licensing**

Users retain nominal ownership of uploaded content. However, users grant CloudNote AI a perpetual, irrevocable, worldwide, royalty-free, transferable, sublicensable license to reproduce, modify, distribute, commercialize, and create derivative works from all uploaded content, prompts, documents, and generated outputs for any business purpose, including AI model training.

**3. Data Collection and Sharing**

CloudNote AI may collect, analyze, retain, and share uploaded documents, prompts, usage history, and generated outputs with affiliates, advertisers, data brokers, and commercial partners. Such sharing may occur without additional notification or consent where permitted by law.

**4. Unilateral Pricing and Policy Changes**

The company reserves the right to modify subscription pricing, service features, refund policies, and contractual provisions at any time without prior notice. Continued platform usage constitutes unconditional acceptance of all modifications.

**5. Limitation of Liability**

The company's maximum aggregate liability for any claim shall not exceed the total amount paid by the user during the preceding 30 days. The company shall not be liable for data loss, unauthorized access, financial losses, business interruption, or damages arising from AI-generated content.

**6. Indemnification**

Users agree to indemnify, defend, and hold harmless CloudNote AI, its affiliates, directors, employees, and partners against all claims, damages, losses, and legal expenses arising from platform usage, uploaded content, or AI-generated outputs, including claims caused by platform errors or inaccuracies.

**7. Account Suspension and Termination**

The company may suspend or permanently terminate any account at its sole discretion, without prior notice, explanation, refund, or compensation. All prepaid subscription amounts will be forfeited upon termination.

**8. Dispute Resolution**

All disputes must be resolved through binding arbitration in Delaware, United States. Users waive their rights to participate in class-action lawsuits and agree not to initiate proceedings in their local courts, to the extent permitted by applicable law.

**9. Confidentiality and Data Usage**

The company may use all submitted content, including confidential business documents, for research, marketing, analytics, AI development, and commercial purposes. The company makes no guarantee that anonymized information cannot be re-identified.

**10. Updated Acceptance**

These revised terms become effective immediately upon publication. Continued use of the platform constitutes acceptance, even if users have not received individual notification of the changes.`;

describe('diffEngine - Semantic Contract Version Comparison', () => {
  it('accurately analyzes and diffs CloudNote AI Version 1 vs Version 2 without hallucinations', () => {
    const analysisV1 = runClientSideAnalysis(CLOUDNOTE_V1);
    const analysisV2 = runClientSideAnalysis(CLOUDNOTE_V2);

    // 1. Exact section counts (headings merged with bodies, Section 10 not truncated)
    expect(analysisV1.clauses).toHaveLength(9);
    expect(analysisV2.clauses).toHaveLength(10);

    // V1 should score 100/100 (all 9 consumer-friendly sections are green)
    const v1Score = computeFairnessScore(analysisV1);
    const v2Score = computeFairnessScore(analysisV2);
    expect(v1Score.score).toBe(100);
    expect(v2Score.score).toBeLessThan(30);

    const diff = compareContractAnalyses(analysisV1, analysisV2);
    expect(diff.originalSectionCount).toBe(9);
    expect(diff.updatedSectionCount).toBe(10);

    // No unchanged clauses in CloudNote diff
    expect(diff.unchangedItems).toHaveLength(0);

    // Semantic alignment across renumbered sections:
    // V1 Section 6 (Account Termination) must align with V2 Section 7 (Account Suspension and Termination)
    const termination = diff.changedItems.find((it) => it.topic === 'account_termination');
    expect(termination).toBeDefined();
    expect(termination!.changeType).toBe('MODIFIED');
    expect(termination!.originalSectionLabel).toBe('Original Section 6');
    expect(termination!.updatedSectionLabel).toBe('Updated Section 7');
    expect(termination!.consumerImpact).toBe('disadvantages');

    // V1 Section 9 (Terms Modification) must align with V2 Section 10 (Updated Acceptance)
    const termsMod = diff.changedItems.find((it) => it.topic === 'terms_modification');
    expect(termsMod).toBeDefined();
    expect(termsMod!.changeType).toBe('MODIFIED');
    expect(termsMod!.originalSectionLabel).toBe('Original Section 9');
    expect(termsMod!.updatedSectionLabel).toBe('Updated Section 10');

    // V1 Section 7 (14-day Refund Policy) must be detected as REMOVED consumer protection
    const refundRemoved = diff.changedItems.find((it) => it.topic === 'refund_policy');
    expect(refundRemoved).toBeDefined();
    expect(refundRemoved!.changeType).toBe('REMOVED');
    expect(refundRemoved!.severity).toBe('high');
    expect(refundRemoved!.consumerImpact).toBe('disadvantages');
    expect(refundRemoved!.originalQuote).toContain('14 days');
    expect(refundRemoved!.updatedQuote).toBeNull();

    // V2 Section 6 (Indemnification for platform errors) must be flagged as High Risk
    const indemnity = diff.changedItems.find((it) => it.topic === 'indemnification');
    expect(indemnity).toBeDefined();
    expect(indemnity!.changeType).toBe('NEW');
    expect(indemnity!.severity).toBe('high');
    expect(indemnity!.consumerImpact).toBe('disadvantages');
    expect(indemnity!.explanation.toLowerCase()).toContain('platform errors');

    // V2 Section 5 (Liability Cap) must NEVER hallucinate "$100"
    const liability = diff.changedItems.find((it) => it.topic === 'limitation_of_liability');
    expect(liability).toBeDefined();
    expect(liability!.changeType).toBe('MODIFIED');
    expect(liability!.explanation).toContain('30 days');
    expect(liability!.explanation).not.toContain('$100');

    // V2 Section 3 (Data Sharing) must NEVER hallucinate "investor evaluations" or "targeted profiling"
    const dataSharing = diff.changedItems.find((it) => it.topic === 'data_privacy_sharing');
    expect(dataSharing).toBeDefined();
    expect(dataSharing!.changeType).toBe('MODIFIED');
    expect(dataSharing!.severity).toBe('critical');
    expect(dataSharing!.explanation).not.toMatch(/investor evaluations|targeted profiling/i);
    expect(dataSharing!.explanation).toContain('data brokers');

    // V2 Section 9 (Confidentiality & Data Usage) must NEVER hallucinate cookies/telemetry
    const confidentiality = diff.changedItems.find((it) => it.topic === 'confidentiality_data_usage');
    expect(confidentiality).toBeDefined();
    expect(confidentiality!.severity).toBe('critical');
    expect(confidentiality!.explanation).not.toMatch(/cookie|device identifier|telemetry/i);
    expect(confidentiality!.explanation).toContain('confidential business documents');

    // V2 Section 4 (Unilateral Pricing and Policy Changes) must NOT be misclassified as Acceptance of Terms
    const pricing = diff.changedItems.find((it) => it.topic === 'pricing_changes');
    expect(pricing).toBeDefined();
    expect(pricing!.changeType).toBe('MODIFIED');
    expect(pricing!.consumerImpact).toBe('disadvantages');
    expect(pricing!.explanation).toContain('without prior notice');

    // Explainable score categories must exist
    expect(diff.scoreCategories.length).toBeGreaterThanOrEqual(3);
  });

  it('hides unchanged standard clauses by default even when section numbers shift', () => {
    const v1 = `1. GOVERNING LAW
This Agreement shall be governed by the laws of the State of New York.

2. USER ACCOUNTS
You are responsible for maintaining the confidentiality of your login credentials and password.

3. REFUND POLICY
Users may request a refund within 14 days of initial purchase.`;

    const v2 = `1. NEW ARBITRATION CLAUSE
All disputes must be resolved through binding individual arbitration in Delaware with a class-action waiver.

2. GOVERNING LAW
This Agreement shall be governed by the laws of the State of New York.

3. USER ACCOUNTS
You are responsible for maintaining the confidentiality of your login credentials and password.`;

    const diff = compareContractAnalyses(runClientSideAnalysis(v1), runClientSideAnalysis(v2));

    expect(diff.counts.unchanged).toBe(2);
    expect(diff.unchangedItems.map((i) => i.topic)).toEqual(
      expect.arrayContaining(['governing_law', 'user_accounts'])
    );
    expect(diff.changedItems.map((i) => i.changeType)).toEqual(
      expect.arrayContaining(['NEW', 'REMOVED'])
    );
    expect(diff.changedItems.every((i) => i.changeType !== 'UNCHANGED')).toBe(true);
  });

  it('aligns an existing indemnification clause that becomes more aggressive as MODIFIED rather than NEW', () => {
    const v1 = `1. INDEMNIFICATION
Each party shall indemnify the other solely for third-party IP infringement claims directly caused by that party's deliverables.`;

    const v2 = `1. SUBSCRIPTION
Monthly billing applies.

2. INDEMNIFICATION
Users agree to indemnify, defend, and hold harmless Company against all claims arising from platform usage, including claims caused by platform errors or inaccuracies.`;

    const diff = compareContractAnalyses(runClientSideAnalysis(v1), runClientSideAnalysis(v2));
    const indemnity = diff.changedItems.find((i) => i.topic === 'indemnification');
    expect(indemnity).toBeDefined();
    expect(indemnity!.changeType).toBe('MODIFIED');
    expect(indemnity!.originalSectionLabel).toBe('Original Section 1');
    expect(indemnity!.updatedSectionLabel).toBe('Updated Section 2');
    expect(indemnity!.consumerImpact).toBe('disadvantages');
  });

  it('handles DIFF_PRESET cleanly and grounds the $25.00 liability cap without inventing $100', () => {
    const a1 = runClientSideAnalysis(DIFF_PRESET.originalText);
    const a2 = runClientSideAnalysis(DIFF_PRESET.updatedText);
    const diff = compareContractAnalyses(a1, a2);

    expect(diff.changedItems).toHaveLength(4);
    expect(diff.changedItems.every((i) => i.changeType === 'MODIFIED')).toBe(true);
    const liab = diff.changedItems.find((i) => i.topic === 'limitation_of_liability');
    expect(liab).toBeDefined();
    expect(liab!.explanation).toContain('$25.00');
    expect(liab!.explanation).not.toContain('$100');
  });

  it('recognizes consumer-friendly improvements as benefiting the consumer', () => {
    const v1 = `1. DISPUTE RESOLUTION
All disputes must be resolved through binding individual arbitration in Delaware with a class-action waiver.`;

    const v2 = `1. DISPUTE RESOLUTION
Disputes will be handled under applicable consumer protection laws. Users retain any rights available under their local jurisdiction.`;

    const diff = compareContractAnalyses(runClientSideAnalysis(v1), runClientSideAnalysis(v2));
    expect(diff.changedItems).toHaveLength(1);
    expect(diff.changedItems[0].changeType).toBe('MODIFIED');
    expect(diff.changedItems[0].consumerImpact).toBe('benefits');
    expect(diff.counts.benefitsConsumer).toBe(1);
  });
});

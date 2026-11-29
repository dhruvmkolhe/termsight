export type RiskLevel = 'red' | 'yellow' | 'green';

export type Clause = {
  title: string;
  plain_english: string;
  risk_level: RiskLevel;
  risk_label: string;
  what_to_do: string;
  quote: string;
};

export type Analysis = {
  id: number | string;
  title: string;
  source_text: string;
  clauses: Clause[];
  red_count: number;
  yellow_count: number;
  green_count: number;
  created_at: string;
};

export type SampleContract = {
  id: string;
  name: string;
  badgeText: string;
  risk: RiskLevel;
  riskClass: string;
  description: string;
  text: string;
};

export type DiffSample = {
  id: string;
  name: string;
  originalText: string;
  updatedText: string;
};

export type DeadlineItem = {
  id: string;
  title: string;
  category: 'cancellation' | 'payment' | 'dispute' | 'privacy' | 'general';
  timeframe: string;
  daysOffset: number;
  description: string;
  quote: string;
  urgency: 'high' | 'medium' | 'low';
};

export type QuestionResult = {
  answer: string;
  clauses: Clause[];
  verdict: 'safe' | 'caution' | 'danger';
};

export type NoticeType = 'arbitration' | 'datapurge' | 'cancellation';

export type ContractSection = {
  index: number;
  heading: string;
  body: string;
  raw: string;
};

export type DiffChangeType = 'NEW' | 'MODIFIED' | 'REMOVED' | 'UNCHANGED';

export type DiffSeverity = 'critical' | 'high' | 'medium' | 'low';

export type DiffConsumerImpact = 'disadvantages' | 'benefits' | 'neutral';

export type ClauseTopic =
  | 'subscription_renewal'
  | 'refund_policy'
  | 'intellectual_property'
  | 'data_privacy_sharing'
  | 'confidentiality_data_usage'
  | 'pricing_changes'
  | 'terms_modification'
  | 'limitation_of_liability'
  | 'indemnification'
  | 'account_termination'
  | 'dispute_resolution'
  | 'governing_law'
  | 'tracking_analytics'
  | 'user_accounts'
  | 'payment_terms'
  | 'revisions_scope'
  | 'late_penalties'
  | 'general';

export type DiffClauseItem = {
  id: string;
  topic: ClauseTopic;
  clauseName: string;
  changeType: DiffChangeType;
  severity: DiffSeverity;
  consumerImpact: DiffConsumerImpact;
  originalSectionLabel: string | null;
  updatedSectionLabel: string | null;
  originalQuote: string | null;
  updatedQuote: string | null;
  explanation: string;
  riskShiftSummary: string;
  originalRiskLevel: RiskLevel | null;
  updatedRiskLevel: RiskLevel | null;
  deltaPoints: number;
};

export type DiffScoreCategory = {
  key: 'new_risks' | 'escalated_risks' | 'removed_protections' | 'liability_dispute' | 'transparency_privacy' | 'consumer_improvements';
  label: string;
  pointsDelta: number;
  count: number;
  description: string;
};

export type ContractDiffResult = {
  items: DiffClauseItem[];
  changedItems: DiffClauseItem[];
  unchangedItems: DiffClauseItem[];
  counts: {
    new: number;
    modified: number;
    removed: number;
    unchanged: number;
    disadvantagesConsumer: number;
    benefitsConsumer: number;
    removedProtections: number;
  };
  originalSectionCount: number;
  updatedSectionCount: number;
  scoreCategories: DiffScoreCategory[];
  methodologySummary: string;
};

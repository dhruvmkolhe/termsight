import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  CheckCircle2,
  Eye,
  EyeOff,
  GitCompare,
  Info,
  MinusCircle,
  PlusCircle,
  RefreshCw,
  ShieldAlert,
} from 'lucide-react';
import { computeFairnessScore } from '../utils/scoring';
import { compareContractAnalyses } from '../utils/diffEngine';
import type { Analysis, DiffChangeType, DiffClauseItem, DiffConsumerImpact, DiffSeverity } from '../types/contract';

const SEVERITY_BADGE: Record<DiffSeverity, { label: string; classes: string; border: string }> = {
  critical: {
    label: 'Critical Risk',
    classes: 'bg-[#FF3B3B] text-white',
    border: 'border-l-[#FF3B3B]',
  },
  high: {
    label: 'High Risk',
    classes: 'bg-[#FB923C] text-black',
    border: 'border-l-[#FB923C]',
  },
  medium: {
    label: 'Medium Risk',
    classes: 'bg-[#FFB800] text-black',
    border: 'border-l-[#FFB800]',
  },
  low: {
    label: 'Low Risk',
    classes: 'bg-[#00C853] text-black',
    border: 'border-l-[#00C853]',
  },
};

const CHANGE_BADGE: Record<DiffChangeType, { label: string; classes: string }> = {
  NEW: {
    label: 'NEW',
    classes: 'border-[#38BDF8]/50 bg-[#38BDF8]/15 text-[#38BDF8]',
  },
  MODIFIED: {
    label: 'MODIFIED',
    classes: 'border-[#FFB800]/50 bg-[#FFB800]/15 text-[#FFB800]',
  },
  REMOVED: {
    label: 'REMOVED',
    classes: 'border-[#FF3B3B]/50 bg-[#FF3B3B]/15 text-[#FF3B3B]',
  },
  UNCHANGED: {
    label: 'UNCHANGED',
    classes: 'border-white/20 bg-white/5 text-zinc-400',
  },
};

const IMPACT_META: Record<DiffConsumerImpact, { label: string; classes: string }> = {
  disadvantages: {
    label: 'Disadvantages Consumer',
    classes: 'text-[#FF3B3B]',
  },
  benefits: {
    label: 'Benefits Consumer',
    classes: 'text-[#00C853]',
  },
  neutral: {
    label: 'Neutral Change',
    classes: 'text-zinc-400',
  },
};

function ChangeIcon({ type }: { type: DiffChangeType }) {
  if (type === 'NEW') return <PlusCircle size={12} />;
  if (type === 'REMOVED') return <MinusCircle size={12} />;
  if (type === 'MODIFIED') return <RefreshCw size={12} />;
  return <CheckCircle2 size={12} />;
}

function DiffClauseCard({ item }: { item: DiffClauseItem }) {
  const sev = SEVERITY_BADGE[item.severity];
  const chg = CHANGE_BADGE[item.changeType];
  const imp = IMPACT_META[item.consumerImpact];

  const sectionTrace = [item.originalSectionLabel, item.updatedSectionLabel].filter(Boolean).join(' → ');

  return (
    <article className={`border border-white/10 border-l-[5px] ${sev.border} bg-[#141414] p-4 text-white sm:p-5`}>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className={`inline-flex items-center gap-1 border px-2 py-0.5 font-mono text-[10px] font-black uppercase tracking-wider ${chg.classes}`}>
            <ChangeIcon type={item.changeType} />
            {chg.label}
          </span>
          {item.changeType !== 'UNCHANGED' && (
            <span className={`${sev.classes} px-2 py-0.5 font-mono text-[10px] font-black uppercase tracking-wider`}>
              {sev.label}
            </span>
          )}
          <span className={`inline-flex items-center gap-1 font-mono text-[11px] font-bold ${imp.classes}`}>
            {item.consumerImpact === 'disadvantages' && <ArrowDownRight size={13} />}
            {item.consumerImpact === 'benefits' && <ArrowUpRight size={13} />}
            {imp.label}
          </span>
        </div>

        <span className="font-mono text-xs text-zinc-400">
          {sectionTrace || 'Aligned Section'}
        </span>
      </div>

      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h5 className="font-display text-lg font-bold">{item.clauseName}</h5>
        <span className="font-mono text-[11px] text-zinc-400">{item.riskShiftSummary}</span>
      </div>

      <p className="mt-2 break-words text-sm leading-relaxed text-zinc-200">{item.explanation}</p>

      {/* Side-by-side / Stacked Original vs Updated Quotations */}
      {item.changeType !== 'UNCHANGED' ? (
        <div className="mt-4 grid grid-cols-1 gap-3 lg:grid-cols-2">
          <div className="min-w-0 border border-white/10 bg-black/50 p-3.5">
            <div className="mb-1.5 flex flex-wrap items-center justify-between gap-1 font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-400">
              <span>Original Clause (Version 1)</span>
              {item.originalSectionLabel && <span>{item.originalSectionLabel}</span>}
            </div>
            {item.originalQuote ? (
              <blockquote className="break-words font-mono text-xs leading-relaxed italic text-zinc-300">
                “{item.originalQuote}”
              </blockquote>
            ) : (
              <p className="font-mono text-xs italic text-zinc-500">
                Not present in Version 1 (newly introduced in Version 2).
              </p>
            )}
          </div>

          <div className="min-w-0 border border-white/10 bg-black/50 p-3.5">
            <div className="mb-1.5 flex flex-wrap items-center justify-between gap-1 font-mono text-[10px] font-bold uppercase tracking-wider text-[#38BDF8]">
              <span>Updated Clause (Version 2)</span>
              {item.updatedSectionLabel && <span>{item.updatedSectionLabel}</span>}
            </div>
            {item.updatedQuote ? (
              <blockquote className="break-words font-mono text-xs leading-relaxed italic text-zinc-200">
                “{item.updatedQuote}”
              </blockquote>
            ) : (
              <p className="font-mono text-xs italic text-[#FF3B3B]">
                Removed in Version 2 (no equivalent protection found in updated agreement).
              </p>
            )}
          </div>
        </div>
      ) : (
        item.updatedQuote && (
          <blockquote className="mt-3 break-words border-l border-white/20 pl-3 font-mono text-xs italic text-zinc-400">
            “{item.updatedQuote}”
          </blockquote>
        )
      )}
    </article>
  );
}

export function ContractDiffView({
  originalAnalysis,
  updatedAnalysis,
}: {
  originalAnalysis: Analysis;
  updatedAnalysis: Analysis;
}) {
  const [filterType, setFilterType] = useState<'ALL' | 'NEW' | 'MODIFIED' | 'REMOVED'>('ALL');
  const [showUnchanged, setShowUnchanged] = useState(false);

  const origScore = computeFairnessScore(originalAnalysis);
  const updatedScore = computeFairnessScore(updatedAnalysis);
  const scoreDiff = updatedScore.score - origScore.score;

  const diff = useMemo(
    () => compareContractAnalyses(originalAnalysis, updatedAnalysis),
    [originalAnalysis, updatedAnalysis]
  );

  const displayedItems = useMemo(() => {
    const base = filterType === 'ALL'
      ? diff.changedItems
      : diff.changedItems.filter((item) => item.changeType === filterType);
    return showUnchanged ? [...base, ...diff.unchangedItems] : base;
  }, [diff, filterType, showUnchanged]);

  return (
    <section className="mt-10 border border-white/20 bg-white/[0.02] p-4 sm:p-8">
      <div className="mb-6 flex items-center gap-2 text-xs font-black uppercase tracking-[0.18em] text-[#38BDF8]">
        <GitCompare size={16} className="shrink-0" /> Contract Version Comparison (Diff)
      </div>

      {/* Score Shift Header */}
      <div className="grid grid-cols-1 gap-4 border-b border-white/15 pb-6 sm:gap-6 sm:pb-8 md:grid-cols-3">
        <div className="border border-white/15 bg-black/40 p-4 sm:p-5">
          <span className="font-mono text-xs text-zinc-400 uppercase">Version 1 (Original)</span>
          <div className="mt-2 flex items-baseline gap-2">
            <span className={`font-display text-3xl font-black ${origScore.color}`}>{origScore.score}</span>
            <span className="text-sm font-bold text-zinc-400">/ 100 ({origScore.grade})</span>
          </div>
          <p className="mt-1 text-xs text-zinc-400">
            {diff.originalSectionCount} clauses · {originalAnalysis.red_count} Red Flags
          </p>
        </div>

        <div className="border border-white/15 bg-black/40 p-4 sm:p-5">
          <span className="font-mono text-xs text-zinc-400 uppercase">Version 2 (Renewal / Updated)</span>
          <div className="mt-2 flex items-baseline gap-2">
            <span className={`font-display text-3xl font-black ${updatedScore.color}`}>{updatedScore.score}</span>
            <span className="text-sm font-bold text-zinc-400">/ 100 ({updatedScore.grade})</span>
          </div>
          <p className="mt-1 text-xs text-zinc-400">
            {diff.updatedSectionCount} clauses · {updatedAnalysis.red_count} Red Flags
          </p>
        </div>

        <div className="flex flex-col justify-center border border-white/15 bg-black/60 p-4 sm:p-5">
          <span className="font-mono text-xs text-zinc-400 uppercase">Fairness Shift</span>
          <div className="mt-2 flex items-baseline gap-2">
            <span className={`font-display text-3xl font-black ${scoreDiff < 0 ? 'text-[#FF3B3B]' : scoreDiff > 0 ? 'text-[#00C853]' : 'text-zinc-300'}`}>
              {scoreDiff > 0 ? `+${scoreDiff}` : scoreDiff}%
            </span>
            <span className="text-xs font-bold text-zinc-300">
              {scoreDiff < 0 ? 'Worse for Consumer' : scoreDiff === 0 ? 'Unchanged' : 'Improved Fairness'}
            </span>
          </div>
          <div className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1 text-xs text-zinc-400">
            {diff.counts.disadvantagesConsumer > 0 ? (
              <span className="inline-flex items-center gap-1 font-medium text-[#FF3B3B]">
                <AlertTriangle size={12} className="shrink-0" />
                {diff.counts.modified} modified · {diff.counts.new} new · {diff.counts.removed} removed
              </span>
            ) : (
              <span>No unfavorable risk changes detected</span>
            )}
          </div>
        </div>
      </div>

      {/* Explainable Health Score Methodology & Risk Shift Breakdown */}
      <div className="mt-6 border border-white/15 bg-black/40 p-5">
        <div className="mb-2 flex items-center gap-2 font-mono text-xs font-bold uppercase tracking-wider text-zinc-300">
          <Info size={14} className="text-[#38BDF8]" />
          Explainable Risk Shift & Scoring Methodology
        </div>
        <p className="text-xs leading-relaxed text-zinc-400">{diff.methodologySummary}</p>

        {diff.scoreCategories.length > 0 && (
          <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {diff.scoreCategories.map((cat) => (
              <div key={cat.key} className="border border-white/10 bg-[#111111] p-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-white">{cat.label}</span>
                  <span
                    className={`font-mono text-xs font-black ${
                      cat.pointsDelta < 0 ? 'text-[#FF3B3B]' : cat.pointsDelta > 0 ? 'text-[#00C853]' : 'text-zinc-400'
                    }`}
                  >
                    {cat.pointsDelta > 0 ? `+${cat.pointsDelta}` : cat.pointsDelta} risk pts ({cat.count})
                  </span>
                </div>
                <p className="mt-1 text-[11px] leading-snug text-zinc-400">{cat.description}</p>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Removed Consumer Protection Callout */}
      {diff.counts.removedProtections > 0 && (
        <div className="mt-5 flex items-start gap-3 border border-[#FF3B3B]/40 bg-[#FF3B3B]/10 p-4 text-xs text-zinc-200">
          <ShieldAlert size={16} className="mt-0.5 shrink-0 text-[#FF3B3B]" />
          <div>
            <span className="font-bold text-[#FF3B3B]">
              {diff.counts.removedProtections} Consumer Protection{diff.counts.removedProtections > 1 ? 's' : ''} Removed:
            </span>{' '}
            Protective clause{diff.counts.removedProtections > 1 ? 's' : ''} present in Version 1{' '}
            {diff.counts.removedProtections > 1 ? 'were' : 'was'} omitted in Version 2 (highlighted under{' '}
            <span className="font-mono font-bold">REMOVED</span> below).
          </div>
        </div>
      )}

      {/* Clause Diff Controls & Breakdown */}
      <div className="mt-8">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <h4 className="font-display text-lg font-black uppercase tracking-wider">
            New & Modified Risk Clauses in Updated Terms:
          </h4>

          <div className="flex flex-wrap items-center gap-2">
            {(['ALL', 'MODIFIED', 'NEW', 'REMOVED'] as const).map((type) => {
              const count =
                type === 'ALL'
                  ? diff.changedItems.length
                  : type === 'MODIFIED'
                    ? diff.counts.modified
                    : type === 'NEW'
                      ? diff.counts.new
                      : diff.counts.removed;
              const active = filterType === type;
              return (
                <button
                  key={type}
                  type="button"
                  onClick={() => setFilterType(type)}
                  className={`border px-2.5 py-1 font-mono text-[11px] font-bold uppercase transition ${
                    active
                      ? 'border-[#38BDF8] bg-[#38BDF8]/15 text-[#38BDF8]'
                      : 'border-white/15 bg-black/40 text-zinc-400 hover:border-white/30 hover:text-white'
                  }`}
                >
                  {type === 'ALL' ? `All Changes (${count})` : `${type} (${count})`}
                </button>
              );
            })}

            {diff.counts.unchanged > 0 && (
              <button
                type="button"
                onClick={() => setShowUnchanged((v) => !v)}
                className="inline-flex items-center gap-1.5 border border-white/15 bg-black/40 px-2.5 py-1 font-mono text-[11px] text-zinc-400 hover:border-white/30 hover:text-white"
              >
                {showUnchanged ? <EyeOff size={12} /> : <Eye size={12} />}
                {showUnchanged ? 'Hide' : 'Show'} {diff.counts.unchanged} unchanged
              </button>
            )}
          </div>
        </div>

        {displayedItems.length === 0 ? (
          <div className="border border-white/15 bg-black/40 p-6 text-center text-sm text-zinc-400">
            No {filterType === 'ALL' ? 'substantive changes' : `${filterType.toLowerCase()} clauses`} detected between Version 1 and Version 2.
            {diff.counts.unchanged > 0 && ` (${diff.counts.unchanged} unchanged clauses hidden.)`}
          </div>
        ) : (
          <div className="space-y-4">
            {displayedItems.map((item) => (
              <DiffClauseCard key={item.id} item={item} />
            ))}
          </div>
        )}
      </div>
    </section>
  );
}

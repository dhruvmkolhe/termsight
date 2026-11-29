import { Mail } from 'lucide-react';
import { riskStyles } from '../constants/contracts';
import { useLanguage } from '../context/LanguageContext';
import type { Clause } from '../types/contract';

export function ClauseCard({
  clause,
  index,
  onNegotiate,
}: {
  clause: Clause;
  index: number;
  onNegotiate?: (clause: Clause) => void;
}) {
  const { t } = useLanguage();
  const style = riskStyles[clause.risk_level];

  return (
    <article className={`contract-card border-l-[6px] ${style.border} bg-[#F5F5F5] p-4 text-[#0A0A0A] sm:p-8`}>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3 sm:mb-5">
        <div className="flex flex-wrap items-center gap-2">
          <span className={`${style.badge} inline-flex rounded-full px-3.5 py-1.5 text-[11px] font-black uppercase tracking-[0.14em] text-white`}>
            {clause.risk_label}
          </span>
          {clause.risk_level !== 'green' && onNegotiate && (
            <button
              type="button"
              onClick={() => onNegotiate(clause)}
              className="inline-flex min-h-8 items-center gap-1 border border-black/30 bg-black/5 px-2.5 py-1 text-[11px] font-black uppercase tracking-wider text-black transition hover:bg-black hover:text-white"
            >
              <Mail size={12} /> {t('counterClause', 'Counter-Clause')}
            </button>
          )}
        </div>
        <span className="font-mono text-xs font-bold text-black/35">{t('clauseNumber', 'CLAUSE')} {String(index + 1).padStart(2, '0')}</span>
      </div>
      <h3 className="mb-3 font-display text-xl font-black leading-tight tracking-[-0.025em] sm:text-[28px]">{clause.title}</h3>
      <p className="max-w-4xl break-words text-sm font-medium leading-6 text-black/80 sm:text-lg sm:leading-8">{clause.plain_english}</p>
      <blockquote className="my-5 break-words border-l-2 border-black/20 pl-3 font-mono text-xs italic leading-5 text-black/50 sm:my-6 sm:pl-4 sm:text-sm">
        “{clause.quote}”
      </blockquote>
      <div className="border-t-2 border-black pt-4 text-sm leading-6 sm:text-base">
        <span className="font-black">{t('whatToDo', 'What to do:')} </span>
        <span className="font-medium text-black/75">{clause.what_to_do}</span>
      </div>
    </article>
  );
}

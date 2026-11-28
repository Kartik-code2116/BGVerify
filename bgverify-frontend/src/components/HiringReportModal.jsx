import { FileCheck2, X, AlertTriangle, Sparkles, Briefcase, Coins, CheckCircle2 } from 'lucide-react';

export default function HiringReportModal({ report, isOpen, onClose }) {
  if (!isOpen || !report) return null;

  const candidate = report.candidate || {};
  const role = report.role || {};
  const overview = report.overview || {};

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal" style={{ maxWidth: '780px' }} onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <FileCheck2 size={20} color="#38bdf8" />
            <div>
              <h3>Hiring Verification Report</h3>
              <p style={{ margin: 0, fontSize: 12, color: 'var(--text-muted)' }}>
                {candidate.firstName} {candidate.lastName} · {role.title || candidate.targetRole || 'Open role'}
              </p>
            </div>
          </div>
          <button className="modal-close" onClick={onClose}>
            <X size={18} />
          </button>
        </div>

        <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="p-3 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-default)]">
              <div className="text-[11px] text-[var(--text-muted)]">Checks</div>
              <div className="text-lg font-bold">{overview.totalChecks ?? 0}</div>
            </div>
            <div className="p-3 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-default)]">
              <div className="text-[11px] text-[var(--text-muted)]">Matches</div>
              <div className="text-lg font-bold text-emerald-400">{overview.matches ?? 0}</div>
            </div>
            <div className="p-3 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-default)]">
              <div className="text-[11px] text-[var(--text-muted)]">Review</div>
              <div className="text-lg font-bold text-amber-400">{overview.needsReview ?? 0}</div>
            </div>
            <div className="p-3 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-default)]">
              <div className="text-[11px] text-[var(--text-muted)] flex items-center gap-1">
                <Coins size={12} /> BGCoins
              </div>
              <div className="text-lg font-bold">{report.walletImpact?.bgcoinsSpent ?? 0}</div>
            </div>
          </div>

          <div className="p-4 rounded-xl border border-primary-500/30 bg-primary-500/5">
            <div className="flex items-center gap-2 text-xs font-semibold text-primary-300 mb-2">
              <Sparkles size={14} /> AI observations ({report.llmSource === 'llm' ? 'LLM' : 'analyst engine'})
            </div>
            <p className="text-sm text-[var(--text-primary)] leading-relaxed">{report.aiNarrative}</p>
            <p className="text-sm mt-3 font-semibold text-emerald-300 flex items-start gap-2">
              <CheckCircle2 size={16} className="mt-0.5 shrink-0" />
              {report.hiringRecommendation}
            </p>
          </div>

          {role.title && (
            <div className="text-xs text-[var(--text-secondary)] flex items-center gap-2">
              <Briefcase size={14} />
              {role.title}
              {role.educationRequirement ? ` · Education: ${role.educationRequirement}` : ''}
              {typeof role.minExperienceYears === 'number' ? ` · ${role.minExperienceYears}+ yrs` : ''}
            </div>
          )}

          {report.discrepancies?.length > 0 && (
            <div>
              <div className="flex items-center gap-2 text-xs font-bold text-amber-300 mb-2">
                <AlertTriangle size={14} /> Identified discrepancies
              </div>
              <ul className="space-y-1.5">
                {report.discrepancies.slice(0, 12).map((item, idx) => (
                  <li key={idx} className="text-xs text-[var(--text-secondary)] pl-2 border-l-2 border-amber-500/50">
                    {item}
                  </li>
                ))}
              </ul>
            </div>
          )}

          <div>
            <div className="text-xs font-bold uppercase tracking-wider text-[var(--text-muted)] mb-2">
              Check status
            </div>
            <div className="space-y-2">
              {(report.verifications || []).map((v) => (
                <div
                  key={v._id}
                  className="flex items-center justify-between gap-3 p-2.5 rounded-lg border border-[var(--border-default)] bg-[var(--bg-elevated)]"
                >
                  <div>
                    <div className="text-sm font-semibold capitalize">{v.verificationType?.replace(/_/g, ' ')}</div>
                    <div className="text-[11px] text-[var(--text-muted)] line-clamp-2">
                      {v.aiAnalysis?.llmObservations || v.aiAnalysis?.summary || '—'}
                    </div>
                  </div>
                  <span className={`status-badge ${v.result || v.status}`}>{v.result || v.status}</span>
                </div>
              ))}
            </div>
          </div>
        </div>

        <div className="modal-footer">
          <button className="btn btn-secondary" onClick={onClose}>
            Close
          </button>
        </div>
      </div>
    </div>
  );
}

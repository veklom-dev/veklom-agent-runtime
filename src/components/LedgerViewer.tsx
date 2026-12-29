import React, { useState } from 'react';
import ReactMarkdown from 'react-markdown';
import { ChainedLedgerRecord, ChainVerificationReport } from '../types';
import { ShieldCheck, CheckCircle2, AlertTriangle, Bot, Terminal, X, Lock, Fingerprint } from 'lucide-react';

interface LedgerViewerProps {
  ledger: ChainedLedgerRecord[];
  geminiConfigured: boolean;
  onVerifyChain: () => Promise<ChainVerificationReport>;
  onRunAudit: (prompt: string) => Promise<{ ok: boolean; text?: string; error?: string }>;
}

export default function LedgerViewer({
  ledger,
  geminiConfigured,
  onVerifyChain,
  onRunAudit,
}: LedgerViewerProps) {
  const [aiPrompt, setAiPrompt] = useState(
    'Analyze the recent hash-chained audit trail. Identify any recurring anomalies, paused workers, or recommended policy adjustments.'
  );
  const [aiResponse, setAiResponse] = useState('');
  const [aiError, setAiError] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [activeTab, setActiveTab] = useState<'explorer' | 'ai_auditor'>('explorer');
  const [selected, setSelected] = useState<ChainedLedgerRecord | null>(null);
  const [verification, setVerification] = useState<ChainVerificationReport | null>(null);
  const [isVerifying, setIsVerifying] = useState(false);

  const promptMacros = [
    {
      title: 'Audit Anomaly Root Causes',
      prompt: 'Review recent incidents and ledger entries to pinpoint the top root cause of pipeline instability and suggest concrete guardrails.',
    },
    {
      title: 'Optimize Autonomy Policies',
      prompt: 'Evaluate which remediation policies fired most often and recommend cooldown or threshold changes to reduce false alarms.',
    },
    {
      title: 'Check Worker Health & Costs',
      prompt: 'Inspect worker activity, pause events, and ledger records to flag any stalled, offline, or cost-spiking agents.',
    },
  ];

  const handleVerify = async () => {
    setIsVerifying(true);
    try {
      const report = await onVerifyChain();
      setVerification(report);
    } finally {
      setIsVerifying(false);
    }
  };

  const handleAudit = async (promptText?: string) => {
    const target = promptText || aiPrompt;
    if (promptText) setAiPrompt(promptText);
    setIsLoading(true);
    setAiResponse('');
    setAiError('');
    try {
      const res = await onRunAudit(target);
      if (res.ok && res.text) {
        setAiResponse(res.text);
      } else {
        setAiError(res.error || 'Gemini audit could not complete.');
      }
    } finally {
      setIsLoading(false);
    }
  };

  const getBadge = (type: string) => {
    switch (type) {
      case 'IDENTITY': return 'bg-cyan-950/80 text-cyan-300 border-cyan-700/40';
      case 'AUTHORITY': return 'bg-purple-950/80 text-purple-300 border-purple-700/40';
      case 'EXECUTION': return 'bg-amber-950/80 text-amber-300 border-amber-700/40';
      case 'AUTONOMY': return 'bg-emerald-950/80 text-emerald-300 border-emerald-700/40';
      default: return 'bg-sky-950/80 text-sky-300 border-sky-700/40';
    }
  };

  return (
    <div className="bg-[#0a0c14]/90 border border-cyan-500/20 p-5 rounded-xl space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-900 pb-3">
        <div className="flex items-center gap-2">
          <ShieldCheck className="text-cyan-400 w-5 h-5" />
          <h3 className="text-sm uppercase font-mono font-bold tracking-wide text-cyan-300">
            SHA-256 Hash-Chained Audit Ledger
          </h3>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={handleVerify}
            disabled={isVerifying}
            className="px-3 py-1.5 rounded border border-emerald-500/40 bg-emerald-950/30 hover:bg-emerald-950/60 text-emerald-300 text-xs font-mono font-bold flex items-center gap-1.5 cursor-pointer"
          >
            <Fingerprint className="w-3.5 h-3.5" />
            {isVerifying ? 'Verifying...' : 'Verify Chain'}
          </button>

          <div className="flex bg-[#05070a] p-0.5 rounded-lg border border-slate-900 text-xs font-mono">
            <button
              onClick={() => setActiveTab('explorer')}
              className={`px-3 py-1 rounded cursor-pointer ${
                activeTab === 'explorer' ? 'bg-cyan-950/60 text-cyan-300 font-bold' : 'text-slate-400'
              }`}
            >
              Ledger
            </button>
            <button
              onClick={() => setActiveTab('ai_auditor')}
              className={`px-3 py-1 rounded cursor-pointer ${
                activeTab === 'ai_auditor' ? 'bg-cyan-950/60 text-cyan-300 font-bold' : 'text-slate-400'
              }`}
            >
              Gemini Auditor
            </button>
          </div>
        </div>
      </div>

      {verification && (
        <div
          className={`p-3 rounded-lg border font-mono text-xs flex items-center gap-2.5 ${
            verification.valid
              ? 'bg-emerald-950/25 border-emerald-500/40 text-emerald-200'
              : 'bg-red-950/25 border-red-500/40 text-red-200'
          }`}
        >
          {verification.valid ? <CheckCircle2 className="w-4 h-4 shrink-0" /> : <AlertTriangle className="w-4 h-4 shrink-0" />}
          <span>
            {verification.reason} (Head: <span className="text-cyan-300">{verification.headHash.slice(0, 16)}…</span>)
          </span>
        </div>
      )}

      {activeTab === 'explorer' && (
        <div className="space-y-2.5 max-h-[460px] overflow-y-auto pr-1">
          {ledger.map((entry) => (
            <div
              key={entry.id}
              onClick={() => setSelected(entry)}
              className="bg-[#05070a]/70 hover:bg-[#0d1117] border border-slate-900 hover:border-cyan-500/40 p-3 rounded-lg font-mono text-xs cursor-pointer transition-all space-y-1"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="text-slate-500 font-bold">#{entry.sequence}</span>
                  <span className={`px-2 py-0.5 rounded border text-[9px] font-bold uppercase ${getBadge(entry.eventType)}`}>
                    {entry.eventType}
                  </span>
                  <span className="text-slate-400 text-[10px]">{entry.agentId}</span>
                </div>
                <span className="text-[10px] text-slate-500">{new Date(entry.timestamp).toLocaleTimeString()}</span>
              </div>
              <div className="text-slate-200 font-semibold">{entry.action}</div>
              {entry.memo && <div className="text-[11px] text-slate-400">{entry.memo}</div>}
              <div className="text-[9px] text-slate-600 truncate pt-1">
                SHA-256: <span className="text-cyan-500/80">{entry.entryHash}</span>
              </div>
            </div>
          ))}
        </div>
      )}

      {activeTab === 'ai_auditor' && (
        <div className="space-y-4">
          {!geminiConfigured && (
            <div className="p-3 rounded-lg border border-amber-500/30 bg-amber-950/20 text-xs font-mono text-amber-200">
              GEMINI_API_KEY is not configured in Settings &gt; Secrets. Add a Gemini API key to enable live AI audits and autonomous root-cause triage.
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
            {promptMacros.map((m) => (
              <button
                key={m.title}
                onClick={() => handleAudit(m.prompt)}
                disabled={isLoading}
                className="bg-[#05070a]/70 hover:border-cyan-500/40 border border-slate-900 p-2.5 rounded-lg text-left cursor-pointer"
              >
                <div className="text-[11px] font-mono font-bold text-cyan-300 mb-1">{m.title}</div>
                <div className="text-[10px] font-mono text-slate-500 line-clamp-2">{m.prompt}</div>
              </button>
            ))}
          </div>

          <div className="space-y-2">
            <textarea
              value={aiPrompt}
              onChange={(e) => setAiPrompt(e.target.value)}
              className="w-full bg-slate-950 border border-slate-800 rounded-lg p-2.5 text-xs font-mono text-slate-200 h-20 focus:outline-none focus:border-cyan-500"
            />
            <button
              onClick={() => handleAudit()}
              disabled={isLoading || !aiPrompt.trim()}
              className="w-full py-2.5 bg-cyan-500 hover:bg-cyan-400 disabled:bg-slate-800 disabled:text-slate-500 text-slate-950 font-mono font-bold rounded-lg text-xs flex items-center justify-center gap-2 cursor-pointer"
            >
              <Bot className="w-4 h-4" />
              {isLoading ? 'Running Live Audit...' : 'Run Gemini Audit'}
            </button>
          </div>

          <div className="bg-[#05070a] border border-slate-900 rounded-lg p-4 min-h-[140px] max-h-[300px] overflow-y-auto font-mono text-xs">
            {aiError ? (
              <div className="text-amber-300">{aiError}</div>
            ) : aiResponse ? (
              <div className="prose prose-invert max-w-none text-slate-200 text-xs leading-relaxed">
                <ReactMarkdown>{aiResponse}</ReactMarkdown>
              </div>
            ) : (
              <div className="flex flex-col items-center justify-center py-8 text-slate-600 text-center">
                <Terminal className="w-6 h-6 mb-2" />
                <span>Run an audit prompt to analyze live ledger entries, workers, and anomalies.</span>
              </div>
            )}
          </div>
        </div>
      )}

      {selected && (
        <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4 z-50">
          <div className="bg-[#070b13] border border-cyan-500/30 w-full max-w-lg rounded-xl overflow-hidden font-mono">
            <div className="flex items-center justify-between p-4 border-b border-slate-900">
              <div className="flex items-center gap-2 text-cyan-300 text-xs font-bold uppercase">
                <Lock className="w-4 h-4" /> Ledger Entry #{selected.sequence}
              </div>
              <button onClick={() => setSelected(null)} className="text-slate-400 hover:text-cyan-300 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 space-y-3 text-xs text-slate-300">
              <div><span className="text-slate-500">Event:</span> {selected.eventType} • {selected.agentId}</div>
              <div><span className="text-slate-500">Timestamp:</span> {new Date(selected.timestamp).toLocaleString()}</div>
              <div><span className="text-slate-500">Action:</span> <span className="font-bold text-white">{selected.action}</span></div>
              <div className="bg-[#05070a] p-2.5 rounded border border-slate-900 text-cyan-200">{selected.memo}</div>
              <div className="space-y-1 text-[10px]">
                <div className="text-slate-500 uppercase">Previous Hash</div>
                <div className="bg-[#05070a] p-2 rounded border border-slate-900 break-all text-slate-400">{selected.prevHash}</div>
                <div className="text-slate-500 uppercase pt-1">SHA-256 Digest</div>
                <div className="bg-[#05070a] p-2 rounded border border-slate-900 break-all text-cyan-400">{selected.entryHash}</div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

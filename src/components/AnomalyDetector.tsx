import React, { useState, useMemo } from 'react';
import { RuntimeIncident, RuntimeMetric } from '../types';
import { AreaChart, Area, XAxis, YAxis, Tooltip, ResponsiveContainer, ReferenceLine } from 'recharts';
import { Activity, Bell, CheckCircle2, Cpu, Database, Flame, Radio, Send } from 'lucide-react';

interface AnomalyDetectorProps {
  metrics: RuntimeMetric[];
  incidents: RuntimeIncident[];
  onSetAlpha: (metricId: string, alpha: number) => Promise<void>;
  onPushSample: (metricName: string, value: number) => Promise<void>;
  onResolveIncident: (incidentId: string) => Promise<void>;
}

function logGamma(z: number): number {
  const c = [
    676.5203681218851, -1259.1392167224028, 771.32342877765313, -176.61502916214059,
    12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7,
  ];
  if (z < 0.5) return Math.log(Math.PI / Math.sin(Math.PI * z)) - logGamma(1 - z);
  const s = z - 1;
  let x = 0.99999999999980993;
  for (let i = 0; i < c.length; i++) x += c[i] / (s + i + 1);
  const t = s + c.length - 0.5;
  return 0.5 * Math.log(2 * Math.PI) + (s + 0.5) * Math.log(t) - t + Math.log(x);
}

function fPdf(x: number, d1: number, d2: number): number {
  if (x <= 0) return 0;
  const h1 = d1 / 2;
  const h2 = d2 / 2;
  const logN = h1 * Math.log(d1) + h2 * Math.log(d2) + (h1 - 1) * Math.log(x) - (h1 + h2) * Math.log(d1 * x + d2);
  const logB = logGamma(h1) + logGamma(h2) - logGamma(h1 + h2);
  const v = Math.exp(logN - logB);
  return Number.isFinite(v) ? v : 0;
}

export default function AnomalyDetector({
  metrics,
  incidents,
  onSetAlpha,
  onPushSample,
  onResolveIncident,
}: AnomalyDetectorProps) {
  const [selectedId, setSelectedId] = useState<string>(metrics[0]?.metricId || '');
  const [sampleValue, setSampleValue] = useState<string>('');
  const [filter, setFilter] = useState<'all' | 'open' | 'critical' | 'resolved'>('all');

  const activeMetric = metrics.find((m) => m.metricId === selectedId) || metrics[0];

  const pdfData = useMemo(() => {
    if (!activeMetric) return [];
    const maxX = Math.max(6, Math.ceil(activeMetric.fCritical * 1.6), Math.ceil(activeMetric.fStat * 1.2));
    const step = maxX / 48;
    const pts = [];
    for (let x = step; x <= maxX; x += step) {
      pts.push({
        x: Number(x.toFixed(2)),
        density: Number(fPdf(x, activeMetric.df1, activeMetric.df2).toFixed(4)),
      });
    }
    return pts;
  }, [activeMetric?.metricId, activeMetric?.df1, activeMetric?.df2, activeMetric?.fCritical, activeMetric?.fStat]);

  const filteredIncidents = incidents.filter((inc) => {
    if (filter === 'open') return inc.status !== 'resolved';
    if (filter === 'critical') return inc.severity === 'critical';
    if (filter === 'resolved') return inc.status === 'resolved';
    return true;
  });

  const getIcon = (cat: RuntimeMetric['category'], state: RuntimeMetric['state']) => {
    const cls = state === 'anomaly' ? 'text-red-400' : state === 'warning' ? 'text-amber-400' : 'text-cyan-400';
    switch (cat) {
      case 'reliability': return <Flame className={`w-4 h-4 ${cls}`} />;
      case 'latency': return <Database className={`w-4 h-4 ${cls}`} />;
      case 'cost': return <Radio className={`w-4 h-4 ${cls}`} />;
      default: return <Cpu className={`w-4 h-4 ${cls}`} />;
    }
  };

  const handleSubmitSample = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeMetric) return;
    const parsed = Number(sampleValue);
    if (!Number.isFinite(parsed)) return;
    await onPushSample(activeMetric.name, parsed);
    setSampleValue('');
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
      {/* KPI Metrics List */}
      <div className="lg:col-span-5 bg-[#0a0c14]/90 border border-cyan-500/20 p-4 rounded-xl flex flex-col justify-between gap-4">
        <div className="space-y-3">
          <div className="flex items-center gap-2">
            <Activity className="text-cyan-400 w-4 h-4" />
            <h3 className="text-sm uppercase font-mono font-bold tracking-wide text-cyan-300">
              Live Factory KPI Streams
            </h3>
          </div>
          <p className="text-xs text-slate-400 font-mono leading-relaxed">
            Each metric tracks its own calibrated baseline variance and runs exact F-distribution tests on real incoming samples.
          </p>

          <div className="space-y-2.5">
            {metrics.map((m) => (
              <div
                key={m.metricId}
                onClick={() => setSelectedId(m.metricId)}
                className={`p-3 rounded-lg border transition-all cursor-pointer font-mono ${
                  activeMetric?.metricId === m.metricId
                    ? 'bg-cyan-950/25 border-cyan-500'
                    : 'bg-[#05070a]/60 border-slate-900 hover:border-slate-700'
                }`}
              >
                <div className="flex items-center justify-between mb-1.5">
                  <div className="flex items-center gap-2">
                    {getIcon(m.category, m.state)}
                    <span className="text-xs font-bold text-slate-200">{m.name}</span>
                  </div>
                  <span
                    className={`text-[9px] uppercase font-bold px-1.5 py-0.5 rounded border ${
                      m.state === 'anomaly'
                        ? 'text-red-300 border-red-500/40 bg-red-950/40'
                        : m.state === 'warning'
                        ? 'text-amber-300 border-amber-500/40 bg-amber-950/40'
                        : 'text-emerald-300 border-emerald-500/30 bg-emerald-950/30'
                    }`}
                  >
                    {m.state}
                  </span>
                </div>
                <div className="flex items-center justify-between text-[11px] text-slate-400">
                  <span>
                    CURR: <strong className="text-cyan-300">{m.currentValue} {m.unit}</strong>
                  </span>
                  <span>
                    BASE σ²: <strong className="text-slate-200">{m.baselineVariance}</strong>
                  </span>
                </div>
                <div className="flex items-center justify-between text-[10px] text-slate-500 mt-1">
                  <span>F = {m.fStat.toFixed(3)} / F_crit = {m.fCritical.toFixed(3)}</span>
                  <span>p = {m.pValue.toFixed(4)}</span>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Manual Sample Injector (posts to live backend engine) */}
        {activeMetric && (
          <form onSubmit={handleSubmitSample} className="pt-3 border-t border-slate-900 space-y-2">
            <label className="text-[10px] font-mono text-slate-400 uppercase block">
              Push Sample to {activeMetric.name} ({activeMetric.unit})
            </label>
            <div className="flex gap-2">
              <input
                type="number"
                step="any"
                value={sampleValue}
                onChange={(e) => setSampleValue(e.target.value)}
                placeholder={`e.g. ${(activeMetric.currentValue * 2.5).toFixed(1)}`}
                className="flex-1 bg-slate-950 border border-slate-800 rounded px-2.5 py-1.5 text-xs font-mono text-cyan-300 focus:outline-none focus:border-cyan-500"
              />
              <button
                type="submit"
                className="px-3 py-1.5 bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-mono font-bold text-xs rounded flex items-center gap-1.5 cursor-pointer"
              >
                <Send className="w-3.5 h-3.5" /> Ingest
              </button>
            </div>
          </form>
        )}
      </div>

      {/* Exact F-Distribution Plot */}
      <div className="lg:col-span-4 bg-[#0a0c14]/90 border border-cyan-500/20 p-4 rounded-xl flex flex-col justify-between gap-4">
        {activeMetric && (
          <>
            <div>
              <div className="flex justify-between items-center mb-3">
                <span className="text-xs font-mono text-cyan-400 uppercase tracking-wider font-bold">
                  Exact F-PDF ({activeMetric.name})
                </span>
                <span className="text-[10px] font-mono text-slate-500">
                  df1={activeMetric.df1}, df2={activeMetric.df2}
                </span>
              </div>

              <div className="w-full h-[220px] border border-slate-900 bg-[#05070a]/90 rounded-lg p-2">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={pdfData}>
                    <XAxis dataKey="x" stroke="#475569" fontSize={10} />
                    <YAxis hide />
                    <Tooltip
                      contentStyle={{ backgroundColor: '#05070a', borderColor: '#22d3ee', fontSize: '11px', fontFamily: 'monospace' }}
                    />
                    <ReferenceLine x={Number(activeMetric.fCritical.toFixed(2))} stroke="#ef4444" strokeDasharray="3 3" label={{ value: 'F_crit', fill: '#f87171', fontSize: 10 }} />
                    <ReferenceLine x={Number(Math.min(activeMetric.fStat, pdfData[pdfData.length - 1]?.x || 6).toFixed(2))} stroke="#fbbf24" strokeWidth={2} label={{ value: 'F', fill: '#fbbf24', fontSize: 10 }} />
                    <Area type="monotone" dataKey="density" stroke="#22d3ee" fill="#0891b2" fillOpacity={0.22} strokeWidth={2} />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="space-y-3 border-t border-slate-900 pt-3 font-mono text-xs">
              <div className="flex justify-between items-center">
                <span className="text-slate-400">Alpha Significance (α)</span>
                <div className="flex gap-1.5">
                  {[0.05, 0.01].map((a) => (
                    <button
                      key={a}
                      onClick={() => onSetAlpha(activeMetric.metricId, a)}
                      className={`px-2.5 py-1 rounded border text-[10px] cursor-pointer ${
                        activeMetric.alpha === a
                          ? 'bg-cyan-950/50 border-cyan-500 text-cyan-300 font-bold'
                          : 'bg-[#0d1117] border-slate-800 text-slate-500'
                      }`}
                    >
                      {a} ({a === 0.05 ? '95%' : '99%'})
                    </button>
                  ))}
                </div>
              </div>
              <div className="flex justify-between py-1 border-b border-slate-900">
                <span className="text-slate-500">F-Statistic</span>
                <span className={activeMetric.fStat >= activeMetric.fCritical ? 'text-red-400 font-bold' : 'text-cyan-400 font-bold'}>
                  {activeMetric.fStat.toFixed(4)}
                </span>
              </div>
              <div className="flex justify-between py-1 border-b border-slate-900">
                <span className="text-slate-500">Exact Critical F</span>
                <span className="text-slate-200">{activeMetric.fCritical.toFixed(4)}</span>
              </div>
              <div className="flex justify-between py-1">
                <span className="text-slate-500">Exact Upper-Tail p-Value</span>
                <span className={activeMetric.pValue <= activeMetric.alpha ? 'text-red-400 font-bold' : 'text-emerald-400 font-bold'}>
                  {activeMetric.pValue.toFixed(6)}
                </span>
              </div>
            </div>
          </>
        )}
      </div>

      {/* Incidents & Autonomous Diagnosis Board */}
      <div className="lg:col-span-3 bg-[#0a0c14]/90 border border-cyan-500/20 p-4 rounded-xl flex flex-col justify-between gap-3">
        <div>
          <div className="flex items-center justify-between mb-3 pb-2 border-b border-slate-900">
            <div className="flex items-center gap-1.5">
              <Bell className="w-4 h-4 text-red-400" />
              <span className="text-xs font-mono font-bold text-red-300 uppercase">Incidents</span>
            </div>
            <span className="text-[10px] font-mono text-slate-400">
              {filteredIncidents.length} / {incidents.length}
            </span>
          </div>

          <div className="grid grid-cols-4 gap-1 mb-3 text-[9px] font-mono">
            {(['all', 'open', 'critical', 'resolved'] as const).map((k) => (
              <button
                key={k}
                onClick={() => setFilter(k)}
                className={`py-1 rounded border uppercase cursor-pointer ${
                  filter === k
                    ? 'bg-cyan-950/40 border-cyan-500/50 text-cyan-300 font-bold'
                    : 'border-slate-900 text-slate-500'
                }`}
              >
                {k}
              </button>
            ))}
          </div>

          <div className="space-y-2 max-h-[340px] overflow-y-auto pr-1">
            {filteredIncidents.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-12 text-slate-500 text-center font-mono">
                <CheckCircle2 className="w-6 h-6 text-cyan-500/40 mb-2" />
                <span className="text-[10px]">No matching incidents.</span>
              </div>
            ) : (
              filteredIncidents.map((inc) => (
                <div
                  key={inc.incidentId}
                  className={`p-2.5 rounded-lg border text-[10px] font-mono space-y-1.5 ${
                    inc.status === 'resolved'
                      ? 'bg-[#05070a]/50 border-slate-800 text-slate-400'
                      : inc.severity === 'critical'
                      ? 'bg-red-950/15 border-red-500/40 text-slate-200'
                      : 'bg-amber-950/15 border-amber-500/40 text-slate-200'
                  }`}
                >
                  <div className="flex justify-between items-center">
                    <span className="font-bold text-cyan-300">{inc.incidentId}</span>
                    <span className="uppercase text-[9px] text-slate-400">{inc.status}</span>
                  </div>
                  <div className="font-bold text-slate-100">{inc.metricName}</div>
                  <div className="text-slate-400 leading-snug">{inc.description}</div>
                  {inc.autoActionTaken && (
                    <div className="text-emerald-300 border-t border-slate-800/80 pt-1">
                      Auto: {inc.autoActionTaken}
                    </div>
                  )}
                  {inc.aiDiagnosis && (
                    <div className="text-cyan-200 bg-[#05070a] p-1.5 rounded border border-cyan-500/20 whitespace-pre-wrap">
                      {inc.aiDiagnosis}
                    </div>
                  )}
                  {inc.status !== 'resolved' && (
                    <button
                      onClick={() => onResolveIncident(inc.incidentId)}
                      className="w-full py-1 rounded border border-emerald-500/30 text-emerald-300 hover:bg-emerald-950/40 cursor-pointer"
                    >
                      Mark Resolved
                    </button>
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

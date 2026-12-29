import React, { useState } from 'react';
import {
  AutonomyConfig,
  AutonomyMode,
  AutonomySnapshot,
  RuntimePolicy,
  WorkerRole,
} from '../types';
import {
  Bot,
  Cpu,
  Play,
  Pause,
  Plus,
  Trash2,
  Zap,
  RefreshCw,
  Terminal,
  Copy,
  Check,
  ShieldAlert,
} from 'lucide-react';

interface AutonomyControlHubProps {
  snapshot: AutonomySnapshot;
  onUpdateConfig: (patch: Partial<AutonomyConfig>) => Promise<void>;
  onRefresh: () => Promise<void>;
  onCreatePolicy: (input: {
    name: string;
    metricName: string;
    triggerState: RuntimePolicy['triggerState'];
    actionType: RuntimePolicy['actionType'];
    targetWorkerId?: string;
    cooldownSeconds: number;
  }) => Promise<void>;
  onTogglePolicy: (policyId: string) => Promise<void>;
  onDeletePolicy: (policyId: string) => Promise<void>;
  onRegisterWorker: (input: { workerId: string; name: string; role: WorkerRole }) => Promise<void>;
  onSetWorkerStatus: (workerId: string, status: 'active' | 'paused' | 'idle') => Promise<void>;
  onDeleteWorker: (workerId: string) => Promise<void>;
  onSendHeartbeat: (workerId: string) => Promise<void>;
  onRunSelfTest: (metricName: string, value: number) => Promise<void>;
  onRunTick: () => Promise<void>;
  onEnqueueJob: (input: { title: string; taskType: string; priority: 'high' | 'normal' | 'low'; deferrable: boolean; maxAttempts: number }) => Promise<void>;
  onClaimJob: (workerId: string) => Promise<void>;
  onCompleteJob: (jobId: string) => Promise<void>;
  onFailJob: (jobId: string) => Promise<void>;
  onRequeueJob: (jobId: string) => Promise<void>;
}

export default function AutonomyControlHub({
  snapshot,
  onUpdateConfig,
  onCreatePolicy,
  onTogglePolicy,
  onDeletePolicy,
  onRegisterWorker,
  onSetWorkerStatus,
  onDeleteWorker,
  onSendHeartbeat,
  onRunSelfTest,
  onRunTick,
  onEnqueueJob,
  onClaimJob,
  onCompleteJob,
  onFailJob,
  onRequeueJob,
}: AutonomyControlHubProps) {
  const { config, workers, policies, jobs, stats } = snapshot;

  const [jobTitle, setJobTitle] = useState('');
  const [jobType, setJobType] = useState('render_short');
  const [jobPriority, setJobPriority] = useState<'high' | 'normal' | 'low'>('normal');
  const [jobDeferrable, setJobDeferrable] = useState(false);

  const [policyName, setPolicyName] = useState('');
  const [policyMetric, setPolicyMetric] = useState('*');
  const [policyTrigger, setPolicyTrigger] = useState<RuntimePolicy['triggerState']>('anomaly');
  const [policyAction, setPolicyAction] = useState<RuntimePolicy['actionType']>('webhook');
  const [policyCooldown, setPolicyCooldown] = useState(30);

  const [workerId, setWorkerId] = useState('');
  const [workerName, setWorkerName] = useState('');
  const [workerRole, setWorkerRole] = useState<WorkerRole>('Execution');

  const [isTesting, setIsTesting] = useState(false);
  const [testResult, setTestResult] = useState<string | null>(null);
  const [copiedSnippet, setCopiedSnippet] = useState(false);
  const [snippetTab, setSnippetTab] = useState<'curl' | 'python' | 'node'>('curl');

  const baseOrigin = typeof window !== 'undefined' ? window.location.origin : 'https://your-app-url';

  const snippets = {
    curl: `curl -X POST "${baseOrigin}/api/ingest/telemetry" \\
  -H "Content-Type: application/json" \\
  -H "x-factory-key: $FACTORY_API_KEY" \\
  -d '{"metricName":"Token Cost per Output","value":12.4,"workerId":"AGT-SCRIPT-01"}'`,
    python: `import os, requests

BASE = "${baseOrigin}"
HEADERS = {"x-factory-key": os.environ.get("FACTORY_API_KEY", "")}

requests.post(f"{BASE}/api/ingest/heartbeat", headers=HEADERS, json={
    "workerId": "AGT-SCRIPT-01",
    "name": "Script-Gen-01",
    "role": "Execution",
    "status": "active",
    "currentTask": "Generating short-form script #482",
    "progress": 65,
    "costUsd": 0.04,
})

requests.post(f"{BASE}/api/ingest/telemetry", headers=HEADERS, json={
    "metricName": "Pipeline Render Latency",
    "value": 428.5,
    "workerId": "AGT-SCRIPT-01",
})`,
    node: `const base = "${baseOrigin}";
const headers = {
  "Content-Type": "application/json",
  "x-factory-key": process.env.FACTORY_API_KEY ?? "",
};

await fetch(\`\${base}/api/ingest/heartbeat\`, {
  method: "POST",
  headers,
  body: JSON.stringify({
    workerId: "AGT-PUB-03",
    status: "active",
    currentTask: "Uploading scheduled reel",
    progress: 90,
  }),
});`,
  };

  const handleCopy = () => {
    void navigator.clipboard.writeText(snippets[snippetTab]);
    setCopiedSnippet(true);
    setTimeout(() => setCopiedSnippet(false), 1800);
  };

  const handleAddPolicy = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!policyName.trim()) return;
    await onCreatePolicy({
      name: policyName.trim(),
      metricName: policyMetric,
      triggerState: policyTrigger,
      actionType: policyAction,
      cooldownSeconds: policyCooldown,
    });
    setPolicyName('');
  };

  const handleAddWorker = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!workerName.trim()) return;
    const id = workerId.trim() || `AGT-${workerName.trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8)}`;
    await onRegisterWorker({
      workerId: id,
      name: workerName.trim(),
      role: workerRole,
    });
    setWorkerId('');
    setWorkerName('');
  };

  const handleSelfTest = async () => {
    setIsTesting(true);
    setTestResult(null);
    try {
      await onRunSelfTest('Token Cost per Output', 18.5);
      setTestResult('Dispatched real cost spike (18.5 ¢) through exact F-test → SHA-256 ledger → policy engine → webhook / auto-pause / Gemini triage.');
    } finally {
      setIsTesting(false);
    }
  };

  const modes: Array<{ id: AutonomyMode; label: string; desc: string }> = [
    { id: 'monitor', label: 'Monitor Only', desc: 'Detect anomalies & log incidents without taking automatic action.' },
    { id: 'auto_remediate', label: 'Auto-Remediate', desc: 'Automatically fire webhooks & run Gemini root-cause triage.' },
    { id: 'full_autonomous', label: 'Full Autonomous', desc: 'Webhooks, Gemini triage, auto-pause runaway workers, and auto-resolve.' },
  ];

  return (
    <div className="space-y-6">
      {/* Top Autonomous Engine Master Control */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 bg-[#0a0c14]/90 border border-cyan-500/20 rounded-xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <Bot className="w-5 h-5 text-cyan-400" />
              <h2 className="text-sm font-mono font-bold uppercase tracking-wider text-cyan-300">
                Autonomous Runtime Orchestrator
              </h2>
            </div>
            <div className="flex items-center gap-2">
              <button
                onClick={onRunTick}
                className="px-3 py-1.5 rounded border border-slate-700 bg-[#0d1117] hover:border-cyan-500/40 text-xs font-mono text-slate-200 flex items-center gap-1.5 cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" /> Run Cycle
              </button>
              <button
                onClick={() => onUpdateConfig({ autonomyEnabled: !config.autonomyEnabled })}
                className={`px-3 py-1.5 rounded border text-xs font-mono font-bold flex items-center gap-1.5 cursor-pointer transition-all ${
                  config.autonomyEnabled
                    ? 'bg-emerald-950/60 border-emerald-500/50 text-emerald-300'
                    : 'bg-slate-900 border-slate-700 text-slate-400'
                }`}
              >
                {config.autonomyEnabled ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                {config.autonomyEnabled ? 'Watchdog Armed' : 'Watchdog Paused'}
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            {modes.map((m) => (
              <button
                key={m.id}
                onClick={() => onUpdateConfig({ autonomyMode: m.id })}
                className={`p-3 rounded-lg border text-left transition-all cursor-pointer ${
                  config.autonomyMode === m.id
                    ? 'bg-cyan-950/40 border-cyan-400 text-cyan-200'
                    : 'bg-[#05070a]/70 border-slate-800/80 text-slate-400 hover:border-slate-700'
                }`}
              >
                <div className="text-xs font-mono font-bold mb-1">{m.label}</div>
                <div className="text-[10px] leading-snug opacity-80">{m.desc}</div>
              </button>
            ))}
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2 border-t border-slate-900 text-xs font-mono">
            <div className="bg-[#05070a]/70 p-2.5 rounded border border-slate-800/70">
              <span className="text-[9px] text-slate-500 block uppercase">Watchdog Cycles</span>
              <span className="text-sm font-bold text-cyan-400">{snapshot.cycleCount}</span>
            </div>
            <div className="bg-[#05070a]/70 p-2.5 rounded border border-slate-800/70">
              <span className="text-[9px] text-slate-500 block uppercase">Auto Actions</span>
              <span className="text-sm font-bold text-emerald-400">{stats.totalAutoActions}</span>
            </div>
            <div className="bg-[#05070a]/70 p-2.5 rounded border border-slate-800/70">
              <span className="text-[9px] text-slate-500 block uppercase">Open Incidents</span>
              <span className={`text-sm font-bold ${stats.openIncidents > 0 ? 'text-amber-400' : 'text-slate-200'}`}>
                {stats.openIncidents}
              </span>
            </div>
            <div className="bg-[#05070a]/70 p-2.5 rounded border border-slate-800/70">
              <span className="text-[9px] text-slate-500 block uppercase">Interval (sec)</span>
              <select
                value={config.heartbeatIntervalSec}
                onChange={(e) => onUpdateConfig({ heartbeatIntervalSec: Number(e.target.value) })}
                className="bg-transparent text-cyan-300 font-bold text-sm focus:outline-none cursor-pointer w-full"
              >
                <option value={5} className="bg-[#0a0c14]">5s</option>
                <option value={10} className="bg-[#0a0c14]">10s</option>
                <option value={30} className="bg-[#0a0c14]">30s</option>
                <option value={60} className="bg-[#0a0c14]">60s</option>
              </select>
            </div>
          </div>
        </div>

        {/* End-to-End Autonomous Self-Test + Runtime Capabilities */}
        <div className="lg:col-span-5 bg-[#0a0c14]/90 border border-cyan-500/20 rounded-xl p-5 flex flex-col justify-between gap-4">
          <div className="space-y-3">
            <div className="flex items-center gap-2">
              <Zap className="w-4 h-4 text-amber-400" />
              <h3 className="text-sm font-mono font-bold uppercase tracking-wider text-cyan-300">
                Verify Autonomous Loop
              </h3>
            </div>
            <p className="text-xs text-slate-400 leading-relaxed">
              Send a real abnormal telemetry reading into the server pipeline to watch exact F-test detection, SHA-256 ledger logging, policy execution, webhook delivery, and automatic worker protection run end-to-end.
            </p>
            <div className="grid grid-cols-2 gap-2 text-[10px] font-mono">
              <div className={`px-2.5 py-1.5 rounded border ${snapshot.geminiConfigured ? 'bg-emerald-950/30 border-emerald-500/30 text-emerald-300' : 'bg-slate-900 border-slate-800 text-slate-400'}`}>
                Gemini Triage: {snapshot.geminiConfigured ? 'Live' : 'Key Unset'}
              </div>
              <div className={`px-2.5 py-1.5 rounded border ${snapshot.factoryKeyConfigured ? 'bg-emerald-950/30 border-emerald-500/30 text-emerald-300' : 'bg-amber-950/20 border-amber-500/30 text-amber-300'}`}>
                Ingest Key: {snapshot.factoryKeyConfigured ? 'Enforced' : 'Preview Open'}
              </div>
            </div>
          </div>

          <div className="space-y-2">
            <button
              onClick={handleSelfTest}
              disabled={isTesting}
              className="w-full py-2.5 bg-cyan-500 hover:bg-cyan-400 disabled:bg-slate-800 disabled:text-slate-500 text-slate-950 font-mono font-bold text-xs rounded-lg flex items-center justify-center gap-2 cursor-pointer transition-all"
            >
              <ShieldAlert className="w-4 h-4" />
              {isTesting ? 'Running Autonomous Pipeline...' : 'Trigger Real Spike Self-Test'}
            </button>
            {testResult && (
              <div className="p-2.5 rounded border border-cyan-500/30 bg-cyan-950/20 text-[10px] font-mono text-cyan-200 leading-relaxed">
                {testResult}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Policies + Workers */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Policies Manager */}
        <div className="lg:col-span-6 bg-[#0a0c14]/90 border border-cyan-500/20 rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-mono font-bold uppercase tracking-wider text-cyan-300">
              Autonomous Remediation Policies ({policies.length})
            </h3>
          </div>

          <form onSubmit={handleAddPolicy} className="grid grid-cols-1 sm:grid-cols-2 gap-2 bg-[#05070a]/70 p-3 rounded-lg border border-slate-900">
            <input
              type="text"
              value={policyName}
              onChange={(e) => setPolicyName(e.target.value)}
              placeholder="Policy name (e.g. Pause on latency spike)"
              className="sm:col-span-2 bg-slate-950 border border-slate-800 rounded px-2.5 py-1.5 text-xs font-mono text-slate-200 focus:outline-none focus:border-cyan-500"
            />
            <select
              value={policyMetric}
              onChange={(e) => setPolicyMetric(e.target.value)}
              className="bg-slate-950 border border-slate-800 rounded px-2 py-1.5 text-xs font-mono text-slate-200"
            >
              <option value="*">Any Metric (*)</option>
              {snapshot.metrics.map((m) => (
                <option key={m.metricId} value={m.name}>{m.name}</option>
              ))}
            </select>
            <select
              value={policyTrigger}
              onChange={(e) => setPolicyTrigger(e.target.value as RuntimePolicy['triggerState'])}
              className="bg-slate-950 border border-slate-800 rounded px-2 py-1.5 text-xs font-mono text-slate-200"
            >
              <option value="anomaly">On Critical Anomaly</option>
              <option value="warning">On Warning Drift</option>
              <option value="offline">On Worker Offline</option>
            </select>
            <select
              value={policyAction}
              onChange={(e) => setPolicyAction(e.target.value as RuntimePolicy['actionType'])}
              className="bg-slate-950 border border-slate-800 rounded px-2 py-1.5 text-xs font-mono text-slate-200"
            >
              <option value="webhook">Dispatch Webhook</option>
              <option value="ai_triage">Gemini AI Triage</option>
              <option value="pause_worker">Auto-Pause Worker</option>
              <option value="log_only">Log to Ledger Only</option>
            </select>
            <div className="flex gap-2">
              <input
                type="number"
                min={5}
                max={3600}
                value={policyCooldown}
                onChange={(e) => setPolicyCooldown(Number(e.target.value))}
                className="w-20 bg-slate-950 border border-slate-800 rounded px-2 py-1.5 text-xs font-mono text-slate-200"
                title="Cooldown seconds"
              />
              <button
                type="submit"
                className="flex-1 bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-mono font-bold text-xs rounded flex items-center justify-center gap-1 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" /> Add
              </button>
            </div>
          </form>

          <div className="space-y-2 max-h-[300px] overflow-y-auto pr-1">
            {policies.map((p) => (
              <div
                key={p.policyId}
                className={`p-3 rounded-lg border font-mono text-xs flex items-center justify-between gap-3 ${
                  p.enabled ? 'bg-[#05070a]/70 border-slate-800' : 'bg-[#05070a]/30 border-slate-900 opacity-60'
                }`}
              >
                <div className="min-w-0">
                  <div className="font-bold text-slate-200 truncate">{p.name}</div>
                  <div className="text-[10px] text-slate-400 mt-0.5">
                    {p.metricName} • {p.triggerState} → {p.actionType} • cd {p.cooldownSeconds}s • fired {p.triggerCount}x
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    onClick={() => onTogglePolicy(p.policyId)}
                    className={`px-2 py-1 rounded text-[10px] font-bold border cursor-pointer ${
                      p.enabled
                        ? 'bg-emerald-950/50 border-emerald-500/40 text-emerald-300'
                        : 'bg-slate-900 border-slate-700 text-slate-400'
                    }`}
                  >
                    {p.enabled ? 'ARMED' : 'OFF'}
                  </button>
                  <button
                    onClick={() => onDeletePolicy(p.policyId)}
                    className="p-1 text-slate-500 hover:text-red-400 cursor-pointer"
                    title="Delete policy"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Live Workers Registry */}
        <div className="lg:col-span-6 bg-[#0a0c14]/90 border border-cyan-500/20 rounded-xl p-5 space-y-4">
          <div className="flex items-center gap-2">
            <Cpu className="w-4 h-4 text-cyan-400" />
            <h3 className="text-sm font-mono font-bold uppercase tracking-wider text-cyan-300">
              Live Factory Worker Fleet ({workers.length})
            </h3>
          </div>

          <form onSubmit={handleAddWorker} className="grid grid-cols-1 sm:grid-cols-3 gap-2 bg-[#05070a]/70 p-3 rounded-lg border border-slate-900">
            <input
              type="text"
              value={workerName}
              onChange={(e) => setWorkerName(e.target.value)}
              placeholder="Worker name"
              className="bg-slate-950 border border-slate-800 rounded px-2.5 py-1.5 text-xs font-mono text-slate-200 focus:outline-none focus:border-cyan-500"
            />
            <select
              value={workerRole}
              onChange={(e) => setWorkerRole(e.target.value as WorkerRole)}
              className="bg-slate-950 border border-slate-800 rounded px-2 py-1.5 text-xs font-mono text-slate-200"
            >
              <option value="Orchestrator">Orchestrator</option>
              <option value="Execution">Execution</option>
              <option value="Validator">Validator</option>
              <option value="Renderer">Renderer</option>
              <option value="Publisher">Publisher</option>
            </select>
            <button
              type="submit"
              className="bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-mono font-bold text-xs rounded py-1.5 flex items-center justify-center gap-1 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" /> Register Worker
            </button>
          </form>

          <div className="space-y-2 max-h-[300px] overflow-y-auto pr-1">
            {workers.map((w) => (
              <div
                key={w.workerId}
                className={`p-3 rounded-lg border font-mono text-xs space-y-1.5 ${
                  w.status === 'offline'
                    ? 'bg-red-950/15 border-red-500/40'
                    : w.status === 'paused'
                    ? 'bg-amber-950/15 border-amber-500/35'
                    : 'bg-[#05070a]/70 border-slate-800'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <span className="font-bold text-slate-200">{w.name}</span>
                    <span className="text-[10px] text-slate-500 ml-2">{w.workerId} • {w.role}</span>
                  </div>
                  <span
                    className={`text-[10px] font-bold uppercase px-2 py-0.5 rounded border ${
                      w.status === 'active'
                        ? 'text-emerald-300 border-emerald-500/40 bg-emerald-950/40'
                        : w.status === 'paused'
                        ? 'text-amber-300 border-amber-500/40 bg-amber-950/40'
                        : w.status === 'offline'
                        ? 'text-red-300 border-red-500/40 bg-red-950/40'
                        : 'text-slate-400 border-slate-700 bg-slate-900'
                    }`}
                  >
                    {w.status}
                  </span>
                </div>
                <div className="text-[10px] text-slate-400 truncate">{w.currentTask}</div>
                <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] text-slate-500 pt-1 border-t border-slate-900">
                  <span>Heartbeats: {w.heartbeatCount} • Cost: ${w.costUsd.toFixed(2)}</span>
                  <div className="flex items-center gap-1.5">
                    <button
                      onClick={() => onSendHeartbeat(w.workerId)}
                      className="px-2 py-0.5 rounded border border-cyan-500/30 text-cyan-300 hover:bg-cyan-950/40 cursor-pointer"
                    >
                      Ping
                    </button>
                    <button
                      onClick={() => onSetWorkerStatus(w.workerId, w.status === 'paused' ? 'active' : 'paused')}
                      className="px-2 py-0.5 rounded border border-slate-700 text-slate-300 hover:border-slate-500 cursor-pointer"
                    >
                      {w.status === 'paused' ? 'Resume' : 'Pause'}
                    </button>
                    <button
                      onClick={() => onDeleteWorker(w.workerId)}
                      className="p-0.5 text-slate-500 hover:text-red-400 cursor-pointer"
                      title="Remove worker"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Autonomous Self-Healing Job Queue */}
      <div className="bg-[#0a0c14]/90 border border-cyan-500/20 rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Zap className="w-4 h-4 text-cyan-400" />
            <h3 className="text-sm font-mono font-bold uppercase tracking-wider text-cyan-300">
              Autonomous Job Queue (Queued: {stats.queuedJobs} • Running: {stats.runningJobs} • Dead-Letter: {stats.deadLetterJobs})
            </h3>
          </div>
          <button
            onClick={() => onClaimJob(workers.find((w) => w.status !== 'paused' && w.status !== 'offline')?.workerId || 'AGT-SCRIPT-01')}
            className="px-3 py-1.5 rounded border border-cyan-500/40 bg-cyan-950/30 hover:bg-cyan-950/60 text-cyan-300 text-xs font-mono font-bold cursor-pointer"
          >
            Claim Next Ready Job
          </button>
        </div>

        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (!jobTitle.trim()) return;
            await onEnqueueJob({
              title: jobTitle.trim(),
              taskType: jobType,
              priority: jobPriority,
              deferrable: jobDeferrable,
              maxAttempts: 3,
            });
            setJobTitle('');
          }}
          className="grid grid-cols-1 sm:grid-cols-12 gap-2 bg-[#05070a]/70 p-3 rounded-lg border border-slate-900 text-xs font-mono"
        >
          <input
            type="text"
            value={jobTitle}
            onChange={(e) => setJobTitle(e.target.value)}
            placeholder="Job title (e.g. Render Reel #482)"
            className="sm:col-span-5 bg-slate-950 border border-slate-800 rounded px-2.5 py-1.5 text-slate-200 focus:outline-none focus:border-cyan-500"
          />
          <select
            value={jobType}
            onChange={(e) => setJobType(e.target.value)}
            className="sm:col-span-2 bg-slate-950 border border-slate-800 rounded px-2 py-1.5 text-slate-200"
          >
            <option value="script_gen">script_gen</option>
            <option value="render_short">render_short</option>
            <option value="voice_tts">voice_tts</option>
            <option value="publish_social">publish_social</option>
          </select>
          <select
            value={jobPriority}
            onChange={(e) => setJobPriority(e.target.value as 'high' | 'normal' | 'low')}
            className="sm:col-span-2 bg-slate-950 border border-slate-800 rounded px-2 py-1.5 text-slate-200"
          >
            <option value="high">high</option>
            <option value="normal">normal</option>
            <option value="low">low</option>
          </select>
          <label className="sm:col-span-1 flex items-center justify-center gap-1 text-[10px] text-slate-400 cursor-pointer">
            <input type="checkbox" checked={jobDeferrable} onChange={(e) => setJobDeferrable(e.target.checked)} className="accent-cyan-400" />
            CALB
          </label>
          <button
            type="submit"
            className="sm:col-span-2 bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold rounded py-1.5 flex items-center justify-center gap-1 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" /> Enqueue
          </button>
        </form>

        <div className="space-y-2 max-h-[240px] overflow-y-auto pr-1">
          {jobs.length === 0 ? (
            <div className="text-center py-6 text-xs font-mono text-slate-500">
              No queued jobs yet. Enqueue a task above or push via <code className="text-cyan-400">POST /api/ingest/job</code>.
            </div>
          ) : (
            jobs.map((j) => (
              <div
                key={j.jobId}
                className="p-2.5 rounded-lg border border-slate-800 bg-[#05070a]/70 font-mono text-xs flex flex-wrap items-center justify-between gap-2"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-slate-200">{j.title}</span>
                    <span className="text-[10px] text-slate-500">{j.jobId} • {j.taskType} • {j.targetRegion}</span>
                  </div>
                  <div className="text-[10px] text-slate-400">
                    Attempts {j.attempts}/{j.maxAttempts}
                    {j.assignedWorkerId ? ` • Worker ${j.assignedWorkerId}` : ''}
                    {j.lastError ? ` • Err: ${j.lastError}` : ''}
                  </div>
                </div>
                <div className="flex items-center gap-1.5">
                  <span
                    className={`px-2 py-0.5 rounded border text-[9px] uppercase font-bold ${
                      j.status === 'completed'
                        ? 'border-emerald-500/40 bg-emerald-950/40 text-emerald-300'
                        : j.status === 'running'
                        ? 'border-cyan-500/40 bg-cyan-950/40 text-cyan-300'
                        : j.status === 'dead_letter'
                        ? 'border-red-500/40 bg-red-950/40 text-red-300'
                        : j.status === 'deferred'
                        ? 'border-amber-500/40 bg-amber-950/40 text-amber-300'
                        : 'border-slate-700 bg-slate-900 text-slate-300'
                    }`}
                  >
                    {j.status}
                  </span>
                  {j.status === 'running' && (
                    <>
                      <button onClick={() => onCompleteJob(j.jobId)} className="px-2 py-0.5 rounded border border-emerald-500/40 text-emerald-300 text-[10px] cursor-pointer">
                        Complete
                      </button>
                      <button onClick={() => onFailJob(j.jobId)} className="px-2 py-0.5 rounded border border-red-500/40 text-red-300 text-[10px] cursor-pointer">
                        Fail/Retry
                      </button>
                    </>
                  )}
                  {(j.status === 'dead_letter' || j.status === 'deferred') && (
                    <button onClick={() => onRequeueJob(j.jobId)} className="px-2 py-0.5 rounded border border-cyan-500/40 text-cyan-300 text-[10px] cursor-pointer">
                      Requeue
                    </button>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      </div>

      {/* Real External Factory Connection Snippets */}
      <div className="bg-[#0a0c14]/90 border border-cyan-500/20 rounded-xl p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Terminal className="w-4 h-4 text-cyan-400" />
            <h3 className="text-sm font-mono font-bold uppercase tracking-wider text-cyan-300">
              Connect External AI Factory Workers
            </h3>
          </div>
          <div className="flex items-center gap-1.5 text-xs font-mono">
            {(['curl', 'python', 'node'] as const).map((t) => (
              <button
                key={t}
                onClick={() => setSnippetTab(t)}
                className={`px-2.5 py-1 rounded border uppercase text-[10px] cursor-pointer ${
                  snippetTab === t
                    ? 'bg-cyan-950/50 border-cyan-500/50 text-cyan-300 font-bold'
                    : 'border-slate-800 text-slate-400'
                }`}
              >
                {t}
              </button>
            ))}
            <button
              onClick={handleCopy}
              className="px-2.5 py-1 rounded border border-slate-700 text-slate-300 hover:border-cyan-500/40 text-[10px] flex items-center gap-1 cursor-pointer ml-1"
            >
              {copiedSnippet ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
              {copiedSnippet ? 'Copied' : 'Copy'}
            </button>
          </div>
        </div>
        <pre className="bg-[#05070a] border border-slate-900 rounded-lg p-3 text-[11px] font-mono text-cyan-200 overflow-x-auto leading-relaxed">
          {snippets[snippetTab]}
        </pre>
      </div>
    </div>
  );
}

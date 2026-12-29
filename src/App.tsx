import React, { useEffect, useState, useCallback, useRef } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  auth,
  signInWithGoogle,
  signOutUser,
  loadCloudState,
  saveSettingsToCloud,
  saveContactToCloud,
  savePolicyToCloud,
  saveWorkerToCloud,
  saveLedgerEntryToCloud,
  saveIncidentToCloud,
} from './firebase';
import {
  AutonomyConfig,
  AutonomySnapshot,
  ChainVerificationReport,
  RuntimePolicy,
  WorkerRole,
} from './types';
import ErrorBoundary from './components/ErrorBoundary';
import AutonomyControlHub from './components/AutonomyControlHub';
import AnomalyDetector from './components/AnomalyDetector';
import AlertSystem from './components/AlertSystem';
import LedgerViewer from './components/LedgerViewer';
import CarbonController from './components/CarbonController';
import GridSimulator from './components/GridSimulator';
import { RuntimeEcosystemLanding } from './components/RuntimeEcosystemLanding';

function isLocalRuntimeOrigin(): boolean {
  if (typeof window === 'undefined') return false;
  const h = window.location.hostname;
  return h === 'localhost' || h === '127.0.0.1' || h === '::1';
}
import {
  Bot,
  Activity,
  Bell,
  Shield,
  Leaf,
  Layers,
  Cloud,
  LogIn,
  LogOut,
  CheckCircle2,
  AlertTriangle,
} from 'lucide-react';

type TabKey = 'autonomy' | 'anomaly' | 'alerts' | 'ledger' | 'carbon' | 'pathfinder';

function DashboardApp({ onBackToEcosystem }: { onBackToEcosystem?: () => void }) {
  const [activeTab, setActiveTab] = useState<TabKey>('autonomy');
  const [snapshot, setSnapshot] = useState<AutonomySnapshot | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [cloudStatus, setCloudStatus] = useState<string>('');
  const [connectionError, setConnectionError] = useState(false);
  const mountedRef = useRef(true);
  const inFlightRef = useRef(false);
  const abortRef = useRef<AbortController | null>(null);
  const pollTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const failureCountRef = useRef(0);
  const [designatedContact, setDesignatedContact] = useState<{
    name: string;
    contact: string;
    type: 'email' | 'sms' | 'slack';
  }>({
    name: 'Factory Operator',
    contact: 'shortformfactory.help@gmail.com',
    type: 'email',
  });

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (u) => {
      setUser(u);
      setAuthReady(true);
      if (u) {
        void (async () => {
          try {
            const saved = await loadCloudState(u.uid);
            if (saved.contact) {
              setDesignatedContact(saved.contact);
            }
            if ((saved.config || saved.policies.length > 0 || saved.workers.length > 0) && isLocalRuntimeOrigin()) {
              const res = await fetch('/api/autonomy/hydrate', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  config: saved.config,
                  policies: saved.policies,
                  workers: saved.workers,
                }),
              });
              if (res.ok) {
                const data = await res.json();
                setSnapshot(data.snapshot);
                setCloudStatus('Restored saved settings, policies & workers from cloud.');
                setTimeout(() => setCloudStatus(''), 3000);
              }
            }
          } catch (err) {
            console.warn('Cloud hydrate skipped:', err);
          }
        })();
      }
    });
    return unsub;
  }, []);

  const fetchSnapshot = useCallback(async () => {
    if (!isLocalRuntimeOrigin() || inFlightRef.current || !mountedRef.current) return;
    inFlightRef.current = true;
    const controller = new AbortController();
    abortRef.current = controller;
    let timedOut = false;
    const timeoutId = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, 8000);

    try {
      const res = await fetch('/api/autonomy/state', {
        signal: controller.signal,
        cache: 'no-store',
      });
      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }
      const data = (await res.json()) as AutonomySnapshot;
      if (mountedRef.current) {
        failureCountRef.current = 0;
        setConnectionError(false);
        setSnapshot(data);
      }
    } catch (err) {
      if (!mountedRef.current) return;
      if ((err as { name?: string })?.name === 'AbortError' && !timedOut) {
        return;
      }
      failureCountRef.current += 1;
      if (failureCountRef.current >= 3) {
        setConnectionError(true);
        if (failureCountRef.current === 3) {
          console.warn('Runtime state temporarily unreachable; retrying with backoff.');
        }
      }
    } finally {
      clearTimeout(timeoutId);
      if (abortRef.current === controller) {
        abortRef.current = null;
      }
      inFlightRef.current = false;
    }
  }, []);

  const scheduleNextPoll = useCallback(() => {
    if (pollTimerRef.current) {
      clearTimeout(pollTimerRef.current);
      pollTimerRef.current = null;
    }
    if (!mountedRef.current || document.visibilityState === 'hidden') return;
    const backoff =
      failureCountRef.current > 0
        ? Math.min(15000, Math.round(4000 * Math.pow(1.5, failureCountRef.current)))
        : 4000;
    pollTimerRef.current = setTimeout(() => {
      void fetchSnapshot().finally(() => {
        scheduleNextPoll();
      });
    }, backoff);
  }, [fetchSnapshot]);

  const handleRetryConnection = useCallback(() => {
    failureCountRef.current = 0;
    setConnectionError(false);
    void fetchSnapshot().finally(() => {
      scheduleNextPoll();
    });
  }, [fetchSnapshot, scheduleNextPoll]);

  useEffect(() => {
    if (!isLocalRuntimeOrigin()) return;
    mountedRef.current = true;
    void fetchSnapshot().finally(() => {
      scheduleNextPoll();
    });

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        void fetchSnapshot().finally(() => {
          scheduleNextPoll();
        });
      } else if (pollTimerRef.current) {
        clearTimeout(pollTimerRef.current);
        pollTimerRef.current = null;
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => {
      mountedRef.current = false;
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      if (pollTimerRef.current) {
        clearTimeout(pollTimerRef.current);
        pollTimerRef.current = null;
      }
      abortRef.current?.abort();
    };
  }, [fetchSnapshot, scheduleNextPoll]);

  const handleSignIn = async () => {
    try {
      const signed = await signInWithGoogle();
      setCloudStatus(`Signed in as ${signed.email}`);
      setTimeout(() => setCloudStatus(''), 3000);
    } catch (err: any) {
      setCloudStatus(err?.message || 'Sign-in cancelled.');
    }
  };

  const handleSyncToCloud = async () => {
    if (!user || !snapshot) return;
    setCloudStatus('Syncing snapshot to Firestore...');
    try {
      await Promise.all([
        saveSettingsToCloud(user.uid, snapshot.config),
        saveContactToCloud(user.uid, designatedContact),
        ...snapshot.policies.slice(0, 10).map((p) => savePolicyToCloud(user.uid, p)),
        ...snapshot.workers.slice(0, 10).map((w) => saveWorkerToCloud(user.uid, w)),
        ...snapshot.incidents.slice(0, 10).map((i) => saveIncidentToCloud(user.uid, i)),
        ...snapshot.ledger.slice(0, 10).map((l) => saveLedgerEntryToCloud(user.uid, l)),
      ]);
      setCloudStatus('Synced to Firestore.');
      setTimeout(() => setCloudStatus(''), 3000);
    } catch {
      setCloudStatus('Cloud sync failed. Check permissions.');
    }
  };

  const handleUpdateConfig = async (patch: Partial<AutonomyConfig>) => {
    const res = await fetch('/api/autonomy/config', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(patch),
    });
    if (res.ok) {
      const data = await res.json();
      setSnapshot(data.snapshot);
      if (user) {
        void saveSettingsToCloud(user.uid, data.snapshot.config);
      }
    }
  };

  const handleRunTick = async () => {
    const res = await fetch('/api/autonomy/tick', { method: 'POST' });
    if (res.ok) {
      setSnapshot(await res.json());
    }
  };

  const handleCreatePolicy = async (input: {
    name: string;
    metricName: string;
    triggerState: RuntimePolicy['triggerState'];
    actionType: RuntimePolicy['actionType'];
    targetWorkerId?: string;
    cooldownSeconds: number;
  }) => {
    const res = await fetch('/api/autonomy/policies', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    });
    if (res.ok) {
      const data = await res.json();
      setSnapshot(data.snapshot);
      if (user && data.policy) {
        void savePolicyToCloud(user.uid, data.policy);
      }
    }
  };

  const handleTogglePolicy = async (policyId: string) => {
    const res = await fetch(`/api/autonomy/policies/${encodeURIComponent(policyId)}/toggle`, {
      method: 'POST',
    });
    if (res.ok) {
      const data = await res.json();
      setSnapshot(data.snapshot);
      if (user && data.policy) {
        void savePolicyToCloud(user.uid, data.policy);
      }
    }
  };

  const handleDeletePolicy = async (policyId: string) => {
    const res = await fetch(`/api/autonomy/policies/${encodeURIComponent(policyId)}`, {
      method: 'DELETE',
    });
    if (res.ok) {
      const data = await res.json();
      setSnapshot(data.snapshot);
    }
  };

  const handleRegisterWorker = async (input: { workerId: string; name: string; role: WorkerRole }) => {
    const res = await fetch('/api/autonomy/workers', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    });
    if (res.ok) {
      const data = await res.json();
      setSnapshot(data.snapshot);
      if (user && data.worker) {
        void saveWorkerToCloud(user.uid, data.worker);
      }
    }
  };

  const handleSetWorkerStatus = async (workerId: string, status: 'active' | 'paused' | 'idle') => {
    const res = await fetch(`/api/autonomy/workers/${encodeURIComponent(workerId)}/status`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status, clearAutoPause: status === 'active' }),
    });
    if (res.ok) {
      const data = await res.json();
      setSnapshot(data.snapshot);
      if (user && data.worker) {
        void saveWorkerToCloud(user.uid, data.worker);
      }
    }
  };

  const handleDeleteWorker = async (workerId: string) => {
    const res = await fetch(`/api/autonomy/workers/${encodeURIComponent(workerId)}`, {
      method: 'DELETE',
    });
    if (res.ok) {
      const data = await res.json();
      setSnapshot(data.snapshot);
    }
  };

  const handleSendHeartbeat = async (workerId: string) => {
    const res = await fetch('/api/ingest/heartbeat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        workerId,
        status: 'active',
        currentTask: 'Heartbeat ping verified',
      }),
    });
    if (res.ok) {
      await fetchSnapshot();
    }
  };

  const handleRunSelfTest = async (metricName: string, value: number) => {
    const res = await fetch('/api/autonomy/self-test', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ metricName, value }),
    });
    if (res.ok) {
      const data = await res.json();
      setSnapshot(data.snapshot);
      if (user && data.incident) {
        void saveIncidentToCloud(user.uid, data.incident);
      }
    }
  };

  const handlePushSample = async (metricName: string, value: number) => {
    const res = await fetch('/api/ingest/telemetry', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ metricName, value, workerId: 'SYS-UI' }),
    });
    if (res.ok) {
      await fetchSnapshot();
    }
  };

  const handleSetAlpha = async (metricId: string, alpha: number) => {
    const res = await fetch(`/api/autonomy/metrics/${encodeURIComponent(metricId)}/alpha`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ alpha }),
    });
    if (res.ok) {
      const data = await res.json();
      setSnapshot(data.snapshot);
    }
  };

  const handleResolveIncident = async (incidentId: string) => {
    const res = await fetch(`/api/autonomy/incidents/${encodeURIComponent(incidentId)}/resolve`, {
      method: 'POST',
    });
    if (res.ok) {
      const data = await res.json();
      setSnapshot(data.snapshot);
      if (user && data.incident) {
        void saveIncidentToCloud(user.uid, data.incident);
      }
    }
  };

  const handleVerifyChain = async (): Promise<ChainVerificationReport> => {
    const res = await fetch('/api/ledger/verify', { method: 'POST' });
    return (await res.json()) as ChainVerificationReport;
  };

  const handleRunAudit = async (prompt: string) => {
    const res = await fetch('/api/analyze-ledger', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ prompt }),
    });
    const data = await res.json();
    if (res.ok && data.text) {
      if (data.snapshot) setSnapshot(data.snapshot);
      return { ok: true, text: data.text as string };
    }
    return { ok: false, error: (data.error as string) || 'Audit failed.' };
  };

  const handleDispatchTestAlert = async (metricName: string, value: number) => {
    if (!snapshot) return;
    const res = await fetch('/api/trigger-alert', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        url: snapshot.config.webhookUrl,
        payload: {
          event: 'veklom.manual.test',
          metricName,
          value,
          timestamp: new Date().toISOString(),
        },
      }),
    });
    if (res.ok) {
      const data = await res.json();
      if (data.snapshot) setSnapshot(data.snapshot);
    }
  };

  const handleLogEvent = async (
    eventType: 'IDENTITY' | 'AUTHORITY' | 'EXECUTION' | 'PROOF',
    action: string,
    memo: string
  ) => {
    const res = await fetch('/api/ledger/append', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ eventType, action, memo, agentId: 'SYS-SANDBOX' }),
    });
    if (res.ok) {
      const data = await res.json();
      setSnapshot(data.snapshot);
    }
  };

  const handleSaveContact = async (c: { name: string; contact: string; type: 'email' | 'sms' | 'slack' }) => {
    setDesignatedContact(c);
    if (user) {
      await saveContactToCloud(user.uid, c);
    }
  };

  const handleEnqueueJob = async (input: {
    title: string;
    taskType: string;
    priority: 'high' | 'normal' | 'low';
    deferrable: boolean;
    maxAttempts: number;
  }) => {
    const res = await fetch('/api/jobs', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    });
    if (res.ok) {
      const data = await res.json();
      setSnapshot(data.snapshot);
    }
  };

  const handleClaimJob = async (workerId: string) => {
    const res = await fetch('/api/jobs/claim', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ workerId }),
    });
    if (res.ok) {
      const data = await res.json();
      setSnapshot(data.snapshot);
    }
  };

  const handleCompleteJob = async (jobId: string) => {
    const res = await fetch(`/api/jobs/${encodeURIComponent(jobId)}/complete`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ resultSummary: 'Completed via control plane.' }),
    });
    if (res.ok) {
      const data = await res.json();
      setSnapshot(data.snapshot);
    }
  };

  const handleFailJob = async (jobId: string) => {
    const res = await fetch(`/api/jobs/${encodeURIComponent(jobId)}/fail`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ error: 'Operator-triggered job failure' }),
    });
    if (res.ok) {
      const data = await res.json();
      setSnapshot(data.snapshot);
    }
  };

  const handleRequeueJob = async (jobId: string) => {
    const res = await fetch(`/api/jobs/${encodeURIComponent(jobId)}/requeue`, {
      method: 'POST',
    });
    if (res.ok) {
      const data = await res.json();
      setSnapshot(data.snapshot);
    }
  };

  const tabs: Array<{ id: TabKey; label: string; icon: React.ReactNode }> = [
    { id: 'autonomy', label: 'Autonomous Hub', icon: <Bot className="w-4 h-4" /> },
    { id: 'anomaly', label: 'KPI & F-Test Monitor', icon: <Activity className="w-4 h-4" /> },
    { id: 'alerts', label: 'Webhooks & Alerts', icon: <Bell className="w-4 h-4" /> },
    { id: 'ledger', label: 'SHA-256 Ledger & AI Audit', icon: <Shield className="w-4 h-4" /> },
    { id: 'carbon', label: 'CALB Scheduler', icon: <Leaf className="w-4 h-4" /> },
    { id: 'pathfinder', label: 'Routing Sandbox', icon: <Layers className="w-4 h-4" /> },
  ];

  return (
    <div className="min-h-screen bg-[#05070a] text-slate-300 flex flex-col justify-between font-sans antialiased">
      {/* Header */}
      <header className="border-b border-cyan-500/20 bg-[#0a0c14] sticky top-0 z-40">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-3.5 flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="flex items-center gap-3.5">
            {onBackToEcosystem && (
              <button
                type="button"
                onClick={onBackToEcosystem}
                className="px-2.5 py-1.5 rounded border border-cyan-500/30 bg-cyan-950/30 hover:border-cyan-400 text-cyan-300 text-xs font-mono cursor-pointer"
              >
                ← Ecosystem
              </button>
            )}
            <div className="w-9 h-9 border border-cyan-400 flex items-center justify-center rotate-45 bg-cyan-950/40 shrink-0">
              <span className="-rotate-45 text-[10px] font-bold text-cyan-300 font-mono">OS</span>
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-lg font-black tracking-tight text-white uppercase">VEKLOM</h1>
                <span className="text-[10px] font-mono bg-cyan-950 text-cyan-300 font-bold px-1.5 py-0.5 rounded border border-cyan-500/30">
                  AUTONOMOUS RUNTIME
                </span>
              </div>
              <p className="text-[10px] uppercase tracking-[0.18em] text-cyan-500 font-mono mt-0.5">
                Server Watchdog • Exact F-Tests • SHA-256 Ledger
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 font-mono text-[11px]">
            {snapshot && (
              <div className="flex items-center gap-4 bg-[#0d1117] border border-cyan-500/15 rounded-lg px-3 py-2">
                <span className="flex items-center gap-1.5 text-emerald-300 font-bold">
                  <span className={`w-2 h-2 rounded-full ${snapshot.running && snapshot.config.autonomyEnabled ? 'bg-emerald-400' : 'bg-amber-400'}`} />
                  {snapshot.config.autonomyMode.replace('_', ' ').toUpperCase()}
                </span>
                <span className="border-l border-slate-800 pl-3 text-slate-300 flex items-center gap-1">
                  {snapshot.stats.ledgerValid ? (
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                  ) : (
                    <AlertTriangle className="w-3.5 h-3.5 text-red-400" />
                  )}
                  #{snapshot.stats.ledgerLength}
                </span>
              </div>
            )}

            {authReady && (
              user ? (
                <div className="flex items-center gap-2">
                  <button
                    onClick={handleSyncToCloud}
                    className="px-2.5 py-1.5 rounded border border-cyan-500/40 bg-cyan-950/30 hover:bg-cyan-950/60 text-cyan-300 flex items-center gap-1.5 cursor-pointer"
                  >
                    <Cloud className="w-3.5 h-3.5" /> Sync Cloud
                  </button>
                  <button
                    onClick={() => void signOutUser()}
                    className="px-2.5 py-1.5 rounded border border-slate-800 text-slate-400 hover:text-slate-200 flex items-center gap-1 cursor-pointer"
                    title={user.email || 'Sign out'}
                  >
                    <LogOut className="w-3.5 h-3.5" />
                  </button>
                </div>
              ) : (
                <button
                  onClick={handleSignIn}
                  className="px-3 py-1.5 rounded border border-cyan-500/40 bg-cyan-950/30 hover:bg-cyan-950/60 text-cyan-300 flex items-center gap-1.5 cursor-pointer"
                >
                  <LogIn className="w-3.5 h-3.5" /> Sign In for Cloud Sync
                </button>
              )
            )}
          </div>
        </div>
        {cloudStatus && (
          <div className="bg-cyan-950/40 border-t border-cyan-500/20 text-center text-[11px] font-mono text-cyan-200 py-1">
            {cloudStatus}
          </div>
        )}
        {connectionError && snapshot && (
          <div className="bg-amber-950/40 border-t border-amber-500/30 text-center text-[11px] font-mono text-amber-200 py-1.5 px-4 flex items-center justify-center gap-3">
            <span>Connection to autonomous runtime interrupted. Retrying automatically...</span>
            <button
              onClick={handleRetryConnection}
              className="px-2 py-0.5 rounded border border-amber-400/50 bg-amber-900/40 hover:bg-amber-900/70 text-amber-100 cursor-pointer"
            >
              Retry Now
            </button>
          </div>
        )}
      </header>

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-5">
        {/* Navigation */}
        <nav className="flex overflow-x-auto bg-[#0a0c14] p-1.5 rounded-xl border border-cyan-500/20 gap-1.5">
          {tabs.map((tab) => (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={`flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-mono font-semibold uppercase whitespace-nowrap cursor-pointer border transition-all ${
                activeTab === tab.id
                  ? 'bg-[#0d1117] text-cyan-300 border-cyan-500/40 font-bold'
                  : 'text-slate-400 border-transparent hover:text-cyan-200'
              }`}
            >
              {tab.icon} {tab.label}
            </button>
          ))}
        </nav>

        {!snapshot ? (
          <div className="bg-[#0a0c14] border border-cyan-500/20 rounded-xl p-12 text-center font-mono text-xs text-slate-400 space-y-4">
            <p>
              {connectionError
                ? 'Unable to reach the Veklom autonomous runtime right now. Retrying automatically...'
                : 'Connecting to Veklom autonomous runtime...'}
            </p>
            {connectionError && (
              <button
                onClick={handleRetryConnection}
                className="px-4 py-2 rounded-lg border border-cyan-500/40 bg-cyan-950/30 hover:bg-cyan-950/60 text-cyan-300 cursor-pointer"
              >
                Retry Connection
              </button>
            )}
          </div>
        ) : (
          <>
            {activeTab === 'autonomy' && (
              <AutonomyControlHub
                snapshot={snapshot}
                onUpdateConfig={handleUpdateConfig}
                onRefresh={fetchSnapshot}
                onCreatePolicy={handleCreatePolicy}
                onTogglePolicy={handleTogglePolicy}
                onDeletePolicy={handleDeletePolicy}
                onRegisterWorker={handleRegisterWorker}
                onSetWorkerStatus={handleSetWorkerStatus}
                onDeleteWorker={handleDeleteWorker}
                onSendHeartbeat={handleSendHeartbeat}
                onRunSelfTest={handleRunSelfTest}
                onRunTick={handleRunTick}
                onEnqueueJob={handleEnqueueJob}
                onClaimJob={handleClaimJob}
                onCompleteJob={handleCompleteJob}
                onFailJob={handleFailJob}
                onRequeueJob={handleRequeueJob}
              />
            )}
            {activeTab === 'anomaly' && (
              <AnomalyDetector
                metrics={snapshot.metrics}
                incidents={snapshot.incidents}
                onSetAlpha={handleSetAlpha}
                onPushSample={handlePushSample}
                onResolveIncident={handleResolveIncident}
              />
            )}
            {activeTab === 'alerts' && (
              <AlertSystem
                webhookUrl={snapshot.config.webhookUrl}
                onSaveWebhookUrl={(url) => handleUpdateConfig({ webhookUrl: url })}
                webhookLogs={snapshot.webhookLogs}
                designatedContact={designatedContact}
                onSaveContact={handleSaveContact}
                onDispatchTestAlert={handleDispatchTestAlert}
              />
            )}
            {activeTab === 'ledger' && (
              <LedgerViewer
                ledger={snapshot.ledger}
                geminiConfigured={snapshot.geminiConfigured}
                onVerifyChain={handleVerifyChain}
                onRunAudit={handleRunAudit}
              />
            )}
            {activeTab === 'carbon' && (
              <CarbonController
                regions={snapshot.carbonRegions}
                electricityMapsConfigured={snapshot.electricityMapsConfigured}
                calbEnabled={snapshot.config.calbEnabled}
                deferrableEnabled={snapshot.config.deferrableEnabled}
                onToggleCalb={(next) => handleUpdateConfig({ calbEnabled: next })}
                onToggleDeferrable={(next) => handleUpdateConfig({ deferrableEnabled: next })}
              />
            )}
            {activeTab === 'pathfinder' && (
              <GridSimulator workers={snapshot.workers} onLogEvent={handleLogEvent} />
            )}
          </>
        )}
      </main>

      <footer className="border-t border-slate-900 bg-[#0a0c14] py-3.5 mt-6">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-col sm:flex-row items-center justify-between gap-2 text-[11px] font-mono text-slate-500">
          <span>Veklom Autonomous Control Plane • Continuous Server Watchdog</span>
          <span className="text-cyan-400">Ingest → Exact F-Test → Policy → SHA-256 Proof</span>
        </div>
      </footer>
    </div>
  );
}

export default function App() {
  const [showConsole, setShowConsole] = useState(false);
  return (
    <ErrorBoundary>
      {showConsole ? (
        <DashboardApp onBackToEcosystem={() => setShowConsole(false)} />
      ) : (
        <RuntimeEcosystemLanding onOpenConsole={() => setShowConsole(true)} />
      )}
    </ErrorBoundary>
  );
}

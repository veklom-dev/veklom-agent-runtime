import crypto from 'crypto';
import { GoogleGenAI } from '@google/genai';
import {
  ChainedLedgerRecord,
  computeLedgerEntryHash,
  verifyLedgerChain,
} from './ledgerCrypto';
import {
  fDistributionCriticalValue,
  runExactFTest,
} from './stats';
import {
  clampString,
  sanitizeId,
  validateOutboundWebhookUrl,
} from './security';

export type AutonomyMode = 'monitor' | 'auto_remediate' | 'full_autonomous';
export type WorkerRole = 'Orchestrator' | 'Execution' | 'Validator' | 'Renderer' | 'Publisher';
export type WorkerStatus = 'idle' | 'active' | 'paused' | 'warning' | 'offline';
export type MetricCategory = 'reliability' | 'latency' | 'cost' | 'quality' | 'system';

export interface RuntimeWorker {
  workerId: string;
  name: string;
  role: WorkerRole;
  status: WorkerStatus;
  currentTask: string;
  progress: number;
  energyUsedMj: number;
  costUsd: number;
  lastHeartbeatIso: string;
  heartbeatCount: number;
  pausedByAutonomy: boolean;
}

export interface RuntimeMetric {
  metricId: string;
  name: string;
  unit: string;
  category: MetricCategory;
  baselineVariance: number;
  currentValue: number;
  history: number[];
  alpha: number;
  state: 'healthy' | 'warning' | 'anomaly';
  fStat: number;
  fCritical: number;
  pValue: number;
  df1: number;
  df2: number;
  lastUpdated: string;
  source: 'ingested' | 'awaiting_data' | 'self_test';
  consecutiveHealthyTicks: number;
}

export interface RuntimePolicy {
  policyId: string;
  name: string;
  metricName: string; // '*' matches all metrics, or exact name
  triggerState: 'warning' | 'anomaly' | 'offline';
  actionType: 'webhook' | 'pause_worker' | 'ai_triage' | 'log_only';
  targetWorkerId?: string;
  cooldownSeconds: number;
  enabled: boolean;
  lastTriggeredAt?: string;
  triggerCount: number;
}

export interface RuntimeIncident {
  incidentId: string;
  timestamp: string;
  updatedAt: string;
  metricName: string;
  severity: 'warning' | 'critical';
  status: 'open' | 'triaged' | 'mitigated' | 'resolved';
  fStat: number;
  fCritical: number;
  pValue: number;
  description: string;
  aiDiagnosis?: string;
  autoActionTaken?: string;
}

export interface WebhookHitLog {
  id: string;
  timestamp: string;
  source: 'outbound';
  targetUrl: string;
  status: 'delivered' | 'failed';
  statusCode?: number;
  attempts: number;
  error?: string;
  payload: Record<string, unknown>;
}

export interface CarbonRegionReading {
  zone: string;
  name: string;
  carbon: number;
  costPerHr: number;
  status: string;
  source: 'electricity_maps_live' | 'unavailable';
  updatedAt: string;
}

export interface AutonomyConfig {
  autonomyEnabled: boolean;
  autonomyMode: AutonomyMode;
  heartbeatIntervalSec: number;
  webhookUrl: string;
  calbEnabled: boolean;
  deferrableEnabled: boolean;
  workerStaleSec: number;
  workerOfflineSec: number;
}

export type JobStatus = 'queued' | 'deferred' | 'running' | 'completed' | 'failed' | 'dead_letter';

export interface FactoryJob {
  jobId: string;
  title: string;
  taskType: string;
  priority: 'high' | 'normal' | 'low';
  deferrable: boolean;
  status: JobStatus;
  attempts: number;
  maxAttempts: number;
  assignedWorkerId?: string;
  targetRegion: string;
  payload: Record<string, unknown>;
  lastError?: string;
  nextRunAt: string;
  leaseExpiresAt?: string;
  createdAt: string;
  updatedAt: string;
  completedAt?: string;
}

export interface AutonomySnapshot {
  running: boolean;
  cycleCount: number;
  startedAt: string;
  lastCycleAt: string;
  geminiConfigured: boolean;
  factoryKeyConfigured: boolean;
  electricityMapsConfigured: boolean;
  config: AutonomyConfig;
  workers: RuntimeWorker[];
  metrics: RuntimeMetric[];
  policies: RuntimePolicy[];
  incidents: RuntimeIncident[];
  jobs: FactoryJob[];
  ledger: ChainedLedgerRecord[];
  webhookLogs: WebhookHitLog[];
  carbonRegions: CarbonRegionReading[];
  stats: {
    activeWorkers: number;
    openIncidents: number;
    totalAutoActions: number;
    queuedJobs: number;
    runningJobs: number;
    deadLetterJobs: number;
    ledgerValid: boolean;
    ledgerLength: number;
  };
}

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'veklom-agent-authority-runtime',
      },
    },
  });
}

const CARBON_ZONES: Array<{ zone: string; name: string; costPerHr: number }> = [
  { zone: 'CA-QC', name: 'ca-central-1 (Quebec Hydro)', costPerHr: 0.12 },
  { zone: 'IE', name: 'eu-west-1 (Ireland)', costPerHr: 0.24 },
  { zone: 'US-MIDA-PJM', name: 'us-east-1 (N. Virginia)', costPerHr: 0.09 },
];

export class AutonomyEngine {
  private config: AutonomyConfig;
  private workers: RuntimeWorker[] = [];
  private metrics: RuntimeMetric[] = [];
  private policies: RuntimePolicy[] = [];
  private incidents: RuntimeIncident[] = [];
  private jobs: FactoryJob[] = [];
  private ledger: ChainedLedgerRecord[] = [];
  private webhookLogs: WebhookHitLog[] = [];
  private carbonRegions: CarbonRegionReading[] = [];
  private completedCount = 0;
  private failedCount = 0;

  private cycleCount = 0;
  private totalAutoActions = 0;
  private startedAt = new Date().toISOString();
  private lastCycleAt = new Date().toISOString();
  private timer: NodeJS.Timeout | null = null;
  private lastCarbonFetchAt = 0;
  private isTickRunning = false;

  constructor() {
    this.config = {
      autonomyEnabled: true,
      autonomyMode: 'full_autonomous',
      heartbeatIntervalSec: 10,
      webhookUrl: '',
      calbEnabled: true,
      deferrableEnabled: true,
      workerStaleSec: 90,
      workerOfflineSec: 180,
    };

    const now = new Date().toISOString();

    // Initialize real KPI metric slots awaiting ingested telemetry (zero fabricated history)
    this.metrics = [
      {
        metricId: 'MET-FAIL',
        name: 'Job Failure Rate',
        unit: '%',
        category: 'reliability',
        baselineVariance: 0.85,
        currentValue: 0,
        history: [],
        alpha: 0.05,
        state: 'healthy',
        fStat: 0,
        fCritical: fDistributionCriticalValue(0.05, 1, 19),
        pValue: 1,
        df1: 1,
        df2: 19,
        lastUpdated: now,
        source: 'awaiting_data',
        consecutiveHealthyTicks: 0,
      },
      {
        metricId: 'MET-LAT',
        name: 'Pipeline Render Latency',
        unit: 'ms',
        category: 'latency',
        baselineVariance: 240.0,
        currentValue: 0,
        history: [],
        alpha: 0.05,
        state: 'healthy',
        fStat: 0,
        fCritical: fDistributionCriticalValue(0.05, 1, 19),
        pValue: 1,
        df1: 1,
        df2: 19,
        lastUpdated: now,
        source: 'awaiting_data',
        consecutiveHealthyTicks: 0,
      },
      {
        metricId: 'MET-COST',
        name: 'Token Cost per Output',
        unit: '¢',
        category: 'cost',
        baselineVariance: 0.45,
        currentValue: 0,
        history: [],
        alpha: 0.05,
        state: 'healthy',
        fStat: 0,
        fCritical: fDistributionCriticalValue(0.05, 1, 19),
        pValue: 1,
        df1: 1,
        df2: 19,
        lastUpdated: now,
        source: 'awaiting_data',
        consecutiveHealthyTicks: 0,
      },
      {
        metricId: 'MET-QUEUE',
        name: 'Queue Depth',
        unit: 'jobs',
        category: 'system',
        baselineVariance: 4.2,
        currentValue: 0,
        history: [],
        alpha: 0.05,
        state: 'healthy',
        fStat: 0,
        fCritical: fDistributionCriticalValue(0.05, 1, 19),
        pValue: 1,
        df1: 1,
        df2: 19,
        lastUpdated: now,
        source: 'awaiting_data',
        consecutiveHealthyTicks: 0,
      },
    ];

    // Recompute exact initial F-test statistics
    for (const m of this.metrics) {
      this.evaluateMetric(m);
    }

    // Default autonomous remediation policies
    this.policies = [
      {
        policyId: 'POL-ANOM-WEBHOOK',
        name: 'Dispatch Webhook on Critical Anomaly',
        metricName: '*',
        triggerState: 'anomaly',
        actionType: 'webhook',
        cooldownSeconds: 30,
        enabled: true,
        triggerCount: 0,
      },
      {
        policyId: 'POL-ANOM-AI',
        name: 'Autonomous Gemini Root-Cause Triage',
        metricName: '*',
        triggerState: 'anomaly',
        actionType: 'ai_triage',
        cooldownSeconds: 45,
        enabled: true,
        triggerCount: 0,
      },
      {
        policyId: 'POL-COST-PAUSE',
        name: 'Auto-Pause Worker on Cost Spike',
        metricName: 'Token Cost per Output',
        triggerState: 'anomaly',
        actionType: 'pause_worker',
        cooldownSeconds: 60,
        enabled: true,
        triggerCount: 0,
      },
      {
        policyId: 'POL-OFFLINE-ALERT',
        name: 'Alert on Offline Worker Heartbeat',
        metricName: '*',
        triggerState: 'offline',
        actionType: 'webhook',
        cooldownSeconds: 60,
        enabled: true,
        triggerCount: 0,
      },
    ];

    // Initial carbon table (honestly unavailable until live Electricity Maps API key is configured)
    this.carbonRegions = CARBON_ZONES.map((z) => ({
      ...z,
      carbon: -1,
      status: 'Sensor Unavailable (Configure ELECTRICITY_MAPS_API_KEY)',
      source: 'unavailable',
      updatedAt: now,
    }));

    // Genesis hash-chained ledger entries
    this.appendLedger('IDENTITY', 'SYS-BOOT', 'Initialized Veklom Autonomous Runtime', 'Server-side watchdog, exact F-test engine, and SHA-256 hash-chained audit ledger online.');
    this.appendLedger('AUTHORITY', 'SYS-POLICY', 'Loaded autonomous remediation policies', `${this.policies.length} rules armed in ${this.config.autonomyMode.toUpperCase()} mode.`);

    // Register initial ready-to-connect factory worker slots (marked idle until heartbeats arrive)
    this.workers = [
      {
        workerId: 'AGT-SCRIPT-01',
        name: 'Script-Gen-01',
        role: 'Execution',
        status: 'idle',
        currentTask: 'Awaiting first heartbeat via /api/ingest/heartbeat',
        progress: 0,
        energyUsedMj: 0,
        costUsd: 0,
        lastHeartbeatIso: now,
        heartbeatCount: 0,
        pausedByAutonomy: false,
      },
      {
        workerId: 'AGT-RENDER-02',
        name: 'Video-Render-02',
        role: 'Renderer',
        status: 'idle',
        currentTask: 'Awaiting first heartbeat via /api/ingest/heartbeat',
        progress: 0,
        energyUsedMj: 0,
        costUsd: 0,
        lastHeartbeatIso: now,
        heartbeatCount: 0,
        pausedByAutonomy: false,
      },
      {
        workerId: 'AGT-PUB-03',
        name: 'Publisher-03',
        role: 'Publisher',
        status: 'idle',
        currentTask: 'Awaiting first heartbeat via /api/ingest/heartbeat',
        progress: 0,
        energyUsedMj: 0,
        costUsd: 0,
        lastHeartbeatIso: now,
        heartbeatCount: 0,
        pausedByAutonomy: false,
      },
    ];
  }

  public start(): void {
    this.stop();
    const intervalMs = Math.max(5000, this.config.heartbeatIntervalSec * 1000);
    this.timer = setInterval(() => {
      if (this.config.autonomyEnabled) {
        void this.runCycle();
      }
    }, intervalMs);
    void this.refreshCarbonIfConfigured();
  }

  public stop(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  public appendLedger(
    eventType: ChainedLedgerRecord['eventType'],
    agentId: string,
    action: string,
    memo: string
  ): ChainedLedgerRecord {
    const latest = this.ledger[0];
    const sequence = latest ? latest.sequence + 1 : 1;
    const prevHash = latest ? latest.entryHash : 'GENESIS';
    const timestamp = new Date().toISOString();
    const safeAgent = clampString(agentId, 64, 'SYS-000');
    const safeAction = clampString(action, 200, 'System event');
    const safeMemo = clampString(memo, 1000, '');

    const entryHash = computeLedgerEntryHash({
      sequence,
      timestamp,
      eventType,
      agentId: safeAgent,
      action: safeAction,
      memo: safeMemo,
      prevHash,
    });

    const record: ChainedLedgerRecord = {
      id: `LED-${sequence}-${entryHash.slice(0, 8)}`,
      sequence,
      timestamp,
      eventType,
      agentId: safeAgent,
      action: safeAction,
      memo: safeMemo,
      prevHash,
      entryHash,
      verified: true,
    };

    this.ledger = [record, ...this.ledger].slice(0, 200);
    return record;
  }

  private evaluateMetric(metric: RuntimeMetric): { oldState: RuntimeMetric['state']; newState: RuntimeMetric['state'] } {
    const oldState = metric.state;
    const res = runExactFTest(metric.history, metric.baselineVariance, metric.alpha, metric.df2);
    metric.fStat = res.fStat;
    metric.fCritical = res.fCritical;
    metric.pValue = res.pValue;
    metric.df1 = res.df1;
    metric.state = res.state;
    return { oldState, newState: res.state };
  }

  public async ingestTelemetry(input: {
    metricId?: string;
    metricName?: string;
    value: number;
    unit?: string;
    category?: MetricCategory;
    workerId?: string;
    source?: 'ingested' | 'self_test';
  }): Promise<{ metric: RuntimeMetric; stateChanged: boolean; incident?: RuntimeIncident }> {
    const val = Number(input.value);
    if (!Number.isFinite(val)) {
      throw new Error('Telemetry value must be a finite number.');
    }

    const now = new Date().toISOString();
    let metric = this.metrics.find(
      (m) =>
        (input.metricId && m.metricId === input.metricId) ||
        (input.metricName && m.name.toLowerCase() === input.metricName.toLowerCase())
    );

    if (!metric) {
      const name = clampString(input.metricName || input.metricId || 'Custom KPI', 100, 'Custom KPI');
      const metricId = sanitizeId(input.metricId || name.toUpperCase().replace(/\s+/g, '_'), 'MET');
      metric = {
        metricId,
        name,
        unit: clampString(input.unit || 'units', 24, 'units'),
        category: input.category || 'system',
        baselineVariance: Math.max(0.5, Math.abs(val) * 0.08),
        currentValue: val,
        history: [val],
        alpha: 0.05,
        state: 'healthy',
        fStat: 0,
        fCritical: fDistributionCriticalValue(0.05, 1, 19),
        pValue: 1,
        df1: 1,
        df2: 19,
        lastUpdated: now,
        source: input.source || 'ingested',
        consecutiveHealthyTicks: 0,
      };
      this.metrics.push(metric);
    }

    metric.currentValue = Number(val.toFixed(3));
    metric.history = [...metric.history, val].slice(-12);
    metric.lastUpdated = now;
    metric.source = input.source || 'ingested';

    const { oldState, newState } = this.evaluateMetric(metric);
    const stateChanged = oldState !== newState;

    // Gentle adaptive baseline update only while healthy and receiving real data
    if (newState === 'healthy' && metric.history.length >= 6) {
      const res = runExactFTest(metric.history, metric.baselineVariance, metric.alpha, metric.df2);
      if (res.variance > 0) {
        metric.baselineVariance = Number((metric.baselineVariance * 0.96 + res.variance * 0.04).toFixed(4));
      }
      metric.consecutiveHealthyTicks += 1;
    } else {
      metric.consecutiveHealthyTicks = 0;
    }

    let createdIncident: RuntimeIncident | undefined;
    if (newState === 'anomaly' || (stateChanged && newState === 'warning')) {
      createdIncident = await this.handleTrigger(metric.name, newState, {
        fStat: metric.fStat,
        fCritical: metric.fCritical,
        pValue: metric.pValue,
        value: metric.currentValue,
        unit: metric.unit,
        workerId: input.workerId,
      });
    } else if (newState === 'healthy' && metric.consecutiveHealthyTicks >= 2) {
      this.autoResolveIncidents(metric.name);
    }

    return { metric, stateChanged, incident: createdIncident };
  }

  public ingestHeartbeat(input: {
    workerId: string;
    name?: string;
    role?: WorkerRole;
    status?: WorkerStatus;
    currentTask?: string;
    progress?: number;
    energyUsedMj?: number;
    costUsd?: number;
  }): RuntimeWorker {
    const now = new Date().toISOString();
    const id = sanitizeId(input.workerId, 'AGT');
    let worker = this.workers.find((w) => w.workerId === id);

    if (!worker) {
      worker = {
        workerId: id,
        name: clampString(input.name || id, 100, id),
        role: input.role || 'Execution',
        status: input.status || 'active',
        currentTask: clampString(input.currentTask || 'Processing pipeline task', 240),
        progress: Math.max(0, Math.min(100, Number(input.progress ?? 0))),
        energyUsedMj: Math.max(0, Number(input.energyUsedMj ?? 0)),
        costUsd: Math.max(0, Number(input.costUsd ?? 0)),
        lastHeartbeatIso: now,
        heartbeatCount: 1,
        pausedByAutonomy: false,
      };
      this.workers.unshift(worker);
      this.appendLedger('IDENTITY', worker.workerId, `Registered live worker: ${worker.name}`, `Role: ${worker.role}. Initial task: ${worker.currentTask}`);
    } else {
      const wasOffline = worker.status === 'offline';
      worker.name = input.name ? clampString(input.name, 100, worker.name) : worker.name;
      worker.role = input.role || worker.role;
      // Do not silently unpause a worker paused by autonomous protection unless explicitly resumed
      if (!worker.pausedByAutonomy && input.status) {
        worker.status = input.status;
      }
      if (input.currentTask !== undefined) {
        worker.currentTask = clampString(input.currentTask, 240, worker.currentTask);
      }
      if (input.progress !== undefined && Number.isFinite(Number(input.progress))) {
        worker.progress = Math.max(0, Math.min(100, Number(input.progress)));
      }
      if (input.energyUsedMj !== undefined && Number.isFinite(Number(input.energyUsedMj))) {
        worker.energyUsedMj = Math.max(0, Number(input.energyUsedMj));
      }
      if (input.costUsd !== undefined && Number.isFinite(Number(input.costUsd))) {
        worker.costUsd = Math.max(0, Number(input.costUsd));
      }
      worker.lastHeartbeatIso = now;
      worker.heartbeatCount += 1;

      if (wasOffline) {
        this.appendLedger('AUTONOMY', worker.workerId, `Worker recovered: ${worker.name}`, 'Heartbeat stream resumed automatically.');
        this.autoResolveIncidents(`Worker Heartbeat: ${worker.name}`);
      }
    }

    return worker;
  }

  private autoResolveIncidents(metricName: string): void {
    const now = new Date().toISOString();
    for (const inc of this.incidents) {
      if (inc.metricName === metricName && inc.status !== 'resolved') {
        inc.status = 'resolved';
        inc.updatedAt = now;
        inc.autoActionTaken = inc.autoActionTaken
          ? `${inc.autoActionTaken} | Auto-resolved after stabilization.`
          : 'Auto-resolved after returning within normal variance bounds.';
        this.appendLedger(
          'PROOF',
          'SYS-WATCHDOG',
          `Auto-resolved incident ${inc.incidentId}`,
          `${metricName} returned to healthy statistical baseline.`
        );
      }
    }
  }

  private async handleTrigger(
    metricName: string,
    triggerState: 'warning' | 'anomaly' | 'offline',
    context: {
      fStat: number;
      fCritical: number;
      pValue: number;
      value: number;
      unit: string;
      workerId?: string;
    }
  ): Promise<RuntimeIncident> {
    const now = new Date().toISOString();
    const incidentId = `INC-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
    const severity: RuntimeIncident['severity'] = triggerState === 'warning' ? 'warning' : 'critical';

    const desc =
      triggerState === 'offline'
        ? `${metricName} missed heartbeat thresholds and entered offline state.`
        : `Exact F-test rejected baseline stability (F=${context.fStat.toFixed(3)} vs F_crit=${context.fCritical.toFixed(3)}, p=${context.pValue.toFixed(4)}). Value=${context.value} ${context.unit}.`;

    const incident: RuntimeIncident = {
      incidentId,
      timestamp: now,
      updatedAt: now,
      metricName,
      severity,
      status: 'open',
      fStat: context.fStat,
      fCritical: context.fCritical,
      pValue: context.pValue,
      description: desc,
    };

    this.incidents = [incident, ...this.incidents].slice(0, 50);

    this.appendLedger(
      'AUTHORITY',
      context.workerId || 'SYS-FTEST',
      `${severity.toUpperCase()} trigger: ${metricName}`,
      `${incidentId}: ${desc}`
    );

    if (this.config.autonomyMode === 'monitor' || !this.config.autonomyEnabled) {
      return incident;
    }

    // Evaluate matching armed policies
    const matching = this.policies.filter(
      (p) =>
        p.enabled &&
        p.triggerState === triggerState &&
        (p.metricName === '*' || p.metricName.toLowerCase() === metricName.toLowerCase())
    );

    const actionsTaken: string[] = [];

    for (const policy of matching) {
      if (policy.lastTriggeredAt) {
        const elapsedSec = (Date.now() - new Date(policy.lastTriggeredAt).getTime()) / 1000;
        if (elapsedSec < policy.cooldownSeconds) {
          continue;
        }
      }

      policy.lastTriggeredAt = new Date().toISOString();
      policy.triggerCount += 1;
      this.totalAutoActions += 1;

      if (policy.actionType === 'pause_worker' && this.config.autonomyMode === 'full_autonomous') {
        const target =
          (policy.targetWorkerId && this.workers.find((w) => w.workerId === policy.targetWorkerId)) ||
          (context.workerId && this.workers.find((w) => w.workerId === context.workerId)) ||
          this.workers.find((w) => w.status === 'active');

        if (target && !target.pausedByAutonomy) {
          target.status = 'paused';
          target.pausedByAutonomy = true;
          target.currentTask = `Auto-paused by policy "${policy.name}" (${incidentId})`;
          const msg = `Paused worker ${target.workerId}`;
          actionsTaken.push(msg);
          this.appendLedger('AUTONOMY', target.workerId, `Auto-paused worker: ${target.name}`, `Triggered by ${policy.name} (${incidentId}).`);
        }
      }

      if (policy.actionType === 'webhook' && this.config.webhookUrl) {
        const delivery = await this.dispatchWebhook(this.config.webhookUrl, {
          event: 'veklom.autonomous.incident',
          incidentId,
          metricName,
          severity,
          triggerState,
          value: context.value,
          unit: context.unit,
          fStat: context.fStat,
          fCritical: context.fCritical,
          pValue: context.pValue,
          policyName: policy.name,
          ledgerHeadHash: this.ledger[0]?.entryHash || 'GENESIS',
          timestamp: new Date().toISOString(),
        });
        actionsTaken.push(`Webhook ${delivery.status}${delivery.statusCode ? ` (${delivery.statusCode})` : ''}`);
      }

      if (policy.actionType === 'ai_triage') {
        const diagnosis = await this.runAutonomousAiTriage(incident);
        if (diagnosis) {
          incident.aiDiagnosis = diagnosis;
          incident.status = 'triaged';
          actionsTaken.push('Gemini triage completed');
        } else {
          actionsTaken.push('Gemini triage skipped (key not configured)');
        }
      }
    }

    if (actionsTaken.length > 0) {
      incident.autoActionTaken = actionsTaken.join(' | ');
      if (incident.status === 'open') {
        incident.status = 'mitigated';
      }
      incident.updatedAt = new Date().toISOString();
    }

    return incident;
  }

  public async runAutonomousAiTriage(incident: RuntimeIncident): Promise<string | null> {
    const ai = getGeminiClient();
    if (!ai) return null;

    try {
      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        store: false,
        system_instruction:
          'You are the autonomous incident responder for an AI content and agent factory control plane. Give a concise 3-bullet root-cause diagnosis and recommended immediate remediation action.',
        input: `Incident: ${JSON.stringify(incident)}\nRecent Workers: ${JSON.stringify(
          this.workers.map((w) => ({ id: w.workerId, role: w.role, status: w.status, task: w.currentTask }))
        )}\nRecent Ledger: ${JSON.stringify(this.ledger.slice(0, 6))}`,
        generation_config: { thinking_level: 'low' },
      });

      const text = interaction.output_text?.trim();
      if (text) {
        this.appendLedger('AUTONOMY', 'SYS-GEMINI', `AI triage completed for ${incident.incidentId}`, text.slice(0, 260));
        return text;
      }
      return null;
    } catch (err: any) {
      this.appendLedger('EXECUTION', 'SYS-GEMINI', `AI triage error for ${incident.incidentId}`, String(err?.message || err));
      return null;
    }
  }

  public async analyzeLedgerWithGemini(prompt: string): Promise<{ status: number; text?: string; error?: string }> {
    const ai = getGeminiClient();
    if (!ai) {
      return {
        status: 503,
        error: 'GEMINI_API_KEY is not configured in Settings > Secrets. Add a Gemini API key to enable live AI audits and autonomous triage.',
      };
    }

    try {
      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        store: false,
        system_instruction:
          'You are the chief auditor for the Veklom Autonomous AI Factory Runtime. Review the hash-chained ledger, active workers, exact F-test anomalies, and policy triggers. Return concise, actionable Markdown.',
        input: `Runtime Mode: ${this.config.autonomyMode}
Metrics: ${JSON.stringify(
          this.metrics.map((m) => ({ name: m.name, value: m.currentValue, unit: m.unit, fStat: m.fStat, fCritical: m.fCritical, pValue: m.pValue, state: m.state }))
        )}
Workers: ${JSON.stringify(this.workers.map((w) => ({ id: w.workerId, name: w.name, status: w.status, task: w.currentTask })))}
Open Incidents: ${JSON.stringify(this.incidents.filter((i) => i.status !== 'resolved').slice(0, 10))}
Recent Ledger Entries: ${JSON.stringify(this.ledger.slice(0, 15))}

Audit Request:
${clampString(prompt, 2000, 'Summarize operational health and anomalies.')}`,
      });

      const text = interaction.output_text?.trim();
      if (!text) {
        return { status: 502, error: 'Gemini returned an empty response.' };
      }

      this.appendLedger('PROOF', 'SYS-GEMINI', 'Executed live Gemini ledger audit', clampString(prompt, 120));
      return { status: 200, text };
    } catch (err: any) {
      return { status: 502, error: err?.message || 'Upstream Gemini request failed.' };
    }
  }

  public async dispatchWebhook(rawUrl: string, payload: Record<string, unknown>): Promise<WebhookHitLog> {
    let target;
    try {
      target = await validateOutboundWebhookUrl(rawUrl);
    } catch (err: any) {
      const failLog: WebhookHitLog = {
        id: `WH-${crypto.randomBytes(3).toString('hex').toUpperCase()}`,
        timestamp: new Date().toISOString(),
        source: 'outbound',
        targetUrl: clampString(rawUrl, 300),
        status: 'failed',
        attempts: 0,
        error: err?.message || 'Webhook URL blocked by safety policy.',
        payload,
      };
      this.webhookLogs = [failLog, ...this.webhookLogs].slice(0, 50);
      this.appendLedger('EXECUTION', 'SYS-WEBHOOK', 'Blocked outbound webhook target', failLog.error || 'Invalid URL');
      return failLog;
    }

    // Exponential backoff retry (up to 3 attempts) for real outbound HTTP webhooks
    let lastError = '';
    let statusCode: number | undefined;
    const maxAttempts = 3;

    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      try {
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 5000);
        const res = await fetch(target.url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
          signal: controller.signal,
        });
        clearTimeout(timeoutId);
        statusCode = res.status;

        if (res.ok) {
          const okLog: WebhookHitLog = {
            id: `WH-${crypto.randomBytes(3).toString('hex').toUpperCase()}`,
            timestamp: new Date().toISOString(),
            source: 'outbound',
            targetUrl: target.url,
            status: 'delivered',
            statusCode: res.status,
            attempts: attempt,
            payload,
          };
          this.webhookLogs = [okLog, ...this.webhookLogs].slice(0, 50);
          this.appendLedger('EXECUTION', 'SYS-WEBHOOK', `Delivered outbound webhook (${res.status})`, `Target: ${target.url} (attempt ${attempt})`);
          return okLog;
        }
        lastError = `HTTP ${res.status}`;
      } catch (err: any) {
        lastError = err?.message || 'Connection failed';
      }

      if (attempt < maxAttempts) {
        await new Promise((r) => setTimeout(r, 300 * attempt));
      }
    }

    const failedLog: WebhookHitLog = {
      id: `WH-${crypto.randomBytes(3).toString('hex').toUpperCase()}`,
      timestamp: new Date().toISOString(),
      source: 'outbound',
      targetUrl: target.url,
      status: 'failed',
      statusCode,
      attempts: maxAttempts,
      error: lastError,
      payload,
    };
    this.webhookLogs = [failedLog, ...this.webhookLogs].slice(0, 50);
    this.appendLedger('EXECUTION', 'SYS-WEBHOOK', `Outbound webhook delivery failed`, `${target.url}: ${lastError}`);
    return failedLog;
  }

  private async refreshCarbonIfConfigured(): Promise<void> {
    const apiKey = process.env.ELECTRICITY_MAPS_API_KEY?.trim();
    if (!apiKey) return;

    // Poll at most every 10 minutes to respect API rate limits
    if (Date.now() - this.lastCarbonFetchAt < 600_000) return;
    this.lastCarbonFetchAt = Date.now();

    const updated: CarbonRegionReading[] = [];
    for (const zoneInfo of CARBON_ZONES) {
      try {
        const res = await fetch(
          `https://api.electricitymap.org/v3/carbon-intensity/latest?zone=${encodeURIComponent(zoneInfo.zone)}`,
          { headers: { 'auth-token': apiKey } }
        );
        if (res.ok) {
          const data = (await res.json()) as { carbonIntensity?: number };
          if (typeof data.carbonIntensity === 'number') {
            updated.push({
              ...zoneInfo,
              carbon: Math.round(data.carbonIntensity),
              status:
                data.carbonIntensity < 50
                  ? 'Low Carbon (Live)'
                  : data.carbonIntensity < 250
                  ? 'Moderate (Live)'
                  : 'High Carbon (Live)',
              source: 'electricity_maps_live',
              updatedAt: new Date().toISOString(),
            });
            continue;
          }
        }
      } catch {
        // Sensor unavailable
      }
      updated.push({
        ...zoneInfo,
        carbon: -1,
        status: 'Sensor Unavailable (Upstream Fetch Failed)',
        source: 'unavailable',
        updatedAt: new Date().toISOString(),
      });
    }
    this.carbonRegions = updated;
  }

  private getOptimalCarbonRegion(): CarbonRegionReading {
    const live = this.carbonRegions.filter((r) => r.source === 'electricity_maps_live' && r.carbon >= 0);
    const sorted = [...live].sort((a, b) => a.carbon - b.carbon);
    return (
      sorted[0] || {
        zone: 'CA-QC',
        name: 'ca-central-1 (Quebec Hydro)',
        carbon: -1,
        costPerHr: 0.12,
        status: 'Sensor Unavailable (Configure ELECTRICITY_MAPS_API_KEY)',
        source: 'unavailable',
        updatedAt: new Date().toISOString(),
      }
    );
  }

  private async updateJobMetrics(latencyMs?: number, costUsd?: number): Promise<void> {
    const queueDepth = this.jobs.filter((j) => j.status === 'queued' || j.status === 'running' || j.status === 'deferred').length;
    await this.ingestTelemetry({ metricName: 'Queue Depth', value: queueDepth, source: 'ingested' });

    const total = this.completedCount + this.failedCount;
    if (total > 0) {
      const failPct = (this.failedCount / total) * 100;
      await this.ingestTelemetry({ metricName: 'Job Failure Rate', value: Number(failPct.toFixed(2)), source: 'ingested' });
    }
    if (typeof latencyMs === 'number' && Number.isFinite(latencyMs) && latencyMs >= 0) {
      await this.ingestTelemetry({ metricName: 'Pipeline Render Latency', value: latencyMs, source: 'ingested' });
    }
    if (typeof costUsd === 'number' && Number.isFinite(costUsd) && costUsd >= 0) {
      await this.ingestTelemetry({ metricName: 'Token Cost per Output', value: Number((costUsd * 100).toFixed(3)), source: 'ingested' });
    }
  }

  public enqueueJob(input: {
    title: string;
    taskType?: string;
    priority?: FactoryJob['priority'];
    deferrable?: boolean;
    maxAttempts?: number;
    payload?: Record<string, unknown>;
  }): FactoryJob {
    const now = new Date().toISOString();
    const optimal = this.getOptimalCarbonRegion();
    const deferrable = Boolean(input.deferrable);
    const shouldDefer = deferrable && this.config.calbEnabled && this.config.deferrableEnabled && optimal.carbon > 200;

    const job: FactoryJob = {
      jobId: `JOB-${crypto.randomBytes(3).toString('hex').toUpperCase()}`,
      title: clampString(input.title, 120, 'Factory Task'),
      taskType: clampString(input.taskType || 'pipeline', 48, 'pipeline'),
      priority: input.priority && ['high', 'normal', 'low'].includes(input.priority) ? input.priority : 'normal',
      deferrable,
      status: shouldDefer ? 'deferred' : 'queued',
      attempts: 0,
      maxAttempts: Math.max(1, Math.min(10, Math.round(Number(input.maxAttempts ?? 3)))),
      targetRegion: this.config.calbEnabled ? optimal.zone : 'US-MIDA-PJM',
      payload: input.payload && typeof input.payload === 'object' ? input.payload : {},
      nextRunAt: now,
      createdAt: now,
      updatedAt: now,
    };

    this.jobs.unshift(job);
    if (this.jobs.length > 100) this.jobs.pop();

    this.appendLedger(
      'EXECUTION',
      'SYS-QUEUE',
      `Enqueued job ${job.jobId}: ${job.title}`,
      `Status=${job.status}, Region=${job.targetRegion}, MaxAttempts=${job.maxAttempts}`
    );
    void this.updateJobMetrics();
    return job;
  }

  public claimNextJob(workerId: string, leaseSeconds = 90): FactoryJob | null {
    const id = sanitizeId(workerId, 'AGT');
    const worker = this.workers.find((w) => w.workerId === id);
    if (worker && (worker.status === 'paused' || worker.pausedByAutonomy)) {
      return null;
    }

    const nowMs = Date.now();
    const priorityWeight: Record<FactoryJob['priority'], number> = { high: 3, normal: 2, low: 1 };

    const ready = this.jobs
      .filter((j) => j.status === 'queued' && new Date(j.nextRunAt).getTime() <= nowMs)
      .sort((a, b) => {
        const pw = priorityWeight[b.priority] - priorityWeight[a.priority];
        if (pw !== 0) return pw;
        return new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
      });

    const job = ready[0];
    if (!job) return null;

    const nowIso = new Date().toISOString();
    const safeLease = Math.max(15, Math.min(1800, leaseSeconds));
    job.status = 'running';
    job.assignedWorkerId = id;
    job.attempts += 1;
    job.leaseExpiresAt = new Date(nowMs + safeLease * 1000).toISOString();
    job.updatedAt = nowIso;

    if (worker) {
      worker.status = 'active';
      worker.currentTask = `Running ${job.jobId}: ${job.title}`;
      worker.lastHeartbeatIso = nowIso;
    }

    this.appendLedger('EXECUTION', id, `Claimed job ${job.jobId}`, `Attempt ${job.attempts}/${job.maxAttempts} in ${job.targetRegion}`);
    return job;
  }

  public async completeJob(jobId: string, opts?: { latencyMs?: number; costUsd?: number; resultSummary?: string }): Promise<FactoryJob | null> {
    const job = this.jobs.find((j) => j.jobId === jobId);
    if (!job || job.status === 'completed' || job.status === 'dead_letter') return null;

    const now = new Date().toISOString();
    job.status = 'completed';
    job.completedAt = now;
    job.updatedAt = now;
    job.leaseExpiresAt = undefined;
    this.completedCount += 1;

    if (job.assignedWorkerId) {
      const worker = this.workers.find((w) => w.workerId === job.assignedWorkerId);
      if (worker) {
        worker.currentTask = `Completed ${job.jobId}`;
        worker.progress = 100;
        if (typeof opts?.costUsd === 'number' && Number.isFinite(opts.costUsd)) {
          worker.costUsd = Number((worker.costUsd + Math.max(0, opts.costUsd)).toFixed(4));
        }
        worker.lastHeartbeatIso = now;
      }
    }

    this.appendLedger(
      'PROOF',
      job.assignedWorkerId || 'SYS-QUEUE',
      `Completed job ${job.jobId}: ${job.title}`,
      clampString(opts?.resultSummary || `Completed on attempt ${job.attempts}.`, 300)
    );
    await this.updateJobMetrics(opts?.latencyMs, opts?.costUsd);
    return job;
  }

  public async failJob(jobId: string, errorMessage?: string): Promise<FactoryJob | null> {
    const job = this.jobs.find((j) => j.jobId === jobId);
    if (!job || job.status === 'completed' || job.status === 'dead_letter') return null;

    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();
    job.lastError = clampString(errorMessage || 'Worker execution failed', 300);
    job.leaseExpiresAt = undefined;
    job.updatedAt = nowIso;
    this.failedCount += 1;

    if (job.attempts < job.maxAttempts && this.config.autonomyEnabled && this.config.autonomyMode !== 'monitor') {
      const backoffSec = Math.min(300, 10 * Math.pow(2, Math.max(0, job.attempts - 1)));
      job.status = 'queued';
      job.nextRunAt = new Date(nowMs + backoffSec * 1000).toISOString();
      this.totalAutoActions += 1;
      this.appendLedger(
        'AUTONOMY',
        job.assignedWorkerId || 'SYS-QUEUE',
        `Scheduled auto-retry for ${job.jobId} (backoff ${backoffSec}s)`,
        `Attempt ${job.attempts}/${job.maxAttempts} failed: ${job.lastError}`
      );
    } else {
      job.status = 'dead_letter';
      this.appendLedger(
        'AUTHORITY',
        job.assignedWorkerId || 'SYS-QUEUE',
        `Moved job ${job.jobId} to dead-letter queue`,
        `Exhausted ${job.attempts}/${job.maxAttempts} attempts: ${job.lastError}`
      );
      await this.handleTrigger(`Job Dead-Letter: ${job.taskType}`, 'anomaly', {
        fStat: job.attempts,
        fCritical: Math.max(1, job.maxAttempts - 0.5),
        pValue: 0.01,
        value: job.attempts,
        unit: 'attempts',
        workerId: job.assignedWorkerId,
      });
    }

    await this.updateJobMetrics();
    return job;
  }

  public requeueJob(jobId: string): FactoryJob | null {
    const job = this.jobs.find((j) => j.jobId === jobId);
    if (!job || job.status === 'completed') return null;
    const now = new Date().toISOString();
    job.status = 'queued';
    job.attempts = 0;
    job.lastError = undefined;
    job.leaseExpiresAt = undefined;
    job.nextRunAt = now;
    job.updatedAt = now;
    this.appendLedger('AUTHORITY', 'SYS-OPERATOR', `Manually requeued job ${job.jobId}`, job.title);
    return job;
  }

  public hydrateState(input: {
    config?: Partial<AutonomyConfig>;
    policies?: Array<Partial<RuntimePolicy> & { name: string; metricName: string; triggerState: RuntimePolicy['triggerState']; actionType: RuntimePolicy['actionType'] }>;
    workers?: Array<{ workerId: string; name?: string; role?: WorkerRole; status?: WorkerStatus; currentTask?: string; progress?: number; energyUsedMj?: number; costUsd?: number }>;
  }): void {
    if (input.config) {
      this.updateConfig(input.config);
    }
    if (Array.isArray(input.policies)) {
      for (const p of input.policies.slice(0, 50)) {
        if (p.name && p.metricName && p.triggerState && p.actionType) {
          this.upsertPolicy(p);
        }
      }
    }
    if (Array.isArray(input.workers)) {
      for (const w of input.workers.slice(0, 50)) {
        if (w.workerId) {
          this.ingestHeartbeat(w);
        }
      }
    }
    this.appendLedger('IDENTITY', 'SYS-CLOUD', 'Hydrated runtime state from Firestore', `Synced config, ${input.policies?.length || 0} policies, ${input.workers?.length || 0} workers.`);
  }

  public async runCycle(): Promise<AutonomySnapshot> {
    if (this.isTickRunning) return this.getSnapshot();
    this.isTickRunning = true;

    try {
      this.cycleCount += 1;
      this.lastCycleAt = new Date().toISOString();
      const nowMs = Date.now();

      // 1. Check worker heartbeat staleness (skip workers that have never sent an external heartbeat yet and are idle)
      for (const worker of this.workers) {
        if (worker.pausedByAutonomy || worker.heartbeatCount === 0) continue;
        const ageSec = (nowMs - new Date(worker.lastHeartbeatIso).getTime()) / 1000;

        if (ageSec >= this.config.workerOfflineSec && worker.status !== 'offline') {
          worker.status = 'offline';
          await this.handleTrigger(`Worker Heartbeat: ${worker.name}`, 'offline', {
            fStat: 0,
            fCritical: 1,
            pValue: 0,
            value: Math.round(ageSec),
            unit: 's stale',
            workerId: worker.workerId,
          });
        } else if (ageSec >= this.config.workerStaleSec && worker.status === 'active') {
          worker.status = 'warning';
        }
      }

      // 2. Self-heal expired/stuck running jobs or jobs belonging to offline/paused workers
      if (this.config.autonomyMode !== 'monitor') {
        for (const job of this.jobs) {
          if (job.status !== 'running') continue;
          const worker = job.assignedWorkerId ? this.workers.find((w) => w.workerId === job.assignedWorkerId) : undefined;
          const leaseExpired = job.leaseExpiresAt ? nowMs > new Date(job.leaseExpiresAt).getTime() : false;
          const workerDown = worker ? worker.status === 'offline' || worker.status === 'paused' : false;

          if (leaseExpired || workerDown) {
            await this.failJob(
              job.jobId,
              workerDown ? `Assigned worker ${worker?.workerId} is ${worker?.status}` : 'Job lease expired (worker stalled)'
            );
          }
        }
      }

      // 3. Refresh live carbon data & auto-promote deferred jobs when clean window opens
      await this.refreshCarbonIfConfigured();
      const optimal = this.getOptimalCarbonRegion();
      if (!this.config.calbEnabled || !this.config.deferrableEnabled || optimal.carbon <= 200) {
        for (const job of this.jobs) {
          if (job.status === 'deferred') {
            job.status = 'queued';
            job.targetRegion = optimal.zone;
            job.updatedAt = new Date().toISOString();
            this.appendLedger('AUTONOMY', 'SYS-CALB', `Promoted deferred job ${job.jobId}`, `Optimal region ${optimal.zone} (${optimal.carbon} gCO2/kWh) ready.`);
          }
        }
      }

      return this.getSnapshot();
    } finally {
      this.isTickRunning = false;
    }
  }

  public updateConfig(patch: Partial<AutonomyConfig>): AutonomyConfig {
    if (typeof patch.autonomyEnabled === 'boolean') this.config.autonomyEnabled = patch.autonomyEnabled;
    if (patch.autonomyMode && ['monitor', 'auto_remediate', 'full_autonomous'].includes(patch.autonomyMode)) {
      this.config.autonomyMode = patch.autonomyMode;
    }
    if (typeof patch.heartbeatIntervalSec === 'number' && Number.isFinite(patch.heartbeatIntervalSec)) {
      this.config.heartbeatIntervalSec = Math.max(5, Math.min(3600, Math.round(patch.heartbeatIntervalSec)));
      this.start();
    }
    if (typeof patch.webhookUrl === 'string') {
      this.config.webhookUrl = clampString(patch.webhookUrl, 500);
    }
    if (typeof patch.calbEnabled === 'boolean') this.config.calbEnabled = patch.calbEnabled;
    if (typeof patch.deferrableEnabled === 'boolean') this.config.deferrableEnabled = patch.deferrableEnabled;

    this.appendLedger(
      'AUTHORITY',
      'SYS-CONFIG',
      `Updated autonomy mode: ${this.config.autonomyMode.toUpperCase()}`,
      `Enabled=${this.config.autonomyEnabled}, Interval=${this.config.heartbeatIntervalSec}s, CALB=${this.config.calbEnabled}`
    );
    return { ...this.config };
  }

  public upsertPolicy(input: Partial<RuntimePolicy> & { name: string; metricName: string; triggerState: RuntimePolicy['triggerState']; actionType: RuntimePolicy['actionType'] }): RuntimePolicy {
    const id = sanitizeId(input.policyId || input.name, 'POL');
    const existing = this.policies.find((p) => p.policyId === id);

    if (existing) {
      existing.name = clampString(input.name, 100, existing.name);
      existing.metricName = clampString(input.metricName, 100, existing.metricName);
      existing.triggerState = input.triggerState;
      existing.actionType = input.actionType;
      existing.targetWorkerId = input.targetWorkerId ? sanitizeId(input.targetWorkerId, 'AGT') : undefined;
      existing.cooldownSeconds = Math.max(5, Math.min(86400, Number(input.cooldownSeconds ?? existing.cooldownSeconds)));
      if (typeof input.enabled === 'boolean') existing.enabled = input.enabled;
      this.appendLedger('AUTHORITY', 'SYS-POLICY', `Updated policy: ${existing.name}`, `Trigger=${existing.triggerState}, Action=${existing.actionType}`);
      return existing;
    }

    const created: RuntimePolicy = {
      policyId: id,
      name: clampString(input.name, 100),
      metricName: clampString(input.metricName, 100),
      triggerState: input.triggerState,
      actionType: input.actionType,
      targetWorkerId: input.targetWorkerId ? sanitizeId(input.targetWorkerId, 'AGT') : undefined,
      cooldownSeconds: Math.max(5, Math.min(86400, Number(input.cooldownSeconds ?? 30))),
      enabled: input.enabled ?? true,
      triggerCount: 0,
    };
    this.policies.unshift(created);
    this.appendLedger('AUTHORITY', 'SYS-POLICY', `Created autonomous policy: ${created.name}`, `Metric=${created.metricName}, Trigger=${created.triggerState}, Action=${created.actionType}`);
    return created;
  }

  public togglePolicy(policyId: string): RuntimePolicy | null {
    const p = this.policies.find((x) => x.policyId === policyId);
    if (!p) return null;
    p.enabled = !p.enabled;
    this.appendLedger('AUTHORITY', 'SYS-POLICY', `${p.enabled ? 'Armed' : 'Paused'} policy: ${p.name}`, `Rule ID ${p.policyId}`);
    return p;
  }

  public deletePolicy(policyId: string): boolean {
    const before = this.policies.length;
    this.policies = this.policies.filter((p) => p.policyId !== policyId);
    return this.policies.length < before;
  }

  public setMetricAlpha(metricId: string, alpha: number): RuntimeMetric | null {
    const m = this.metrics.find((x) => x.metricId === metricId);
    if (!m) return null;
    m.alpha = alpha === 0.01 ? 0.01 : 0.05;
    this.evaluateMetric(m);
    return m;
  }

  public setWorkerStatus(workerId: string, status: WorkerStatus, clearAutoPause = false): RuntimeWorker | null {
    const w = this.workers.find((x) => x.workerId === workerId);
    if (!w) return null;
    w.status = status;
    if (clearAutoPause) w.pausedByAutonomy = false;
    if (status === 'active') w.lastHeartbeatIso = new Date().toISOString();
    this.appendLedger('AUTHORITY', w.workerId, `Worker status set to ${status.toUpperCase()}`, `Worker: ${w.name}`);
    return w;
  }

  public deleteWorker(workerId: string): boolean {
    const before = this.workers.length;
    this.workers = this.workers.filter((w) => w.workerId !== workerId);
    return this.workers.length < before;
  }

  public resolveIncident(incidentId: string): RuntimeIncident | null {
    const inc = this.incidents.find((i) => i.incidentId === incidentId);
    if (!inc || inc.status === 'resolved') return null;
    inc.status = 'resolved';
    inc.updatedAt = new Date().toISOString();
    this.appendLedger('PROOF', 'SYS-OPERATOR', `Marked incident resolved: ${inc.incidentId}`, inc.metricName);
    return inc;
  }

  public verifyLedger() {
    return verifyLedgerChain(this.ledger);
  }

  public getSnapshot(): AutonomySnapshot {
    const verification = verifyLedgerChain(this.ledger);
    return {
      running: this.timer !== null,
      cycleCount: this.cycleCount,
      startedAt: this.startedAt,
      lastCycleAt: this.lastCycleAt,
      geminiConfigured: Boolean(getGeminiClient()),
      factoryKeyConfigured: Boolean(process.env.FACTORY_API_KEY?.trim()),
      electricityMapsConfigured: Boolean(process.env.ELECTRICITY_MAPS_API_KEY?.trim()),
      config: { ...this.config },
      workers: this.workers.map((w) => ({ ...w })),
      metrics: this.metrics.map((m) => ({ ...m, history: [...m.history] })),
      policies: this.policies.map((p) => ({ ...p })),
      incidents: this.incidents.map((i) => ({ ...i })),
      jobs: this.jobs.map((j) => ({ ...j })),
      ledger: this.ledger.map((l) => ({ ...l })),
      webhookLogs: this.webhookLogs.map((w) => ({ ...w })),
      carbonRegions: this.carbonRegions.map((c) => ({ ...c })),
      stats: {
        activeWorkers: this.workers.filter((w) => w.status === 'active').length,
        openIncidents: this.incidents.filter((i) => i.status !== 'resolved').length,
        totalAutoActions: this.totalAutoActions,
        queuedJobs: this.jobs.filter((j) => j.status === 'queued' || j.status === 'deferred').length,
        runningJobs: this.jobs.filter((j) => j.status === 'running').length,
        deadLetterJobs: this.jobs.filter((j) => j.status === 'dead_letter').length,
        ledgerValid: verification.valid,
        ledgerLength: this.ledger.length,
      },
    };
  }
}

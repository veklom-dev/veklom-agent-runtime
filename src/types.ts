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
  metricName: string;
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

export interface ChainedLedgerRecord {
  id: string;
  sequence: number;
  timestamp: string;
  eventType: 'IDENTITY' | 'AUTHORITY' | 'EXECUTION' | 'PROOF' | 'AUTONOMY';
  agentId: string;
  action: string;
  memo: string;
  prevHash: string;
  entryHash: string;
  verified: boolean;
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

export interface AlertChannel {
  id: string;
  type: 'ui_toast' | 'webhook' | 'slack' | 'email' | 'sms';
  name: string;
  endpoint?: string;
  active: boolean;
}

export interface GridCell {
  x: number;
  y: number;
  type: 'empty' | 'start' | 'target' | 'obstacle' | 'path';
  potential: number;
}

export interface FaultMatrixEvent {
  event: string;
  impact: string;
  recovery: string;
  active: boolean;
}

export interface ChainVerificationReport {
  valid: boolean;
  checkedCount: number;
  brokenSequence: number | null;
  reason: string;
  headHash: string;
  verifiedAt: string;
}

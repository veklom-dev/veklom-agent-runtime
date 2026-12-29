import React, { useEffect, useState } from 'react';
import { WebhookHitLog } from '../types';
import { Network, Send, Settings2, Terminal, UserCheck, Save } from 'lucide-react';

interface AlertSystemProps {
  webhookUrl: string;
  onSaveWebhookUrl: (url: string) => Promise<void>;
  webhookLogs: WebhookHitLog[];
  designatedContact: { name: string; contact: string; type: 'email' | 'sms' | 'slack' };
  onSaveContact: (c: { name: string; contact: string; type: 'email' | 'sms' | 'slack' }) => Promise<void>;
  onDispatchTestAlert: (metricName: string, value: number) => Promise<void>;
}

export default function AlertSystem({
  webhookUrl,
  onSaveWebhookUrl,
  webhookLogs,
  designatedContact,
  onSaveContact,
  onDispatchTestAlert,
}: AlertSystemProps) {
  const [urlDraft, setUrlDraft] = useState(webhookUrl);
  const [contactDraft, setContactDraft] = useState(designatedContact);
  const [manualMetric, setManualMetric] = useState('Token Cost per Output');
  const [manualVal, setManualVal] = useState(15.2);
  const [isFiring, setIsFiring] = useState(false);
  const [savedNotice, setSavedNotice] = useState('');

  useEffect(() => {
    setUrlDraft(webhookUrl);
  }, [webhookUrl]);

  useEffect(() => {
    setContactDraft(designatedContact);
  }, [designatedContact.name, designatedContact.contact, designatedContact.type]);

  const handleSaveUrl = async () => {
    await onSaveWebhookUrl(urlDraft.trim());
    setSavedNotice('Webhook URL saved to autonomous runtime.');
    setTimeout(() => setSavedNotice(''), 2500);
  };

  const handleSaveContact = async () => {
    await onSaveContact(contactDraft);
    setSavedNotice('Private contact record saved.');
    setTimeout(() => setSavedNotice(''), 2500);
  };

  const handleFire = async () => {
    setIsFiring(true);
    try {
      await onDispatchTestAlert(manualMetric, manualVal);
    } finally {
      setIsFiring(false);
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
      {/* Routing Configuration */}
      <div className="lg:col-span-5 bg-[#0a0c14]/90 border border-cyan-500/20 p-5 rounded-xl flex flex-col justify-between gap-4">
        <div className="space-y-4">
          <div className="flex items-center gap-2">
            <Settings2 className="text-cyan-400 w-4 h-4" />
            <h3 className="text-sm uppercase font-mono font-bold tracking-wide text-cyan-300">
              Webhook & Alert Routing
            </h3>
          </div>
          <p className="text-xs text-slate-400 font-mono leading-relaxed">
            Configure your Slack, Discord, Zapier, Make, or n8n webhook URL. Outbound requests validate host destinations and retry automatically with exponential backoff.
          </p>

          <div className="bg-[#05070a]/70 p-3 rounded-lg border border-slate-900 space-y-2">
            <label className="text-[10px] uppercase font-mono text-cyan-400 font-bold block">
              Target Webhook URL (POST)
            </label>
            <div className="flex gap-2">
              <input
                type="text"
                value={urlDraft}
                onChange={(e) => setUrlDraft(e.target.value)}
                className="flex-1 bg-slate-950 border border-slate-800 rounded px-2.5 py-1.5 text-xs font-mono text-cyan-300 focus:outline-none focus:border-cyan-500"
                placeholder="https://hooks.slack.com/services/..."
              />
              <button
                onClick={handleSaveUrl}
                className="px-3 py-1.5 bg-cyan-500 hover:bg-cyan-400 text-slate-950 rounded text-xs font-mono font-bold flex items-center gap-1 cursor-pointer"
              >
                <Save className="w-3.5 h-3.5" /> Save
              </button>
            </div>
            <p className="text-[10px] font-mono text-slate-500">
              Provide a public <code className="text-cyan-400">https://</code> webhook endpoint (SSRF-protected).
            </p>
          </div>

          <div className="bg-[#05070a]/70 p-3 rounded-lg border border-slate-900 space-y-2">
            <label className="text-[10px] uppercase font-mono text-cyan-400 font-bold flex items-center gap-1.5">
              <UserCheck className="w-3.5 h-3.5" /> Private Contact Metadata (Owner-Only)
            </label>
            <input
              type="text"
              value={contactDraft.name}
              onChange={(e) => setContactDraft((prev) => ({ ...prev, name: e.target.value }))}
              placeholder="Operator name"
              className="w-full bg-slate-950 border border-slate-800 rounded px-2.5 py-1.5 text-xs font-mono text-slate-200"
            />
            <div className="grid grid-cols-3 gap-2">
              <input
                type="text"
                value={contactDraft.contact}
                onChange={(e) => setContactDraft((prev) => ({ ...prev, contact: e.target.value }))}
                placeholder="handle / email"
                className="col-span-2 bg-slate-950 border border-slate-800 rounded px-2.5 py-1.5 text-xs font-mono text-cyan-300"
              />
              <select
                value={contactDraft.type}
                onChange={(e) => setContactDraft((prev) => ({ ...prev, type: e.target.value as 'email' | 'sms' | 'slack' }))}
                className="bg-slate-950 border border-slate-800 rounded px-2 py-1.5 text-xs font-mono text-slate-200"
              >
                <option value="email">Email</option>
                <option value="sms">SMS</option>
                <option value="slack">Slack</option>
              </select>
            </div>
            <button
              onClick={handleSaveContact}
              className="w-full py-1.5 rounded border border-cyan-500/30 text-cyan-300 hover:bg-cyan-950/30 text-xs font-mono font-bold cursor-pointer"
            >
              Save Private Contact
            </button>
          </div>

          {savedNotice && (
            <div className="text-[11px] font-mono text-emerald-300 bg-emerald-950/30 border border-emerald-500/30 px-3 py-1.5 rounded">
              {savedNotice}
            </div>
          )}
        </div>

        <div className="pt-4 border-t border-slate-900 space-y-2.5">
          <span className="text-[10px] uppercase font-mono text-cyan-400 font-bold block">
            Send Real Outbound Test Webhook
          </span>
          <div className="grid grid-cols-2 gap-2">
            <select
              value={manualMetric}
              onChange={(e) => setManualMetric(e.target.value)}
              className="bg-slate-950 border border-slate-800 text-xs font-mono text-slate-200 p-2 rounded"
            >
              <option value="Token Cost per Output">Token Cost per Output</option>
              <option value="Pipeline Render Latency">Pipeline Render Latency</option>
              <option value="Job Failure Rate">Job Failure Rate</option>
              <option value="Queue Depth">Queue Depth</option>
            </select>
            <input
              type="number"
              step="any"
              value={manualVal}
              onChange={(e) => setManualVal(Number(e.target.value))}
              className="bg-slate-950 border border-slate-800 text-xs font-mono text-cyan-300 p-2 rounded"
            />
          </div>
          <button
            onClick={handleFire}
            disabled={isFiring}
            className="w-full py-2.5 bg-cyan-500 hover:bg-cyan-400 disabled:bg-slate-800 disabled:text-slate-500 font-mono font-bold text-slate-950 rounded-lg text-xs flex items-center justify-center gap-2 cursor-pointer"
          >
            <Send className="w-3.5 h-3.5" />
            {isFiring ? 'Dispatching...' : 'Dispatch Test Webhook'}
          </button>
        </div>
      </div>

      {/* Live Delivery Logs */}
      <div className="lg:col-span-7 bg-[#0a0c14]/90 border border-cyan-500/20 p-5 rounded-xl flex flex-col gap-3">
        <div className="flex items-center justify-between border-b border-slate-900 pb-2">
          <div className="flex items-center gap-2">
            <Network className="text-cyan-400 w-4 h-4" />
            <span className="text-sm font-mono font-bold uppercase text-cyan-300">
              Webhook Delivery History ({webhookLogs.length})
            </span>
          </div>
        </div>

        <div className="space-y-2.5 max-h-[460px] overflow-y-auto pr-1">
          {webhookLogs.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-20 text-slate-600 font-mono text-xs">
              <Terminal className="w-7 h-7 mb-2" />
              No webhook deliveries recorded yet. Trigger a self-test or test alert to inspect payloads.
            </div>
          ) : (
            webhookLogs.map((log) => (
              <div
                key={log.id}
                className="bg-[#05070a]/70 border border-slate-900 p-3 rounded-lg font-mono text-xs space-y-1.5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-cyan-300">{log.id}</span>
                    <span
                      className={`px-2 py-0.5 rounded text-[9px] font-bold uppercase border ${
                        log.status === 'delivered'
                          ? 'bg-emerald-950/40 border-emerald-500/40 text-emerald-300'
                          : 'bg-red-950/40 border-red-500/40 text-red-300'
                      }`}
                    >
                      {log.status} {log.statusCode ? `(${log.statusCode})` : ''}
                    </span>
                    <span className="text-[10px] text-slate-500">
                      {`outbound • ${log.attempts} attempt(s)`}
                    </span>
                  </div>
                  <span className="text-[10px] text-slate-500">{new Date(log.timestamp).toLocaleTimeString()}</span>
                </div>
                <div className="text-[10px] text-slate-400 truncate">Target: {log.targetUrl}</div>
                {log.error && <div className="text-[10px] text-red-300">Error: {log.error}</div>}
                <details className="text-[10px] text-slate-500 pt-1">
                  <summary className="cursor-pointer hover:text-slate-300">View JSON Payload</summary>
                  <pre className="mt-1 bg-[#020408] border border-slate-900 p-2 rounded text-[10px] text-cyan-200 overflow-x-auto max-h-[160px]">
                    {JSON.stringify(log.payload, null, 2)}
                  </pre>
                </details>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}

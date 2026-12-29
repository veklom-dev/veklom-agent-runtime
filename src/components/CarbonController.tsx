import React, { useState } from 'react';
import { BarChart, Bar, Cell, XAxis, YAxis, Tooltip, ResponsiveContainer } from 'recharts';
import { Leaf } from 'lucide-react';
import { CarbonRegionReading } from '../types';

interface CarbonControllerProps {
  regions: CarbonRegionReading[];
  electricityMapsConfigured: boolean;
  calbEnabled: boolean;
  deferrableEnabled: boolean;
  onToggleCalb: (next: boolean) => Promise<void>;
  onToggleDeferrable: (next: boolean) => Promise<void>;
}

export default function CarbonController({
  regions,
  electricityMapsConfigured,
  calbEnabled,
  deferrableEnabled,
  onToggleCalb,
  onToggleDeferrable,
}: CarbonControllerProps) {
  const [opsCount, setOpsCount] = useState(3500);

  const sortedByCarbon = [...regions].sort((a, b) => a.carbon - b.carbon);
  const cleanest = sortedByCarbon[0]?.carbon ?? 18;
  const dirtiest = sortedByCarbon[sortedByCarbon.length - 1]?.carbon ?? 385;

  const avgIntensity = regions.length
    ? regions.reduce((acc, r) => acc + r.carbon, 0) / regions.length
    : 215;

  const baseEnergyPerTx = 4.82;
  const greenEnergyPerTx = 2.97;
  const baseCarbonMg = opsCount * baseEnergyPerTx * (dirtiest / 3.6e6);
  const greenCarbonMg = opsCount * greenEnergyPerTx * (cleanest / 3.6e6);
  const savingsPct = baseCarbonMg > 0 ? ((baseCarbonMg - greenCarbonMg) / baseCarbonMg) * 100 : 0;

  const chartData = [
    { name: 'Round-Robin', carbon: Math.round(avgIntensity), fill: '#475569' },
    { name: 'Highest-Carbon', carbon: Math.round(dirtiest), fill: '#ef4444' },
    { name: 'Veklom CALB', carbon: Math.round(cleanest), fill: '#22d3ee' },
  ];

  return (
    <div className="bg-[#0a0c14]/90 border border-cyan-500/20 p-5 rounded-xl space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-900 pb-3">
        <div className="flex items-center gap-2">
          <Leaf className="text-cyan-400 w-5 h-5" />
          <h3 className="text-sm uppercase font-mono font-bold tracking-wide text-cyan-300">
            Carbon-Aware Workload Scheduler (CALB)
          </h3>
        </div>
        <span
          className={`text-[10px] font-mono px-2.5 py-0.5 rounded border ${
            electricityMapsConfigured
              ? 'bg-emerald-950/40 border-emerald-500/40 text-emerald-300'
              : 'bg-slate-900 border-slate-700 text-slate-400'
          }`}
        >
          {electricityMapsConfigured ? 'Live Electricity Maps API' : 'EPA/EIA Baseline Table'}
        </span>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        <button
          onClick={() => onToggleCalb(!calbEnabled)}
          className={`p-3 rounded-lg border text-left font-mono cursor-pointer transition-all flex justify-between items-center ${
            calbEnabled ? 'bg-cyan-950/30 border-cyan-500/40' : 'bg-[#05070a]/70 border-slate-900'
          }`}
        >
          <div>
            <div className="text-xs font-bold text-slate-200">Carbon-Aware Routing</div>
            <div className="text-[10px] text-slate-400">Prefer lowest-carbon active region ({sortedByCarbon[0]?.zone || 'CA-QC'})</div>
          </div>
          <span className={`text-[10px] font-bold ${calbEnabled ? 'text-cyan-300' : 'text-slate-500'}`}>
            {calbEnabled ? 'ON' : 'OFF'}
          </span>
        </button>

        <button
          onClick={() => onToggleDeferrable(!deferrableEnabled)}
          className={`p-3 rounded-lg border text-left font-mono cursor-pointer transition-all flex justify-between items-center ${
            deferrableEnabled ? 'bg-cyan-950/30 border-cyan-500/40' : 'bg-[#05070a]/70 border-slate-900'
          }`}
        >
          <div>
            <div className="text-xs font-bold text-slate-200">Deferrable Batch Windows</div>
            <div className="text-[10px] text-slate-400">Queue non-urgent renders during fossil peaks</div>
          </div>
          <span className={`text-[10px] font-bold ${deferrableEnabled ? 'text-cyan-300' : 'text-slate-500'}`}>
            {deferrableEnabled ? 'ON' : 'OFF'}
          </span>
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="space-y-2">
          <span className="text-[10px] uppercase font-mono text-cyan-400 font-bold block">
            Regional Grid Carbon Intensity (gCO₂eq/kWh)
          </span>
          {regions.map((r) => (
            <div
              key={r.zone}
              className="bg-[#05070a]/70 border border-slate-900 p-3 rounded-lg flex items-center justify-between text-xs font-mono"
            >
              <div>
                <div className="text-slate-200 font-semibold">{r.name}</div>
                <div className="text-[10px] text-slate-500">
                  {r.status} • ${r.costPerHr.toFixed(2)}/hr
                </div>
              </div>
              <span
                className={`font-bold ${
                  r.carbon < 50 ? 'text-cyan-300' : r.carbon < 260 ? 'text-amber-300' : 'text-red-300'
                }`}
              >
                {r.carbon} g/kWh
              </span>
            </div>
          ))}
        </div>

        <div className="bg-[#05070a]/70 border border-slate-900 rounded-lg p-3">
          <span className="text-[10px] uppercase font-mono text-slate-400 font-bold block mb-2">
            Routing Intensity Comparison
          </span>
          <div className="w-full h-[180px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData}>
                <XAxis dataKey="name" stroke="#475569" fontSize={10} />
                <YAxis stroke="#475569" fontSize={10} />
                <Tooltip
                  contentStyle={{ backgroundColor: '#05070a', borderColor: '#22d3ee', fontSize: '11px', fontFamily: 'monospace' }}
                />
                <Bar dataKey="carbon" radius={[4, 4, 0, 0]}>
                  {chartData.map((entry) => (
                    <Cell key={entry.name} fill={entry.fill} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      <div className="bg-[#05070a]/70 p-4 rounded-lg border border-cyan-500/15 space-y-3 font-mono">
        <div className="flex items-center justify-between gap-4 text-xs">
          <span className="text-slate-400">Batch Volume Estimate (jobs):</span>
          <input
            type="range"
            min={100}
            max={20000}
            step={100}
            value={opsCount}
            onChange={(e) => setOpsCount(Number(e.target.value))}
            className="flex-1 accent-cyan-500 cursor-pointer"
          />
          <span className="text-cyan-300 font-bold w-16 text-right">{opsCount.toLocaleString()}</span>
        </div>

        <div className="grid grid-cols-2 gap-3 text-xs">
          <div className="bg-[#0a0c14] p-3 rounded border border-slate-900">
            <span className="text-[9px] text-slate-500 uppercase block">Estimated Energy Saved</span>
            <span className="text-base font-bold text-cyan-300">
              {((opsCount * (baseEnergyPerTx - greenEnergyPerTx))).toLocaleString(undefined, { maximumFractionDigits: 0 })} mJ
            </span>
          </div>
          <div className="bg-[#0a0c14] p-3 rounded border border-slate-900">
            <span className="text-[9px] text-slate-500 uppercase block">Est. Carbon Reduction</span>
            <span className="text-base font-bold text-emerald-300">
              {calbEnabled ? `${savingsPct.toFixed(1)}%` : '0.0%'}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}

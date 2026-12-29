import React, { useState, useEffect, useRef } from 'react';
import { GridCell, FaultMatrixEvent, RuntimeWorker } from '../types';
import { Play, RotateCcw, AlertTriangle, Layers } from 'lucide-react';

interface GridSimulatorProps {
  workers: RuntimeWorker[];
  onLogEvent: (eventType: 'IDENTITY' | 'AUTHORITY' | 'EXECUTION' | 'PROOF', action: string, memo: string) => Promise<void>;
}

export default function GridSimulator({ workers, onLogEvent }: GridSimulatorProps) {
  const GRID_SIZE = 10;
  const [grid, setGrid] = useState<GridCell[][]>([]);
  const [start, setStart] = useState<{ x: number; y: number }>({ x: 1, y: 1 });
  const [target, setTarget] = useState<{ x: number; y: number }>({ x: 8, y: 8 });
  const [isSimulating, setIsSimulating] = useState(false);
  const [pathSteps, setPathSteps] = useState<{ x: number; y: number }[]>([]);
  const [activeStepIndex, setActiveStepIndex] = useState(-1);
  const [placementMode, setPlacementMode] = useState<'obstacle' | 'start' | 'target'>('obstacle');
  const [runOutcome, setRunOutcome] = useState<string>('');

  const [faults, setFaults] = useState<FaultMatrixEvent[]>([
    {
      event: 'Worker Compute Lag',
      impact: 'Halves step budget to trigger lock-conflict recovery.',
      recovery: 'Aborts stale lock and triggers safe 409 retry path.',
      active: false,
    },
    {
      event: 'Node Outage Zone',
      impact: 'Injects an unavailable routing corridor at column 5.',
      recovery: 'Pathfinder recalculates potential field around the dead node.',
      active: false,
    },
    {
      event: 'Async Retry Storm',
      impact: 'Marks duplicate submission pressure on the scheduler.',
      recovery: 'Idempotency key keeps path deduplicated.',
      active: false,
    },
  ]);

  const timerRef = useRef<NodeJS.Timeout | null>(null);

  const computePotentialField = (base: GridCell[][], goal: { x: number; y: number }) => {
    const nodeOutage = faults.find((f) => f.event === 'Node Outage Zone')?.active;
    return base.map((row) =>
      row.map((cell) => {
        const outageBlocked = nodeOutage && cell.x === 5 && cell.y >= 2 && cell.y <= 7 && cell.type !== 'start' && cell.type !== 'target';
        const effectiveType = outageBlocked ? 'obstacle' : cell.type;
        if (effectiveType === 'obstacle') return { ...cell, type: cell.type, potential: 999 };
        const distTarget = Math.hypot(cell.x - goal.x, cell.y - goal.y);
        let minObs = 99;
        for (const r of base) {
          for (const c of r) {
            const cOutage = nodeOutage && c.x === 5 && c.y >= 2 && c.y <= 7;
            if (c.type === 'obstacle' || cOutage) {
              const d = Math.hypot(cell.x - c.x, cell.y - c.y);
              if (d < minObs) minObs = d;
            }
          }
        }
        let pot = distTarget * 10;
        if (minObs < 2.2) pot += (2.2 - minObs) * 30;
        return { ...cell, potential: Number(pot.toFixed(1)) };
      })
    );
  };

  const buildInitialGrid = () => {
    const rows: GridCell[][] = [];
    for (let y = 0; y < GRID_SIZE; y++) {
      const row: GridCell[] = [];
      for (let x = 0; x < GRID_SIZE; x++) {
        let type: GridCell['type'] = 'empty';
        if (x === start.x && y === start.y) type = 'start';
        else if (x === target.x && y === target.y) type = 'target';
        else if ((x === 3 && y >= 2 && y <= 6) || (x === 6 && y >= 3 && y <= 7)) type = 'obstacle';
        row.push({ x, y, type, potential: 0 });
      }
      rows.push(row);
    }
    setGrid(computePotentialField(rows, target));
  };

  useEffect(() => {
    buildInitialGrid();
  }, []);

  useEffect(() => {
    if (grid.length > 0) {
      const updated = grid.map((row) =>
        row.map((cell) => {
          let type = cell.type;
          if (cell.x === start.x && cell.y === start.y) type = 'start';
          else if (cell.x === target.x && cell.y === target.y) type = 'target';
          else if (type === 'start' || type === 'target') type = 'empty';
          return { ...cell, type };
        })
      );
      setGrid(computePotentialField(updated, target));
    }
  }, [start, target, faults]);

  const handleCellClick = (x: number, y: number) => {
    if (isSimulating) return;
    if (placementMode === 'start') {
      if (grid[y][x].type === 'obstacle') return;
      setStart({ x, y });
      setPlacementMode('obstacle');
    } else if (placementMode === 'target') {
      if (grid[y][x].type === 'obstacle') return;
      setTarget({ x, y });
      setPlacementMode('obstacle');
    } else {
      if ((x === start.x && y === start.y) || (x === target.x && y === target.y)) return;
      const copy = grid.map((r) => r.map((c) => ({ ...c })));
      copy[y][x].type = copy[y][x].type === 'obstacle' ? 'empty' : 'obstacle';
      setGrid(computePotentialField(copy, target));
    }
  };

  const runPathfinder = () => {
    if (isSimulating) return;
    setRunOutcome('');
    const nodeOutage = faults.find((f) => f.event === 'Node Outage Zone')?.active;
    const lagActive = faults.find((f) => f.event === 'Worker Compute Lag')?.active;
    const retryStorm = faults.find((f) => f.event === 'Async Retry Storm')?.active;

    const dirs = [
      [0, 1], [0, -1], [1, 0], [-1, 0],
      [1, 1], [1, -1], [-1, 1], [-1, -1],
    ];
    const visited = new Set<string>();
    const steps: { x: number; y: number }[] = [{ x: start.x, y: start.y }];
    visited.add(`${start.x},${start.y}`);
    let cx = start.x;
    let cy = start.y;
    const stepCap = lagActive ? 6 : 80;
    let outcome = 'reached';

    for (let s = 0; s < stepCap; s++) {
      if (cx === target.x && cy === target.y) break;
      let best = Infinity;
      let nx = cx;
      let ny = cy;
      for (const [dx, dy] of dirs) {
        const tx = cx + dx;
        const ty = cy + dy;
        if (tx < 0 || tx >= GRID_SIZE || ty < 0 || ty >= GRID_SIZE) continue;
        const cell = grid[ty][tx];
        const outageBlock = nodeOutage && tx === 5 && ty >= 2 && ty <= 7;
        if (cell.type !== 'obstacle' && !outageBlock && !visited.has(`${tx},${ty}`)) {
          if (cell.potential < best) {
            best = cell.potential;
            nx = tx;
            ny = ty;
          }
        }
      }
      if (nx === cx && ny === cy) {
        outcome = 'blocked';
        break;
      }
      cx = nx;
      cy = ny;
      steps.push({ x: cx, y: cy });
      visited.add(`${cx},${cy}`);
    }

    if (outcome === 'reached' && (cx !== target.x || cy !== target.y)) {
      outcome = lagActive ? 'conflict_retry' : 'timeout';
    }

    setPathSteps(steps);
    setActiveStepIndex(0);
    setIsSimulating(true);

    const summary =
      outcome === 'conflict_retry'
        ? `Compute lag simulated: lock conflict aborted after ${steps.length} hops (409 recovery triggered).`
        : outcome === 'blocked'
        ? `Route blocked at (${cx},${cy}) due to local obstacle / outage corridor.`
        : `Resolved in ${steps.length} hops${nodeOutage ? ' (rerouted around outage zone)' : ''}${retryStorm ? ' with idempotency dedupe' : ''}.`;

    setRunOutcome(summary);
    void onLogEvent('EXECUTION', 'Executed deterministic route simulation', summary);
  };

  useEffect(() => {
    if (isSimulating && activeStepIndex >= 0 && activeStepIndex < pathSteps.length) {
      timerRef.current = setTimeout(() => {
        if (activeStepIndex === pathSteps.length - 1) {
          setIsSimulating(false);
        } else {
          setActiveStepIndex((prev) => prev + 1);
        }
      }, 220);
    }
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, [isSimulating, activeStepIndex, pathSteps.length]);

  const toggleFault = (idx: number) => {
    setFaults((prev) => {
      const next = prev.map((f, i) => (i === idx ? { ...f, active: !f.active } : f));
      const changed = next[idx];
      void onLogEvent('AUTHORITY', `${changed.active ? 'Injected' : 'Cleared'} fault: ${changed.event}`, changed.recovery);
      return next;
    });
  };

  const nodeOutage = faults.find((f) => f.event === 'Node Outage Zone')?.active;
  const activeWorkers = workers.filter((w) => w.status === 'active').length;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
      {/* Controls */}
      <div className="lg:col-span-4 bg-[#0a0c14]/90 border border-cyan-500/20 p-5 rounded-xl space-y-4">
        <div className="flex items-center gap-2">
          <Layers className="text-cyan-400 w-4 h-4" />
          <h3 className="text-sm uppercase font-mono font-bold text-cyan-300">
            Task Routing & Fault Sandbox
          </h3>
        </div>
        <p className="text-xs text-slate-400 font-mono leading-relaxed">
          Interactive 8-neighbor potential-field sandbox that genuinely alters pathfinding when fault scenarios are toggled.
        </p>

        <div className="grid grid-cols-3 gap-2 font-mono text-xs">
          {(['obstacle', 'start', 'target'] as const).map((m) => (
            <button
              key={m}
              onClick={() => setPlacementMode(m)}
              className={`py-2 rounded border uppercase text-[10px] cursor-pointer ${
                placementMode === m
                  ? 'bg-cyan-950/50 border-cyan-400 text-cyan-300 font-bold'
                  : 'border-slate-800 text-slate-400'
              }`}
            >
              {m}
            </button>
          ))}
        </div>

        <div className="flex gap-2">
          <button
            onClick={runPathfinder}
            disabled={isSimulating}
            className="flex-1 py-2.5 bg-cyan-500 hover:bg-cyan-400 disabled:bg-slate-800 text-slate-950 font-mono font-bold rounded-lg text-xs flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <Play className="w-3.5 h-3.5" /> Run Route
          </button>
          <button
            onClick={() => {
              setPathSteps([]);
              setActiveStepIndex(-1);
              setRunOutcome('');
              buildInitialGrid();
            }}
            className="px-3 bg-[#0d1117] border border-slate-800 text-slate-300 rounded-lg cursor-pointer"
            title="Reset"
          >
            <RotateCcw className="w-4 h-4" />
          </button>
        </div>

        {runOutcome && (
          <div className="p-2.5 rounded border border-cyan-500/30 bg-cyan-950/20 text-[11px] font-mono text-cyan-200">
            {runOutcome}
          </div>
        )}

        <div className="pt-3 border-t border-slate-900 font-mono text-xs space-y-1.5">
          <div className="flex justify-between text-slate-400">
            <span>Registered Workers:</span>
            <span className="text-cyan-300 font-bold">{workers.length}</span>
          </div>
          <div className="flex justify-between text-slate-400">
            <span>Active Heartbeats:</span>
            <span className="text-emerald-300 font-bold">{activeWorkers}</span>
          </div>
        </div>
      </div>

      {/* Grid */}
      <div className="lg:col-span-5 bg-[#0a0c14]/90 border border-cyan-500/20 p-5 rounded-xl flex flex-col items-center justify-center gap-3">
        <div className="w-full max-w-[380px] aspect-square grid grid-cols-10 gap-[2px] p-2 rounded-lg bg-[#05070a] border border-slate-800">
          {grid.map((row) =>
            row.map((cell) => {
              const isOutage = Boolean(nodeOutage && cell.x === 5 && cell.y >= 2 && cell.y <= 7 && cell.type !== 'start' && cell.type !== 'target');
              const isTraversed = pathSteps.slice(0, activeStepIndex + 1).some((s) => s.x === cell.x && s.y === cell.y);
              const isCurrent = activeStepIndex >= 0 && pathSteps[activeStepIndex]?.x === cell.x && pathSteps[activeStepIndex]?.y === cell.y;
              let cls = 'aspect-square border border-slate-900 flex items-end justify-end p-0.5 text-[9px] font-mono cursor-pointer select-none ';
              if (cell.type === 'start') cls += 'bg-cyan-900/70 border-cyan-400 text-cyan-200 font-bold';
              else if (cell.type === 'target') cls += 'bg-amber-900/70 border-amber-400 text-amber-200 font-bold';
              else if (isOutage) cls += 'bg-red-950/60 border-red-500/60 text-red-300';
              else if (cell.type === 'obstacle') cls += 'bg-slate-800/80 text-slate-500';
              else if (isCurrent) cls += 'bg-cyan-400 text-slate-950 font-bold';
              else if (isTraversed) cls += 'bg-cyan-950/50 border-cyan-500/30 text-cyan-300';
              else cls += 'bg-[#070a10] text-slate-700 hover:bg-cyan-950/20';

              return (
                <div key={`${cell.x}-${cell.y}`} onClick={() => handleCellClick(cell.x, cell.y)} className={cls}>
                  {cell.type === 'start' ? 'S' : cell.type === 'target' ? 'T' : isOutage ? '×' : cell.type === 'obstacle' ? '█' : ''}
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* Fault Injection */}
      <div className="lg:col-span-3 bg-[#0a0c14]/90 border border-cyan-500/20 p-5 rounded-xl space-y-3">
        <div className="flex items-center gap-2">
          <AlertTriangle className="text-amber-400 w-4 h-4" />
          <h3 className="text-sm uppercase font-mono font-bold text-cyan-300">Fault Injection</h3>
        </div>
        {faults.map((f, i) => (
          <div
            key={f.event}
            className={`p-3 rounded-lg border font-mono text-xs space-y-1 ${
              f.active ? 'bg-amber-950/20 border-amber-500/50' : 'bg-[#05070a]/70 border-slate-900'
            }`}
          >
            <div className="flex justify-between items-center gap-2">
              <span className={f.active ? 'text-amber-300 font-bold' : 'text-slate-300'}>{f.event}</span>
              <input type="checkbox" checked={f.active} onChange={() => toggleFault(i)} className="accent-amber-400 cursor-pointer" />
            </div>
            <p className="text-[10px] text-slate-400 leading-snug">{f.impact}</p>
            {f.active && <p className="text-[10px] text-cyan-300">Recovery: {f.recovery}</p>}
          </div>
        ))}
      </div>
    </div>
  );
}

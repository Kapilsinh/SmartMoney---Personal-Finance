import { useRef, useState } from 'react';

interface RulerDialSliderProps {
  label: string;
  value: number;
  onChange: (val: number) => void;
  min: number;
  max: number;
  step?: number;
  prefix?: string;
  suffix?: string;
  presets?: { label: string; value: number }[];
}

function formatTickValue(val: number): string {
  if (val >= 10000000) return `${Number((val / 10000000).toFixed(1))}Cr`;
  if (val >= 100000) return `${Number((val / 100000).toFixed(1))}L`;
  if (val >= 10000) return `${Number((val / 1000).toFixed(1))}k`;
  if (Number.isInteger(val)) return String(val);
  return val.toFixed(1).replace(/\.0$/, '');
}

/**
 * Interactive horizontal ruler / tick-dial slider inspired by Quick SIP:
 * Drag left/right on the ruler, click any flanking tick mark, use the range bar,
 * or type an exact value directly in the pill input.
 */
export function RulerDialSlider({
  label,
  value,
  onChange,
  min,
  max,
  step = 1,
  prefix = '',
  suffix = '',
  presets,
}: RulerDialSliderProps) {
  const dragRef = useRef<{ startX: number; startVal: number } | null>(null);
  const [dragging, setDragging] = useState(false);

  const clampAndSnap = (raw: number) => {
    const decimals = (String(step).split('.')[1] || '').length;
    const snapped = Math.round(raw / step) * step;
    const fixed = Number(snapped.toFixed(decimals));
    return Math.min(max, Math.max(min, fixed));
  };

  // Show 7 ruler ticks centered around the current value: -3..+3 * step
  const ticks = [-3, -2, -1, 0, 1, 2, 3].map((offset) => {
    const candidate = clampAndSnap(value + offset * step);
    const outOfRange = value + offset * step < min - step * 0.01 || value + offset * step > max + step * 0.01;
    return { offset, val: candidate, outOfRange };
  });

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('button')) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = { startX: e.clientX, startVal: value };
    setDragging(true);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragRef.current) return;
    const dx = dragRef.current.startX - e.clientX;
    const stepsMoved = Math.round(dx / 28);
    if (stepsMoved !== 0) {
      const next = clampAndSnap(dragRef.current.startVal + stepsMoved * step);
      if (next !== value) onChange(next);
    }
  };

  const handlePointerUp = () => {
    dragRef.current = null;
    setDragging(false);
  };

  return (
    <div className="space-y-1.5 rounded-2xl bg-white/80 dark:bg-slate-900/65 border border-black/6 dark:border-white/10 p-3.5 shadow-2xs">
      <div className="flex items-center justify-between gap-2">
        <label className="text-xs font-semibold text-sky-800 dark:text-sky-300">
          {label}
        </label>
        <div className="flex items-center gap-1 rounded-xl bg-slate-100/90 dark:bg-slate-800/90 border border-black/6 dark:border-white/10 px-2.5 py-1 focus-within:border-emerald-500">
          {prefix && (
            <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
              {prefix}
            </span>
          )}
          <input
            type="number"
            min={0}
            max={max * 10}
            step={step}
            value={Number.isFinite(value) ? value : 0}
            onChange={(e) => {
              const parsed = Number(e.target.value);
              onChange(Number.isFinite(parsed) ? Math.max(0, parsed) : 0);
            }}
            className="w-24 text-right bg-transparent text-xs font-mono font-bold tabular-nums text-[#111318] dark:text-white focus:outline-none"
          />
          {suffix && (
            <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
              {suffix}
            </span>
          )}
        </div>
      </div>

      {/* Tactile Horizontal Ruler Tick-Dial */}
      <div
        role="group"
        aria-label={`${label} ruler dial`}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        className={`relative select-none touch-none rounded-xl bg-slate-50/90 dark:bg-slate-950/60 border border-slate-200/70 dark:border-slate-800 px-2 pt-2.5 pb-1.5 transition-colors ${
          dragging ? 'cursor-grabbing border-emerald-400/70' : 'cursor-grab hover:border-slate-300 dark:hover:border-slate-700'
        }`}
      >
        <div className="grid grid-cols-7 items-start">
          {ticks.map((tick) => {
            const isCenter = tick.offset === 0;
            return (
              <button
                key={tick.offset}
                type="button"
                disabled={tick.outOfRange}
                onClick={() => !tick.outOfRange && onChange(tick.val)}
                className={`flex flex-col items-center gap-1 focus:outline-none ${
                  tick.outOfRange
                    ? 'opacity-15 cursor-default'
                    : isCenter
                      ? 'opacity-100'
                      : 'opacity-65 hover:opacity-100'
                }`}
              >
                <span
                  className={`rounded-full transition-all ${
                    isCenter
                      ? 'w-[3px] h-6 bg-emerald-500 shadow-[0_0_8px_rgba(16,185,129,0.45)]'
                      : 'w-[1.5px] h-4 bg-slate-300 dark:bg-slate-600 mt-1'
                  }`}
                />
                <span
                  className={`text-[10px] font-mono tabular-nums leading-none ${
                    isCenter
                      ? 'font-extrabold text-[#111318] dark:text-white'
                      : 'font-medium text-slate-500 dark:text-slate-400'
                  }`}
                >
                  {tick.outOfRange ? '·' : formatTickValue(tick.val)}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Smooth scrub bar for large range jumps */}
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={Math.min(max, Math.max(min, value))}
        onChange={(e) => onChange(Number(e.target.value))}
        className="w-full h-1.5 accent-emerald-600 cursor-pointer"
        aria-label={`${label} slider`}
      />

      {presets && presets.length > 0 && (
        <div className="flex flex-wrap gap-1.5 pt-0.5">
          {presets.map((p) => (
            <button
              key={p.label}
              type="button"
              onClick={() => onChange(p.value)}
              className={`px-2.5 py-0.5 rounded-full text-[10px] font-semibold transition-colors ${
                value === p.value
                  ? 'bg-[#111318] text-white dark:bg-[#fae46e] dark:text-[#111318]'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
              }`}
            >
              {p.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

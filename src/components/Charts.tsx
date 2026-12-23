import { useId, useState } from 'react';
import { formatINR, formatINRCompact } from '../utils/formatters';

export interface DonutSlice {
  label: string;
  value: number;
  color: string;
}

export function DonutChart({
  slices,
  centerLabel,
  centerValue,
  masked = false,
}: {
  slices: DonutSlice[];
  centerLabel: string;
  centerValue: string;
  masked?: boolean;
}) {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const validSlices = slices.filter((s) => s.value > 0);
  const total = validSlices.reduce((sum, s) => sum + s.value, 0);

  if (total <= 0) {
    return (
      <div className="flex flex-col items-center justify-center py-10 text-sm text-slate-500 dark:text-slate-400">
        No allocation data available for this period.
      </div>
    );
  }

  const radius = 64;
  const circumference = 2 * Math.PI * radius;
  let cumulativePct = 0;

  const activeSlice = hoveredIdx !== null ? validSlices[hoveredIdx] : null;

  return (
    <div className="flex flex-col sm:flex-row items-center gap-6">
      <div className="relative w-44 h-44 shrink-0 flex items-center justify-center">
        <svg viewBox="0 0 160 160" className="w-full h-full -rotate-90">
          <circle
            cx="80"
            cy="80"
            r={radius}
            fill="none"
            stroke="currentColor"
            strokeWidth="20"
            className="text-slate-100 dark:text-slate-800"
          />
          {validSlices.map((slice, idx) => {
            const pct = slice.value / total;
            const dashLength = pct * circumference;
            const dashOffset = -cumulativePct * circumference;
            cumulativePct += pct;
            const isHovered = hoveredIdx === idx;
            return (
              <circle
                key={slice.label}
                cx="80"
                cy="80"
                r={radius}
                fill="none"
                stroke={slice.color}
                strokeWidth={isHovered ? 24 : 20}
                strokeDasharray={`${Math.max(0, dashLength - 1.5)} ${circumference}`}
                strokeDashoffset={dashOffset}
                className="transition-all duration-150 cursor-pointer"
                onMouseEnter={() => setHoveredIdx(idx)}
                onMouseLeave={() => setHoveredIdx(null)}
              />
            );
          })}
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center text-center pointer-events-none px-4">
          <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400 truncate max-w-[100px]">
            {activeSlice ? activeSlice.label : centerLabel}
          </span>
          <span className="text-sm font-bold text-slate-900 dark:text-slate-100 tabular-nums mt-0.5">
            {activeSlice ? formatINRCompact(activeSlice.value, masked) : centerValue}
          </span>
        </div>
      </div>

      <div className="flex-1 w-full space-y-2.5">
        {validSlices.map((slice, idx) => {
          const pct = Math.round((slice.value / total) * 100);
          return (
            <button
              key={slice.label}
              type="button"
              onMouseEnter={() => setHoveredIdx(idx)}
              onMouseLeave={() => setHoveredIdx(null)}
              onClick={() => setHoveredIdx(hoveredIdx === idx ? null : idx)}
              className={`w-full flex items-center justify-between text-left text-xs py-1 px-2 rounded-lg transition-colors ${
                hoveredIdx === idx
                  ? 'bg-slate-100 dark:bg-slate-800/80'
                  : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
              }`}
            >
              <span className="flex items-center gap-2 min-w-0">
                <span
                  className="w-2.5 h-2.5 rounded-sm shrink-0"
                  style={{ backgroundColor: slice.color }}
                />
                <span className="text-slate-700 dark:text-slate-300 truncate">{slice.label}</span>
              </span>
              <span className="font-mono tabular-nums text-slate-900 dark:text-slate-100 font-medium shrink-0 ml-3">
                {formatINR(slice.value, false, masked)} <span className="text-slate-400">({pct}%)</span>
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

export interface BarGroupItem {
  label: string;
  series: { name: string; value: number; color: string }[];
}

export function BarComparisonChart({
  data,
  masked = false,
  height = 190,
}: {
  data: BarGroupItem[];
  masked?: boolean;
  height?: number;
}) {
  const [hoveredGroup, setHoveredGroup] = useState<number | null>(null);

  if (data.length === 0) {
    return (
      <div className="py-10 text-center text-sm text-slate-500 dark:text-slate-400">
        No comparison data available.
      </div>
    );
  }

  const maxVal = Math.max(
    1,
    ...data.flatMap((g) => g.series.map((s) => s.value))
  );

  return (
    <div className="w-full">
      <div className="flex flex-wrap items-center gap-4 mb-3 text-xs text-slate-600 dark:text-slate-400">
        {data[0]?.series.map((s) => (
          <span key={s.name} className="flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-sm" style={{ backgroundColor: s.color }} />
            {s.name}
          </span>
        ))}
      </div>

      <div
        className="relative grid gap-2 items-end pt-6 border-b border-slate-200 dark:border-slate-800"
        style={{
          gridTemplateColumns: `repeat(${data.length}, minmax(0, 1fr))`,
          height: `${height}px`,
        }}
      >
        {data.map((group, idx) => {
          const isHovered = hoveredGroup === idx;
          return (
            <div
              key={group.label}
              onMouseEnter={() => setHoveredGroup(idx)}
              onMouseLeave={() => setHoveredGroup(null)}
              className="relative h-full flex flex-col justify-end items-center group"
            >
              {isHovered && (
                <div className="absolute -top-2 left-1/2 -translate-x-1/2 z-20 bg-slate-900 dark:bg-slate-800 text-white text-[11px] rounded-lg px-2.5 py-1.5 shadow-lg whitespace-nowrap pointer-events-none border border-slate-700">
                  <div className="font-semibold mb-0.5">{group.label}</div>
                  {group.series.map((s) => (
                    <div key={s.name} className="flex items-center justify-between gap-3 tabular-nums">
                      <span className="text-slate-300">{s.name}:</span>
                      <span>{formatINRCompact(s.value, masked)}</span>
                    </div>
                  ))}
                </div>
              )}

              <div className="w-full flex items-end justify-center gap-1.5 h-[calc(100%-24px)] px-1">
                {group.series.map((s, sIdx) => {
                  const pct = s.value > 0 ? Math.max(4, Math.round((s.value / maxVal) * 100)) : 0;
                  const isHatchedActive = idx === data.length - 1 && sIdx === 0;
                  return (
                    <div
                      key={s.name}
                      className={`flex-1 max-w-[24px] rounded-t-md transition-opacity duration-150 ${
                        isHatchedActive ? 'hatched-bar' : ''
                      }`}
                      style={{
                        height: `${pct}%`,
                        backgroundColor: isHatchedActive ? undefined : s.color,
                        opacity: hoveredGroup === null || isHovered ? (isHatchedActive ? 1 : 0.85) : 0.4,
                      }}
                    />
                  );
                })}
              </div>
              <span
                className={`text-[11px] mt-1.5 truncate max-w-full ${
                  idx === data.length - 1
                    ? 'font-semibold text-slate-900 dark:text-slate-100'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                {group.label}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export interface TrendPoint {
  label: string;
  primary: number;
  secondary?: number;
}

export function TrendLineChart({
  points,
  primaryLabel,
  secondaryLabel,
  primaryColor = '#059669',
  secondaryColor = '#64748b',
  masked = false,
}: {
  points: TrendPoint[];
  primaryLabel: string;
  secondaryLabel?: string;
  primaryColor?: string;
  secondaryColor?: string;
  masked?: boolean;
}) {
  const [activeIdx, setActiveIdx] = useState<number | null>(null);
  const gradientId = useId().replace(/:/g, '');

  if (points.length === 0) {
    return (
      <div className="py-10 text-center text-sm text-slate-500 dark:text-slate-400">
        No trend history recorded yet.
      </div>
    );
  }

  const width = 560;
  const height = 180;
  const padX = 28;
  const padY = 20;

  const allVals = points.flatMap((p) =>
    p.secondary !== undefined ? [p.primary, p.secondary] : [p.primary]
  );
  const rawMin = Math.min(...allVals);
  const rawMax = Math.max(...allVals);
  const minVal = rawMin < 0 ? rawMin * 1.08 : rawMin * 0.92;
  const maxValCandidate = rawMax < 0 ? rawMax * 0.92 : rawMax * 1.04;
  const maxVal = Math.max(maxValCandidate, minVal + 1);
  const range = Math.max(1, maxVal - minVal);

  const getX = (i: number) =>
    points.length === 1 ? width / 2 : padX + (i / (points.length - 1)) * (width - padX * 2);
  const getY = (v: number) => height - padY - ((v - minVal) / range) * (height - padY * 2);

  const primaryPath = points
    .map((p, i) => `${i === 0 ? 'M' : 'L'} ${getX(i).toFixed(1)} ${getY(p.primary).toFixed(1)}`)
    .join(' ');

  const areaPath = `${primaryPath} L ${getX(points.length - 1).toFixed(1)} ${(height - padY).toFixed(1)} L ${getX(0).toFixed(1)} ${(height - padY).toFixed(1)} Z`;

  const hasSecondary = points.some((p) => p.secondary !== undefined);
  const secondaryPath = hasSecondary
    ? points
        .map(
          (p, i) =>
            `${i === 0 ? 'M' : 'L'} ${getX(i).toFixed(1)} ${getY(p.secondary ?? p.primary).toFixed(1)}`
        )
        .join(' ')
    : '';

  const hovered = activeIdx !== null ? points[activeIdx] : points[points.length - 1];

  return (
    <div className="w-full">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-2 text-xs">
        <div className="flex items-center gap-4 text-slate-600 dark:text-slate-400">
          <span className="flex items-center gap-1.5">
            <span className="w-3 h-0.5 rounded" style={{ backgroundColor: primaryColor }} />
            {primaryLabel}
          </span>
          {secondaryLabel && hasSecondary && (
            <span className="flex items-center gap-1.5">
              <span className="w-3 h-0.5 rounded border-t border-dashed" style={{ borderColor: secondaryColor }} />
              {secondaryLabel}
            </span>
          )}
        </div>
        {hovered && (
          <div className="font-mono tabular-nums text-slate-800 dark:text-slate-200 font-medium">
            {hovered.label}: {formatINR(hovered.primary, false, masked)}
            {hovered.secondary !== undefined && (
              <span className="text-slate-500 dark:text-slate-400 ml-2">
                vs {formatINR(hovered.secondary, false, masked)}
              </span>
            )}
          </div>
        )}
      </div>

      <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-44 overflow-visible">
        <defs>
          <linearGradient id={`smTrendGrad-${gradientId}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={primaryColor} stopOpacity="0.22" />
            <stop offset="100%" stopColor={primaryColor} stopOpacity="0.01" />
          </linearGradient>
        </defs>

        <line
          x1={padX}
          y1={height - padY}
          x2={width - padX}
          y2={height - padY}
          stroke="currentColor"
          className="text-slate-200 dark:text-slate-800"
        />

        <path d={areaPath} fill={`url(#smTrendGrad-${gradientId})`} />
        {secondaryPath && (
          <path
            d={secondaryPath}
            fill="none"
            stroke={secondaryColor}
            strokeWidth="2"
            strokeDasharray="4 4"
          />
        )}
        <path d={primaryPath} fill="none" stroke={primaryColor} strokeWidth="2.5" strokeLinecap="round" />

        {points.map((p, i) => {
          const cx = getX(i);
          const cy = getY(p.primary);
          const labelStride = points.length > 8 ? Math.ceil(points.length / 8) : 1;
          const showLabel = i === 0 || i === points.length - 1 || i % labelStride === 0;
          return (
            <g key={`${p.label}-${i}`}>
              <circle
                cx={cx}
                cy={cy}
                r={activeIdx === i ? 5.5 : 3.5}
                fill={primaryColor}
                stroke="#ffffff"
                strokeWidth="1.5"
                className="cursor-pointer transition-all"
                onMouseEnter={() => setActiveIdx(i)}
                onMouseLeave={() => setActiveIdx(null)}
              />
              {showLabel && (
                <text
                  x={cx}
                  y={height - 4}
                  textAnchor="middle"
                  className="fill-slate-500 dark:fill-slate-400 text-[10px]"
                >
                  {p.label}
                </text>
              )}
            </g>
          );
        })}
      </svg>
    </div>
  );
}

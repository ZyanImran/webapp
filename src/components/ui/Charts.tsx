import React, { useState } from 'react';
import { formatCurrency } from '../../lib/format';

export interface ChartDatum {
  label: string;
  value: number;
  secondaryValue?: number;
}

interface BarChartProps {
  data: ChartDatum[];
  currencySymbol?: string;
  primaryLabel?: string;
  secondaryLabel?: string;
  height?: number;
}

export function SimpleBarChart({
  data,
  currencySymbol = '৳',
  primaryLabel = 'Revenue',
  secondaryLabel,
  height = 230,
}: BarChartProps) {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  if (data.length === 0) {
    return (
      <div className="h-[230px] flex items-center justify-center text-sm text-slate-400">
        No chart data available for this period.
      </div>
    );
  }

  const maxVal = Math.max(
    1,
    ...data.map((d) => Math.max(d.value, d.secondaryValue ?? 0))
  );

  const width = 640;
  const padLeft = 56;
  const padRight = 16;
  const padTop = 20;
  const padBottom = 34;
  const chartW = width - padLeft - padRight;
  const chartH = height - padTop - padBottom;
  const groupW = chartW / data.length;
  const hasSecondary = Boolean(secondaryLabel);
  const barW = Math.min(30, hasSecondary ? groupW * 0.34 : groupW * 0.54);
  const labelStride = data.length > 10 ? 2 : 1;

  const yTicks = [0, 0.25, 0.5, 0.75, 1];
  const hoveredDatum = hoveredIdx !== null ? data[hoveredIdx] : null;
  const tooltipLeftPct =
    hoveredIdx !== null
      ? Math.min(82, Math.max(18, ((padLeft + hoveredIdx * groupW + groupW / 2) / width) * 100))
      : 50;

  return (
    <div className="relative w-full">
      {hasSecondary && (
        <div className="flex items-center justify-end gap-4 mb-2 text-[11px] text-slate-600">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-sm bg-[#059669]" />
            {primaryLabel}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-sm bg-[#064E3B]" />
            {secondaryLabel}
          </span>
        </div>
      )}

      <div className="relative">
        {hoveredDatum && (
          <div
            style={{ left: `${tooltipLeftPct}%` }}
            className="pointer-events-none absolute -top-2 -translate-x-1/2 z-10 bg-slate-900 text-white rounded-lg px-3 py-2 shadow-lg text-[11px] whitespace-nowrap transition-all duration-100"
          >
            <p className="font-semibold text-slate-100">{hoveredDatum.label}</p>
            <p className="font-mono tabular-nums text-emerald-300 mt-0.5">
              {primaryLabel}: {formatCurrency(hoveredDatum.value, currencySymbol)}
            </p>
            {secondaryLabel && hoveredDatum.secondaryValue !== undefined && (
              <p className="font-mono tabular-nums text-slate-300">
                {secondaryLabel}: {formatCurrency(hoveredDatum.secondaryValue ?? 0, currencySymbol)}
              </p>
            )}
          </div>
        )}

        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="w-full h-auto overflow-visible"
          role="img"
          aria-label={primaryLabel}
        >
          {yTicks.map((t) => {
            const y = padTop + chartH - t * chartH;
            const val = maxVal * t;
            return (
              <g key={t}>
                <line
                  x1={padLeft}
                  x2={width - padRight}
                  y1={y}
                  y2={y}
                  stroke="#e2e8f0"
                  strokeDasharray={t === 0 ? undefined : '3 3'}
                />
                <text
                  x={padLeft - 8}
                  y={y + 4}
                  textAnchor="end"
                  className="fill-slate-400 text-[10px] font-mono"
                >
                  {val >= 1000 ? `${(val / 1000).toFixed(1)}k` : Math.round(val)}
                </text>
              </g>
            );
          })}

          {data.map((d, idx) => {
            const cx = padLeft + idx * groupW + groupW / 2;
            const v1 = Math.max(0, d.value);
            const h1 = v1 > 0 ? Math.max(3, (v1 / maxVal) * chartH) : 0;
            const y1 = padTop + chartH - h1;
            const v2 = Math.max(0, d.secondaryValue ?? 0);
            const h2 = v2 > 0 ? Math.max(3, (v2 / maxVal) * chartH) : 0;
            const y2 = padTop + chartH - h2;
            const isHovered = hoveredIdx === idx;
            const showLabel = idx % labelStride === 0 || idx === data.length - 1;

            return (
              <g
                key={`${d.label}-${idx}`}
                onMouseEnter={() => setHoveredIdx(idx)}
                onMouseLeave={() => setHoveredIdx(null)}
                onFocus={() => setHoveredIdx(idx)}
                onBlur={() => setHoveredIdx(null)}
                tabIndex={0}
                className="cursor-pointer outline-none"
              >
                <rect
                  x={cx - groupW / 2}
                  y={padTop}
                  width={groupW}
                  height={chartH}
                  rx={6}
                  fill={isHovered ? '#f1f5f9' : 'transparent'}
                />
                <rect
                  x={hasSecondary ? cx - barW - 2 : cx - barW / 2}
                  y={y1}
                  width={barW}
                  height={h1}
                  rx={4}
                  fill={isHovered ? '#047857' : '#059669'}
                  className="transition-colors duration-150"
                />
                {hasSecondary && (
                  <rect
                    x={cx + 2}
                    y={y2}
                    width={barW}
                    height={h2}
                    rx={4}
                    fill={isHovered ? '#0f172a' : '#064E3B'}
                    className="transition-colors duration-150"
                  />
                )}
                {showLabel && (
                  <text
                    x={cx}
                    y={height - 10}
                    textAnchor="middle"
                    className={`text-[10px] ${
                      isHovered ? 'fill-slate-900 font-semibold' : 'fill-slate-500'
                    }`}
                  >
                    {d.label}
                  </text>
                )}
              </g>
            );
          })}
        </svg>
      </div>
    </div>
  );
}

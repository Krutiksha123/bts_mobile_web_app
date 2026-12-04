import { BarChart } from 'echarts/charts';
import { GridComponent, LegendComponent, TooltipComponent } from 'echarts/components';
import * as echarts from 'echarts/core';
import { SVGRenderer } from 'echarts/renderers';
import { useEffect, useRef } from 'react';

echarts.use([BarChart, GridComponent, LegendComponent, TooltipComponent, SVGRenderer]);

/** Categorical slots, in fixed order (validated: adjacent and all-pairs CVD-safe for three series). */
export const SERIES = ['#257de0', '#f47230', '#00b894'] as const;
const INK = '#1d2330';
const MUTED = '#6b7385';
const GRID = '#eef0f4';

export interface BarSeries { name: string; values: number[] }

/**
 * Bar chart with a hover tooltip. One series needs no legend (the card title names it);
 * two or more get a legend. Every chart sits next to a table of the same numbers.
 */
export function Bars({ categories, series, horizontal, stacked, height = 240, unit = '', max }: {
  categories: string[]; series: BarSeries[]; horizontal?: boolean; stacked?: boolean; height?: number; unit?: string; max?: number;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const key = JSON.stringify([categories, series, horizontal, stacked, unit, max]);
  useEffect(() => {
    if (!ref.current) return;
    const chart = echarts.init(ref.current, undefined, { renderer: 'svg' });
    const valueAxis = {
      type: 'value' as const, max, minInterval: 1, axisLabel: { color: MUTED, formatter: `{value}${unit}` },
      splitLine: { lineStyle: { color: GRID } }, axisLine: { show: false },
    };
    const catAxis = {
      type: 'category' as const, data: categories, axisTick: { show: false }, axisLine: { lineStyle: { color: '#d5d9e0' } },
      axisLabel: { color: MUTED, hideOverlap: true, ...(horizontal ? { width: 120, overflow: 'truncate' as const } : {}) },
      ...(horizontal ? { inverse: true } : {}),
    };
    const radius = horizontal ? [0, 4, 4, 0] : [4, 4, 0, 0];
    chart.setOption({
      animation: false,
      textStyle: { fontFamily: 'Inter, system-ui, sans-serif', color: INK },
      color: [...SERIES],
      grid: { left: 8, right: 16, top: series.length > 1 ? 34 : 12, bottom: 8, containLabel: true },
      legend: series.length > 1 ? { top: 0, left: 0, icon: 'roundRect', itemWidth: 12, itemHeight: 12, textStyle: { color: INK } } : { show: false },
      tooltip: {
        trigger: 'axis', axisPointer: { type: 'shadow', shadowStyle: { color: 'rgba(15,107,220,0.06)' } },
        valueFormatter: (v: unknown) => `${v}${unit}`, textStyle: { color: INK },
      },
      xAxis: horizontal ? valueAxis : catAxis,
      yAxis: horizontal ? catAxis : valueAxis,
      series: series.map((s, i) => ({
        name: s.name, type: 'bar', data: s.values, stack: stacked ? 'total' : undefined, barMaxWidth: 28,
        // 2px surface gap between neighbouring fills; only the outer end of a stack is rounded.
        itemStyle: { borderRadius: !stacked || i === series.length - 1 ? radius : 0, borderColor: '#fff', borderWidth: series.length > 1 ? 1 : 0 },
        barGap: '12%',
      })),
    });
    const ro = new ResizeObserver(() => chart.resize());
    ro.observe(ref.current);
    return () => { ro.disconnect(); chart.dispose(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return <div ref={ref} style={{ width: '100%', height }} role="img" aria-label={series.map((s) => s.name).join(', ')} />;
}

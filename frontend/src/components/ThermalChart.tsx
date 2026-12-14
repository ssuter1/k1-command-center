import { useEffect, useRef, useState } from "react";
import * as echarts from "echarts";
import type { TelemetryPacket } from "../hooks/useTelemetry";

interface Point {
  timestamp: number;
  nozzle_temp: number | null;
  nozzle_target: number | null;
  bed_temp: number | null;
  bed_target: number | null;
  chamber_temp: number | null;
  mcu_temp: number | null;
}

export default function ThermalChart({
  packet,
  stale
}: {
  packet: TelemetryPacket | null;
  stale: boolean;
}) {
  const element = useRef<HTMLDivElement>(null);
  const chart = useRef<echarts.ECharts | null>(null);

  const [range, setRange] = useState(3600);
  const [history, setHistory] = useState<Point[]>([]);
  const [live, setLive] = useState<Point[]>([]);
  const [error, setError] = useState(false);

  useEffect(() => {
    if (!element.current) return;

    chart.current = echarts.init(element.current);

    const resize = new ResizeObserver(
      () => chart.current?.resize()
    );

    resize.observe(element.current);

    return () => {
      resize.disconnect();
      chart.current?.dispose();
      chart.current = null;
    };
  }, []);

  useEffect(() => {
    const controller = new AbortController();

    async function load() {
      try {
        const response = await fetch(
          `/api/history?seconds=${range}&limit=10000`,
          { signal: controller.signal }
        );

        if (!response.ok) throw new Error("History unavailable");

        setHistory(await response.json());
        setError(false);
      } catch {
        if (!controller.signal.aborted) setError(true);
      }
    }

    load();
    const timer = setInterval(load, 60000);

    return () => {
      clearInterval(timer);
      controller.abort();
    };
  }, [range]);

  useEffect(() => {
    const t = packet?.telemetry;

    if (!t || stale) return;

    const s = t.status;

    const point: Point = {
      timestamp: t.received_at,
      nozzle_temp: s.extruder?.temperature ?? null,
      nozzle_target: s.extruder?.target ?? null,
      bed_temp: s.heater_bed?.temperature ?? null,
      bed_target: s.heater_bed?.target ?? null,
      chamber_temp:
        s["temperature_sensor chamber_temp"]?.temperature ?? null,
      mcu_temp:
        s["temperature_sensor mcu_temp"]?.temperature ?? null
    };

    setLive(previous => {
      if (previous.at(-1)?.timestamp === point.timestamp) {
        return previous;
      }

      return [...previous, point].slice(-3600);
    });
  }, [packet, stale]);

  useEffect(() => {
    const cutoff = Date.now() / 1000 - range;
    const merged = new Map<number, Point>();

    [...history, ...live].forEach(p => {
      if (p.timestamp >= cutoff) {
        merged.set(p.timestamp, p);
      }
    });

    const points = [...merged.values()].sort(
      (a, b) => a.timestamp - b.timestamp
    );

    const lines: {
      name: string;
      key: keyof Point;
      color: string;
      dashed?: boolean;
    }[] = [
      { name: "Nozzle", key: "nozzle_temp", color: "#fb923c" },
      { name: "Nozzle target", key: "nozzle_target",
        color: "#fdba74", dashed: true },
      { name: "Bed", key: "bed_temp", color: "#facc15" },
      { name: "Bed target", key: "bed_target",
        color: "#fde68a", dashed: true },
      { name: "Chamber", key: "chamber_temp", color: "#22d3ee" },
      { name: "MCU", key: "mcu_temp", color: "#a78bfa" }
    ];

    chart.current?.setOption({
      animation: false,
      backgroundColor: "transparent",
      textStyle: { color: "#94a3b8" },
      tooltip: {
        trigger: "axis",
        backgroundColor: "#111b29",
        borderColor: "#334155",
        textStyle: { color: "#e2e8f0" }
      },
      legend: {
        top: 4,
        textStyle: { color: "#94a3b8" }
      },
      grid: {
        top: 70,
        bottom: 35,
        left: 52,
        right: 24
      },
      xAxis: {
        type: "time",
        axisLabel: { color: "#64748b" }
      },
      yAxis: {
        type: "value",
        name: "°C",
        min: 0,
        splitLine: {
          lineStyle: { color: "#1e293b" }
        }
      },
      series: lines.map(line => ({
        name: line.name,
        type: "line",
        showSymbol: false,
        sampling: "lttb",
        itemStyle: { color: line.color },
        lineStyle: {
          width: line.dashed ? 1 : 2,
          type: line.dashed ? "dashed" : "solid"
        },
        data: points.map(p => [
          p.timestamp * 1000, p[line.key]
        ])
      }))
    });
  }, [history, live, range]);

  return (
    <section className="panel thermal-panel">
      <div className="panel-heading">
        <div>
          <h2>Thermal telemetry</h2>
          <small>Historical + live temperature data</small>
        </div>
        <div className="range-control">
          {[
            [900, "15m"],
            [3600, "1h"],
            [21600, "6h"],
            [86400, "24h"]
          ].map(([seconds, label]) => (
            <button
              key={seconds}
              className={range === seconds ? "active" : ""}
              onClick={() => setRange(Number(seconds))}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {error && <small>Historical data unavailable</small>}

      <div ref={element} className="thermal-chart" />
    </section>
  );
}

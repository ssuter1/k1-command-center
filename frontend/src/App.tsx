import {
  Activity, Printer, Thermometer, Cpu, Gauge,
  Droplets, Radio, Layers, ShieldCheck, Fan
} from "lucide-react";

import { useTelemetry } from "./hooks/useTelemetry";
import ThermalChart from "./components/ThermalChart";
import LiveCamera from "./components/LiveCamera";
import PrintThumbnail from "./components/PrintThumbnail";

function fmt(value: unknown, decimals = 1): string {
  if (
    value === null ||
    value === undefined ||
    value === "" ||
    value === "None"
  ) return "—";

  const n = Number(value);

  return Number.isFinite(n)
    ? n.toFixed(decimals)
    : "—";
}

function duration(seconds: unknown): string {
  if (seconds == null || !Number.isFinite(Number(seconds))) {
    return "—";
  }

  const n = Math.max(0, Math.floor(Number(seconds)));

  return [
    Math.floor(n / 3600),
    Math.floor((n % 3600) / 60),
    n % 60
  ].map(v => String(v).padStart(2, "0")).join(":");
}

function spoolColor(raw: unknown): string {
  const color = String(raw ?? "").slice(-6);
  return /^[0-9a-fA-F]{6}$/.test(color)
    ? `#${color}`
    : "#475569";
}

function Metric({
  label, value, detail, color
}: {
  label: string;
  value: string;
  detail: string;
  color?: string;
}) {
  return (
    <div className="panel metric">
      <div className="eyebrow">{label}</div>
      <div className="metric-value" style={{ color }}>
        {value}
      </div>
      <div className="muted">{detail}</div>
    </div>
  );
}

export default function App() {
  const { packet, transport, stale } = useTelemetry();

  const s = packet?.telemetry?.status ?? {};
  const health = packet?.health;
  const firmware = packet?.telemetry?.firmware ?? {};
  const metadata = packet?.telemetry?.print_metadata;

  const job = s.print_stats ?? {};
  const sd = s.virtual_sdcard ?? {};
  const nozzle = s.extruder ?? {};
  const bed = s.heater_bed ?? {};
  const motion = s.motion_report ?? {};
  const tool = s.toolhead ?? {};
  const system = s.system_stats ?? {};
  const box = s.box ?? {};
  const cfs = box.T1 ?? {};

  const chamber =
    s["temperature_sensor chamber_temp"] ?? {};

  const mcuTemp =
    s["temperature_sensor mcu_temp"] ?? {};

  const progress = Math.max(0, Math.min(
    100, Number(s.display_status?.progress ?? 0) * 100
  ));

  const printing = job.state === "printing";

  const flow = motion.live_extruder_velocity == null
    ? null
    : Math.max(0, Number(motion.live_extruder_velocity))
      * Math.PI * (1.75 / 2) ** 2;

  const filename = job.filename ?? "No print recorded";

  const estimate = filename.match(
    /_(?:(\d+)h)?(?:(\d+)m)?(\d+)s\.gcode$/i
  );

  const filenameEstimate = estimate
    ? Number(estimate[1] ?? 0) * 3600
      + Number(estimate[2] ?? 0) * 60
      + Number(estimate[3] ?? 0)
    : null;

  const estimatedTotal =
    metadata?.filename === filename
      ? metadata?.estimated_seconds ?? filenameEstimate
      : filenameEstimate;

  const activeJob =
    job.state === "printing" || job.state === "paused";

  const elapsed = Number(job.print_duration);

  const remaining =
    !stale &&
    activeJob &&
    estimatedTotal != null &&
    Number.isFinite(elapsed)
      ? Math.max(0, estimatedTotal - elapsed)
      : null;

  const completion =
    remaining != null &&
    job.state === "printing" &&
    remaining > 0
      ? new Date(Date.now() + remaining * 1000)
      : null;

  const thumbnail =
    metadata?.filename === filename
      ? metadata?.thumbnail
      : null;

  const mcus = [
    ["Main board", "mcu"],
    ["Nozzle board", "mcu nozzle_mcu"],
    ["Leveling board", "mcu leveling_mcu"],
    ["Host MCU", "mcu rpi"]
  ];

  return (
    <main className="dashboard">
      <header className="topbar">
        <div className="brand">
          <div className="brand-icon"><Printer size={28} /></div>
          <div>
            <h1>K1 COMMAND CENTER</h1>
            <div className="subtitle">
              CREALITY K1 MAX / TELEMETRY SYSTEM
            </div>
          </div>
        </div>

        <div className="header-status">
          <span className={`status ${stale ? "offline" : "online"}`}>
            <Radio size={15} />
            {stale ? "STALE / OFFLINE" : "LIVE TELEMETRY"}
          </span>
          <span className="muted">v0.1.0</span>
        </div>
      </header>

      {stale && (
        <div className="warning">
          Telemetry unavailable or stale.
          Displayed readings may be outdated.
          {health?.last_error && ` ${health.last_error}`}
        </div>
      )}

      <div className="mission-grid">
      <LiveCamera />
      <section className="panel job-panel">
        <div className="panel-heading">
          <div className="eyebrow">
            <Layers size={16} /> PRINT JOB
          </div>
          <span className={`status ${
            printing && !stale ? "online" : "neutral"
          }`}>
            {String(job.state ?? "unknown").toUpperCase()}
          </span>
        </div>

        <div className="job-preview">
          <PrintThumbnail thumbnail={thumbnail} />
          <div className="job-preview-info">
            <small>CURRENT / LAST MODEL</small>
            <h2 className="filename">{filename}</h2>
          </div>
        </div>

        <div className="progress-heading">
          <div className="progress-value">
            {packet?.telemetry ? fmt(progress) : "—"}%
          </div>
          <div className="muted">
            Layer {sd.layer ?? "—"} / {sd.layer_count ?? "—"}
          </div>
        </div>

        <div className="progress-track">
          <div style={{ width: `${progress}%` }} />
        </div>

        <div className="eta-grid">
          <div className="eta-card">
            <small>EST. TIME REMAINING</small>
            <div className="eta-countdown">
              {remaining === 0 && activeJob
                ? "Over estimate"
                : duration(remaining)}
            </div>
            <small>
              {stale
                ? "Telemetry unavailable"
                : job.state === "paused"
                  ? "Paused"
                  : "Slicer-based estimate"}
            </small>
          </div>

          <div className="eta-card">
            <small>EST. COMPLETION</small>
            <div className="eta-completion">
              {completion
                ? completion.toLocaleTimeString([], {
                    hour: "numeric",
                    minute: "2-digit"
                  })
                : "—"}
            </div>
            <small>
              {completion
                ? completion.toLocaleDateString([], {
                    weekday: "short",
                    month: "short",
                    day: "numeric"
                  })
                : job.state === "paused"
                  ? "Print paused"
                  : "No reliable ETA"}
            </small>
          </div>
        </div>

        <div className="job-details">
          <div>
            <small>PRINT DURATION</small>
            <strong>{duration(job.print_duration)}</strong>
          </div>
          <div>
            <small>SLICER ESTIMATE</small>
            <strong>{duration(estimatedTotal)}</strong>
          </div>
          <div>
            <small>FILAMENT USED</small>
            <strong>{fmt(job.filament_used, 0)} mm</strong>
          </div>
          <div>
            <small>FILE PROGRESS</small>
            <strong>
              {fmt(sd.progress == null
                ? null : sd.progress * 100)}%
            </strong>
          </div>
        </div>
      </section>
      </div>

      <div className="metric-grid">
        <Metric
          label="HOTEND"
          value={`${fmt(nozzle.temperature)}°C`}
          detail={`Target ${fmt(nozzle.target, 0)}°C`}
          color="#fb923c"
        />
        <Metric
          label="BUILD PLATE"
          value={`${fmt(bed.temperature)}°C`}
          detail={`Target ${fmt(bed.target, 0)}°C`}
          color="#facc15"
        />
        <Metric
          label="CHAMBER"
          value={`${fmt(chamber.temperature)}°C`}
          detail="Enclosure temperature"
          color="#22d3ee"
        />
        <Metric
          label="MCU TEMPERATURE"
          value={`${fmt(mcuTemp.temperature)}°C`}
          detail="Printer-reported sensor"
          color="#a78bfa"
        />
      </div>

      <div className="main-grid">
        <ThermalChart packet={packet} stale={stale} />

        <section className="panel">
          <div className="panel-heading">
            <h2><Droplets size={18} /> CFS</h2>
            <span className={`status ${
              cfs.state === "connect" && !stale
                ? "online" : "neutral"
            }`}>
              {cfs.state === "connect"
                ? "CONNECTED" : "UNKNOWN / OFFLINE"}
            </span>
          </div>

          <div className="spool-grid">
            {["A", "B", "C", "D"].map((slot, index) => {
              const color = spoolColor(cfs.color_value?.[index]);

              const material = box.same_material?.find(
                (m: any[]) => m[2]?.includes(`T1${slot}`)
              )?.[3] ?? "Unknown";

              const active = cfs.filament === slot;

              return (
                <div
                  key={slot}
                  className={`spool-slot ${active ? "selected" : ""}`}
                >
                  <svg viewBox="0 0 90 90">
                    <circle cx="45" cy="45" r="40"
                      fill="#253247" stroke="#475569"
                      strokeWidth="2" />
                    {[34, 30, 26, 22, 18].map(r => (
                      <circle key={r}
                        cx="45" cy="45" r={r}
                        fill="none" stroke={color}
                        strokeWidth="3.2" />
                    ))}
                    <circle cx="45" cy="45" r="11"
                      fill="#090e16" stroke="#64748b"
                      strokeWidth="3" />
                  </svg>
                  <strong>1{slot}</strong>
                  <small>{material}</small>
                  {active && <span className="active-spool">ACTIVE</span>}
                </div>
              );
            })}
          </div>

          <div className="cfs-environment">
            <Metric
              label="TEMPERATURE"
              value={`${fmt(cfs.temperature)}°C`}
              detail="CFS enclosure"
              color="#22d3ee"
            />
            <Metric
              label="HUMIDITY"
              value={`${fmt(cfs.dry_and_humidity, 0)}%`}
              detail="Relative humidity"
              color="#60a5fa"
            />
          </div>

          <div className="detail-row">
            <span>Firmware</span>
            <strong>{cfs.version ?? "—"}</strong>
          </div>
          <div className="detail-row">
            <span>Auto refill</span>
            <strong>{box.auto_refill === 1
              ? "Enabled"
              : box.auto_refill === 0 ? "Disabled" : "—"}</strong>
          </div>

          {["filament_sensor", "filament_sensor_2"].map(
            (name, index) => {
              const sensor =
                s[`filament_switch_sensor ${name}`];

              return (
                <div className="detail-row" key={name}>
                  <span>{index === 0 ? "Filament sensor" : "CFS extruder sensor"}</span>
                  <strong className={
                    sensor?.filament_detected ? "cyan" : ""
                  }>
                    {sensor?.filament_detected == null
                      ? "—"
                      : sensor.filament_detected
                        ? "DETECTED" : "EMPTY"}
                  </strong>
                </div>
              );
            }
          )}
        </section>
      </div>

      <div className="metric-grid">
        <Metric
          label="TOOLHEAD VELOCITY"
          value={`${fmt(motion.live_velocity)} mm/s`}
          detail={`Limit ${fmt(tool.max_velocity, 0)} mm/s`}
          color="#22d3ee"
        />
        <Metric
          label="VOLUMETRIC FLOW"
          value={`${fmt(flow, 2)} mm³/s`}
          detail="Calculated, 1.75 mm filament"
          color="#a78bfa"
        />
        <Metric
          label="EXTRUSION VELOCITY"
          value={`${fmt(motion.live_extruder_velocity, 2)} mm/s`}
          detail="Signed commanded velocity"
        />
        <Metric
          label="ACCELERATION LIMIT"
          value={`${fmt(tool.max_accel, 0)} mm/s²`}
          detail="Current Klipper limit"
        />
      </div>

      <div className="diagnostic-grid">
        <section className="panel">
          <div className="panel-heading">
            <h2><Gauge size={18} /> Motion system</h2>
          </div>

          <div className="axis-grid">
            {["X", "Y", "Z"].map((axis, i) => (
              <div key={axis}>
                <small>{axis} AXIS</small>
                <strong>{fmt(motion.live_position?.[i], 2)}</strong>
                <small>mm</small>
              </div>
            ))}
          </div>

          {[
            ["Homed axes", tool.homed_axes || "—"],
            ["Pressure advance", fmt(nozzle.pressure_advance, 3)],
            ["Speed factor", fmt(s.gcode_move?.speed_factor == null
              ? null : s.gcode_move.speed_factor * 100, 0) + "%"],
            ["Toolhead stalls", tool.stalls ?? "—"]
          ].map(([label, value]) => (
            <div className="detail-row" key={label}>
              <span>{label}</span><strong>{value}</strong>
            </div>
          ))}
        </section>

        <section className="panel">
          <div className="panel-heading">
            <h2><Fan size={18} /> Cooling & heaters</h2>
          </div>

          {[
            ["Hotend heater", nozzle.power],
            ["Bed heater", bed.power],
            ["Hotend fan", s["heater_fan hotend_fan"]?.speed],
            ["Chamber fan", s["temperature_fan chamber_fan"]?.speed],
            ["Fan output 0", s["output_pin fan0"]?.value],
            ["Fan output 1", s["output_pin fan1"]?.value],
            ["Fan output 2", s["output_pin fan2"]?.value]
          ].map(([label, raw]) => {
            const percent = raw == null
              ? null : Math.max(0, Math.min(100, Number(raw) * 100));

            return (
              <div className="power-row" key={label}>
                <span>{label}</span>
                <div className="mini-track">
                  <div style={{ width: `${percent ?? 0}%` }} />
                </div>
                <strong>{fmt(percent, 0)}%</strong>
              </div>
            );
          })}
        </section>

        <section className="panel">
          <div className="panel-heading">
            <h2><Cpu size={18} /> Printer system</h2>
          </div>

          {[
            ["Creality firmware", firmware.creality ?? "—"],
            ["CFS firmware", cfs.version ?? "—"],
            ["Camera firmware", firmware.camera ?? "—"],
            ["Main MCU firmware",
              s.mcu?.mcu_version?.split("-")[0] ?? "—"],
            ["Nozzle MCU firmware",
              s["mcu nozzle_mcu"]?.mcu_version?.split("-")[0] ?? "—"],
            ["Leveling MCU firmware",
              s["mcu leveling_mcu"]?.mcu_version?.split("-")[0] ?? "—"],
            ["Host MCU firmware",
              s["mcu rpi"]?.mcu_version ?? "—"],
            ["Operating system", firmware.os ?? "—"],
            ["Linux kernel", firmware.kernel ?? "—"],
            ["Klipper state", s.webhooks?.state ?? "—"],
            ["System load", fmt(system.sysload, 2)],
            ["Available memory",
              system.memavail == null
                ? "—" : `${fmt(system.memavail / 1024)} MiB`],
            ["Samples received", health?.samples_received ?? "—"],
            ["SSH reconnects", health?.reconnects ?? "—"],
            ["WebSocket", transport ? "Connected" : "Disconnected"],
            ["Collector age", `${fmt(health?.sample_age_seconds, 2)} s`]
          ].map(([label, value]) => (
            <div className="detail-row" key={label}>
              <span>{label}</span><strong>{value}</strong>
            </div>
          ))}
        </section>
      </div>

      <section className="panel">
        <div className="panel-heading">
          <h2><Activity size={18} /> MCU communication</h2>
          <small>Cumulative counters</small>
        </div>

        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                <th>Controller</th>
                <th>Awake</th>
                <th>RTT</th>
                <th>TX bytes</th>
                <th>RX bytes</th>
                <th>Retransmitted bytes</th>
                <th>Invalid bytes</th>
                <th>Stalled bytes</th>
              </tr>
            </thead>
            <tbody>
              {mcus.map(([label, key]) => {
                const m = s[key]?.last_stats ?? {};

                return (
                  <tr key={key}>
                    <td>{label}</td>
                    <td>{fmt(m.mcu_awake == null
                      ? null : m.mcu_awake * 100)}%</td>
                    <td>{fmt(m.srtt == null
                      ? null : m.srtt * 1000, 2)} ms</td>
                    <td>{fmt(m.bytes_write, 0)}</td>
                    <td>{fmt(m.bytes_read, 0)}</td>
                    <td>{fmt(m.bytes_retransmit, 0)}</td>
                    <td>{fmt(m.bytes_invalid, 0)}</td>
                    <td>{fmt(m.stalled_bytes, 0)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      <footer>
        <span><ShieldCheck size={15} /> Read-only telemetry</span>
        <span><Thermometer size={15} /> 1 Hz collection</span>
        <span>Last received: {
          packet?.telemetry
            ? new Date(
                packet.telemetry.received_at * 1000
              ).toLocaleTimeString()
            : "—"
        }</span>
        <span>Creality K1 / CFS</span>
      </footer>
    </main>
  );
}

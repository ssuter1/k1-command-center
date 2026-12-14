import asyncio
import logging
import os
import sqlite3
import time
from pathlib import Path

from .collector import collector

logger = logging.getLogger("k1.database")

DATA_DIR = Path(os.getenv(
    "DATA_DIR", "/opt/k1-command-center/data"
))

DB_PATH = DATA_DIR / "telemetry.db"

SAMPLE_INTERVAL = 10
COMMIT_INTERVAL = 60
RETENTION_DAYS = 90


def connect():
    conn = sqlite3.connect(DB_PATH, timeout=10)
    conn.row_factory = sqlite3.Row
    return conn


def initialize():
    DATA_DIR.mkdir(parents=True, exist_ok=True)

    with connect() as conn:
        conn.execute("PRAGMA journal_mode=WAL")
        conn.execute("PRAGMA synchronous=NORMAL")

        conn.execute("""
            CREATE TABLE IF NOT EXISTS telemetry (
                timestamp REAL PRIMARY KEY,
                print_state TEXT,
                filename TEXT,
                progress REAL,
                layer INTEGER,
                layer_count INTEGER,
                nozzle_temp REAL,
                nozzle_target REAL,
                nozzle_power REAL,
                bed_temp REAL,
                bed_target REAL,
                bed_power REAL,
                chamber_temp REAL,
                mcu_temp REAL,
                cfs_temp REAL,
                cfs_humidity REAL,
                velocity REAL,
                extrusion_velocity REAL,
                volumetric_flow REAL,
                filament_used REAL,
                system_load REAL,
                memory_available_kib INTEGER,
                main_retransmits INTEGER,
                nozzle_retransmits INTEGER,
                leveling_retransmits INTEGER,
                rpi_retransmits INTEGER
            )
        """)

    logger.info("Database initialized: %s", DB_PATH)


def number(value):
    try:
        return float(value)
    except (ValueError, TypeError):
        return None


def extract(sample):
    s = sample["status"]

    job = s.get("print_stats", {})
    sd = s.get("virtual_sdcard", {})
    display = s.get("display_status", {})
    nozzle = s.get("extruder", {})
    bed = s.get("heater_bed", {})
    motion = s.get("motion_report", {})
    system = s.get("system_stats", {})
    cfs = s.get("box", {}).get("T1", {})

    extrusion = number(
        motion.get("live_extruder_velocity")
    )

    flow = (
        max(0, extrusion) * 3.141592653589793
        * (1.75 / 2) ** 2
        if extrusion is not None else None
    )

    def retransmits(name):
        return s.get(name, {}).get(
            "last_stats", {}
        ).get("bytes_retransmit")

    return (
        sample["received_at"],
        job.get("state"),
        job.get("filename"),
        display.get("progress"),
        sd.get("layer"),
        sd.get("layer_count"),
        nozzle.get("temperature"),
        nozzle.get("target"),
        nozzle.get("power"),
        bed.get("temperature"),
        bed.get("target"),
        bed.get("power"),
        s.get(
            "temperature_sensor chamber_temp", {}
        ).get("temperature"),
        s.get(
            "temperature_sensor mcu_temp", {}
        ).get("temperature"),
        number(cfs.get("temperature")),
        number(cfs.get("dry_and_humidity")),
        motion.get("live_velocity"),
        extrusion,
        flow,
        job.get("filament_used"),
        system.get("sysload"),
        system.get("memavail"),
        retransmits("mcu"),
        retransmits("mcu nozzle_mcu"),
        retransmits("mcu leveling_mcu"),
        retransmits("mcu rpi"),
    )


def write_samples(rows):
    if not rows:
        return

    placeholders = ",".join(["?"] * 26)

    with connect() as conn:
        conn.execute("PRAGMA synchronous=NORMAL")
        conn.executemany(
            f"INSERT OR IGNORE INTO telemetry "
            f"VALUES ({placeholders})",
            rows
        )

    logger.info("Committed %d telemetry samples", len(rows))


def prune():
    cutoff = time.time() - RETENTION_DAYS * 86400

    with connect() as conn:
        conn.execute(
            "DELETE FROM telemetry WHERE timestamp < ?",
            (cutoff,)
        )


def history(seconds=3600, limit=10000):
    cutoff = time.time() - seconds

    with connect() as conn:
        rows = conn.execute("""
            SELECT * FROM (
                SELECT * FROM telemetry
                WHERE timestamp >= ?
                ORDER BY timestamp DESC
                LIMIT ?
            )
            ORDER BY timestamp ASC
        """, (cutoff, limit)).fetchall()

    return [dict(row) for row in rows]


async def recorder():
    pending = []
    last_sample = None
    last_commit = time.monotonic()
    last_prune = time.monotonic()

    try:
        while True:
            await asyncio.sleep(SAMPLE_INTERVAL)

            sample = collector.latest

            if (
                sample is not None
                and not collector.health()["stale"]
                and sample["received_at"] != last_sample
            ):
                pending.append(extract(sample))
                last_sample = sample["received_at"]

            now = time.monotonic()

            if now - last_commit >= COMMIT_INTERVAL:
                await asyncio.to_thread(
                    write_samples, list(pending)
                )
                pending.clear()
                last_commit = now

            if now - last_prune >= 3600:
                await asyncio.to_thread(prune)
                last_prune = now

    finally:
        if pending:
            await asyncio.to_thread(
                write_samples, list(pending)
            )

import asyncio
import json
import logging
import os
import time
from pathlib import Path

logger = logging.getLogger("k1.collector")

PRINTER_HOST = os.environ["PRINTER_HOST"]
PRINTER_USER = os.getenv("PRINTER_USER", "root")

SECRETS_DIR = Path(os.getenv(
    "SECRETS_DIR",
    "/opt/k1-command-center/secrets"
))

SSH_KEY = SECRETS_DIR / "id_ecdsa"
KNOWN_HOSTS = SECRETS_DIR / "known_hosts"

READ_TIMEOUT = 15
STALE_TIMEOUT = 5
MAX_RECONNECT_DELAY = 30


class PrinterCollector:

    def __init__(self):
        self.latest = None
        self.last_received = None
        self.last_monotonic = None
        self.connected = False
        self.samples_received = 0
        self.reconnects = 0
        self.last_error = None
        self.started_at = time.monotonic()
        self.process = None

    def ssh_command(self):
        return [
            "ssh",
            "-n",
            "-T",
            "-i", str(SSH_KEY),
            "-o", f"UserKnownHostsFile={KNOWN_HOSTS}",
            "-o", "IdentitiesOnly=yes",
            "-o", "BatchMode=yes",
            "-o", "StrictHostKeyChecking=yes",
            "-o", "ConnectTimeout=5",
            "-o", "ServerAliveInterval=5",
            "-o", "ServerAliveCountMax=2",
            "-o", "ClearAllForwardings=yes",
            "-o", "ForwardAgent=no",
            "-o", "ForwardX11=no",
            f"{PRINTER_USER}@{PRINTER_HOST}",
            "telemetry",
        ]

    def health(self):
        age = (
            time.monotonic() - self.last_monotonic
            if self.last_monotonic is not None
            else None
        )

        return {
            "connected": self.connected,
            "stale": (
                not self.connected
                or age is None
                or age > STALE_TIMEOUT
            ),
            "sample_age_seconds": (
                round(age, 2) if age is not None else None
            ),
            "last_received": self.last_received,
            "samples_received": self.samples_received,
            "reconnects": self.reconnects,
            "last_error": self.last_error,
            "uptime_seconds": round(
                time.monotonic() - self.started_at, 1
            ),
        }

    async def log_stderr(self, stream):
        async for line in stream:
            logger.warning(
                "SSH: %s",
                line.decode(errors="replace").strip()
            )

    async def cleanup(self):
        if self.process is not None:
            if self.process.returncode is None:
                try:
                    self.process.terminate()
                except ProcessLookupError:
                    pass

                try:
                    await asyncio.wait_for(
                        self.process.wait(), timeout=3
                    )
                except asyncio.TimeoutError:
                    try:
                        self.process.kill()
                    except ProcessLookupError:
                        pass
                    await self.process.wait()

            self.process = None

    async def run(self):
        delay = 1

        while True:
            stderr_task = None

            try:
                logger.info(
                    "Connecting to K1 Max at %s", PRINTER_HOST
                )

                self.process = await asyncio.create_subprocess_exec(
                    *self.ssh_command(),
                    stdin=asyncio.subprocess.DEVNULL,
                    stdout=asyncio.subprocess.PIPE,
                    stderr=asyncio.subprocess.PIPE,
                    limit=1024 * 1024,
                )

                stderr_task = asyncio.create_task(
                    self.log_stderr(self.process.stderr)
                )

                while True:
                    line = await asyncio.wait_for(
                        self.process.stdout.readline(),
                        timeout=READ_TIMEOUT,
                    )

                    if not line:
                        raise ConnectionError("SSH stream closed")

                    sample = json.loads(line)

                    if not isinstance(sample, dict):
                        raise ValueError("Invalid telemetry sample")

                    if not isinstance(sample.get("status"), dict):
                        raise ValueError("Missing telemetry status")

                    if not self.connected:
                        logger.info("Telemetry stream established")

                    self.last_received = time.time()
                    self.last_monotonic = time.monotonic()

                    sample["received_at"] = self.last_received

                    self.latest = sample
                    self.connected = True
                    self.samples_received += 1
                    self.last_error = None
                    delay = 1

            except asyncio.CancelledError:
                raise

            except Exception as exc:
                self.last_error = (
                    f"{type(exc).__name__}: {exc}"
                )
                logger.warning(
                    "Collector disconnected: %s", self.last_error
                )

            finally:
                self.connected = False
                await self.cleanup()

                if stderr_task is not None:
                    stderr_task.cancel()
                    await asyncio.gather(
                        stderr_task, return_exceptions=True
                    )

            self.reconnects += 1

            logger.info("Reconnecting in %s seconds", delay)
            await asyncio.sleep(delay)

            delay = min(delay * 2, MAX_RECONNECT_DELAY)


collector = PrinterCollector()

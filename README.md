# K1 Command Center

A self-hosted, read-only observability and monitoring platform
for the Creality K1 Max and Creality Filament System (CFS).

Built for printer enthusiasts who want detailed real-time
telemetry without replacing the stock Creality firmware.

## Screenshots

### Mission Control

![K1 Command Center Dashboard](docs/images/dashboard.webp)

### Thermal Telemetry and Diagnostics

![Printer Diagnostics](docs/images/diagnostics.webp)
## Features

- Live printer camera with fullscreen and snapshot support
- Current print thumbnail extracted directly from G-code
- Estimated completion time and remaining-time countdown
- Real-time hotend, bed, chamber and MCU temperatures
- Historical temperature charts
- CFS filament slot visualization and environmental monitoring
- Live toolhead position, velocity and extrusion telemetry
- Estimated volumetric flow
- Heater power and cooling fan monitoring
- MCU communication diagnostics
- Printer firmware and operating system inventory
- Persistent SQLite telemetry storage
- Automatic SSH and WebSocket reconnection
- Responsive dark-mode dashboard

## Architecture

```mermaid
flowchart LR
    subgraph Printer["Creality K1 Max"]
        K[Klipper Unix Socket]
        A[Read-only Python Agent]
        C[Native MJPEG Camera]
        G[G-code Metadata]
        K --> A
        G --> A
    end

    subgraph Docker["Docker Host"]
        B[FastAPI Collector]
        D[(SQLite)]
        N[NGINX]
        F[React / ECharts]
        B --> D
        B --> N
        N --> F
    end

    A -->|Restricted SSH| B
    C -->|MJPEG / JPEG| N
    F --> U[Web Browser]
```

## Tested Environment

| Component | Configuration |
|---|---|
| Printer | Creality K1 Max |
| Printer firmware | 2.3.5.34 |
| CFS firmware | 1.1.3 |
| Printer OS | Buildroot 2020.02.1 |
| Camera | Native 720p MJPEG |
| Dashboard host | Raspberry Pi 5 |
| Host OS | Debian 13 |
| Deployment | Docker Compose |

Other Creality models and firmware versions may work but
have not yet been validated.

## Requirements

- Root-enabled Creality K1 Max
- Existing administrative SSH access to the printer
- Linux Docker host
- Docker Engine and Docker Compose
- Python 3, OpenSSH client and Git on the Docker host
- Network connectivity between the host and printer

## Installation

Clone the repository:

```bash
git clone https://github.com/ssuter1/k1-command-center.git
cd k1-command-center
cp .env.example .env
```

Edit `.env` to match your printer IP address, dashboard
listening address, port and time zone.

Verify the printer's SSH host key using a trusted source,
then enroll it in the project's dedicated known_hosts file.

```bash
mkdir -p secrets data
chmod 700 secrets

ssh -o UserKnownHostsFile="$PWD/secrets/known_hosts" \
    -o StrictHostKeyChecking=ask \
    root@PRINTER_IP
```

Install the telemetry agent:

```bash
./scripts/install-agent.sh PRINTER_IP
```

If administrative access requires a specific SSH key:

```bash
./scripts/install-agent.sh PRINTER_IP /path/to/admin/key
```

Start the dashboard:

```bash
docker compose up -d --build
```

Open the dashboard using your configured host address
and port. The default port is 8088.

The installation script is experimental. Review it before
running it against your printer.

## Security

K1 Command Center is designed for trusted local networks.

The dashboard uses a dedicated SSH key with a forced command
that runs a read-only telemetry agent. It does not require
general-purpose administrative SSH access during operation.

The agent queries Klipper's local Unix socket and reads
printer metadata. It does not submit G-code commands or
control printer hardware.

The web interface currently does not implement authentication
or HTTPS. Do not expose it directly to the internet.

See [SECURITY.md](SECURITY.md) for additional details.

## Telemetry

Live telemetry is collected approximately once per second.
Historical samples are stored approximately every ten seconds
in SQLite with a default retention period of 90 days.

## Technology Stack

- Python
- FastAPI
- React
- TypeScript
- Apache ECharts
- Lucide Icons
- SQLite
- NGINX
- Docker Compose

## Roadmap

- Animated toolhead visualization
- Historical performance graphs
- Adaptive completion estimates
- Print history and success statistics
- Filament consumption and cost tracking
- Maintenance tracking
- Additional printer compatibility
- Authentication and HTTPS support

## Disclaimer

This is an independent community project and is not affiliated
with or endorsed by Creality.

Root access and printer modifications may carry risks.
Use at your own discretion.

## License

MIT

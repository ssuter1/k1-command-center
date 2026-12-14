# Security

## Deployment Model

K1 Command Center is intended for trusted local networks.
The dashboard currently provides unauthenticated HTTP access
to printer telemetry and camera images.

Do not expose the dashboard directly to the public internet.

## Printer Access

The runtime collector uses a dedicated ECDSA P-256 SSH key
with a forced-command authorization.

Administrative SSH credentials are used only during installation
and should remain separate from runtime credentials.

SSH host key verification is required.

The telemetry agent runs with root privileges on the printer,
but its implemented functionality is read-only.

SSH forwarding restrictions are requested through authorized_keys.
Their enforcement may vary with the printer's Dropbear version.
Remote forwarding restriction has not been conclusively validated.

## Sensitive Files

Never commit:

- Private SSH keys
- SSH known_hosts files
- Local .env configuration
- Telemetry databases
- Administrative credentials
- Printer serial numbers or other device identifiers

## Known Limitations

- No built-in web authentication
- No built-in HTTPS
- Experimental printer-agent installer
- Limited firmware compatibility testing
- Completion estimates are slicer-based
- Camera and telemetry access should remain on a trusted LAN

## Reporting Vulnerabilities

Avoid posting exploitable vulnerability details publicly.
Contact the repository owner privately where possible.

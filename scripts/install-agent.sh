#!/usr/bin/env bash

set -euo pipefail

cd "$(dirname "$0")/.."

HOST="${1:-}"

if [[ -z "$HOST" ]]; then
    echo "Usage: $0 PRINTER_IP [ADMIN_SSH_KEY]"
    exit 1
fi

ADMIN_KEY="${2:-}"
TARGET="root@$HOST"

umask 077
mkdir -p secrets data
chmod 700 secrets

KEY="$PWD/secrets/id_ecdsa"
KNOWN_HOSTS="$PWD/secrets/known_hosts"

# Do not overwrite existing telemetry credentials.
if [[ ! -f "$KEY" ]]; then
    ssh-keygen -t ecdsa -b 256 \
        -N "" \
        -C "k1-command-center" \
        -f "$KEY"
fi

if [[ ! -f "$KEY.pub" ]]; then
    ssh-keygen -y -f "$KEY" > "$KEY.pub"
fi

touch "$KNOWN_HOSTS"
chmod 600 "$KEY" "$KNOWN_HOSTS"

ADMIN_OPTIONS=(
    -o "UserKnownHostsFile=$KNOWN_HOSTS"
    -o StrictHostKeyChecking=yes
    -o ConnectTimeout=10
    -o ClearAllForwardings=yes
    -o ForwardAgent=no
)

if [[ -n "$ADMIN_KEY" ]]; then
    ADMIN_OPTIONS+=(
        -i "$ADMIN_KEY"
        -o IdentitiesOnly=yes
    )
fi

echo "Checking administrative access..."

if ! ssh-keygen -F "$HOST" -f "$KNOWN_HOSTS" >/dev/null; then
    echo "Printer host key must be verified and enrolled first."
    echo "Compare its fingerprint using a trusted source."
    echo "Then run:"
    echo "ssh -o UserKnownHostsFile=$KNOWN_HOSTS -o StrictHostKeyChecking=ask $TARGET"
    exit 1
fi

ssh "${ADMIN_OPTIONS[@]}" "$TARGET" '
    test "$(id -u)" = 0 &&
    test -S /tmp/klippy_uds &&
    test -x /usr/share/klippy-env/bin/python
'

WORK=$(mktemp -d)
trap 'rm -rf "$WORK"' EXIT

echo "Building telemetry agent..."

python3 scripts/build-agent.py > "$WORK/printer_agent.py"

echo "Installing printer agent..."

ssh "${ADMIN_OPTIONS[@]}" "$TARGET" '
    set -e
    umask 077
    mkdir -p /root/k1-command-center
    chmod 700 /root/k1-command-center
    cd /root/k1-command-center

    cat > printer_agent.py.new

    /usr/share/klippy-env/bin/python -I \
        -m py_compile printer_agent.py.new

    if [ -f printer_agent.py ]; then
        cp -p printer_agent.py printer_agent.py.previous
    fi

    chmod 500 printer_agent.py.new
    mv printer_agent.py.new printer_agent.py
' < "$WORK/printer_agent.py"

echo "Preparing restricted telemetry key..."

{
    printf '%s ' \
      'command="/usr/share/klippy-env/bin/python -I -u /root/k1-command-center/printer_agent.py",no-port-forwarding,no-agent-forwarding,no-X11-forwarding,no-pty'

    cat "$KEY.pub"
} > "$WORK/restricted.pub"

KEY_BLOB=$(awk '{print $2}' "$KEY.pub")

if [[ ! "$KEY_BLOB" =~ ^[A-Za-z0-9+/=]+$ ]]; then
    echo "Invalid public key"
    exit 1
fi

echo "Installing restricted SSH authorization..."

ssh "${ADMIN_OPTIONS[@]}" "$TARGET" "
    set -e
    umask 077

    mkdir -p /root/.ssh
    chmod 700 /root/.ssh

    cd /root/.ssh
    touch authorized_keys

    cp -p authorized_keys authorized_keys.pre-k1-install

    awk -v key='$KEY_BLOB' '
        {
            found = 0
            for (i = 1; i <= NF; i++)
                if (\$i == key) found = 1
            if (!found) print
        }
    ' authorized_keys > authorized_keys.new

    cat >> authorized_keys.new
    chmod 600 authorized_keys.new
    mv authorized_keys.new authorized_keys
" < "$WORK/restricted.pub"

echo "Testing forced-command telemetry..."

RESULT=0

timeout 8s ssh -n -T \
    -i "$KEY" \
    -o "UserKnownHostsFile=$KNOWN_HOSTS" \
    -o StrictHostKeyChecking=yes \
    -o IdentitiesOnly=yes \
    -o BatchMode=yes \
    -o ClearAllForwardings=yes \
    "$TARGET" hostname \
    > "$WORK/test.jsonl" || RESULT=$?

if [[ "$RESULT" != 0 && "$RESULT" != 124 ]]; then
    echo "Telemetry SSH test failed: $RESULT"
    exit 1
fi

python3 - "$WORK/test.jsonl" <<'PY'
import json
import sys

with open(sys.argv[1]) as f:
    samples = [
        json.loads(line)
        for line in f
        if line.strip()
    ]

assert samples, "No telemetry received"

assert all(
    isinstance(sample.get("status"), dict)
    for sample in samples
), "Invalid telemetry response"

print("PASS: Restricted telemetry agent operational")
print("Samples received:", len(samples))
PY

echo
echo "Installation complete."
echo "Configure .env and run docker compose up -d --build"

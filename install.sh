#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
FILES="$ROOT/files"

if [[ $EUID -ne 0 ]]; then
    echo "Please run this installer as root (sudo $0)." >&2
    exit 1
fi

install -d -o root -g root -m 0755 /usr/share/cockpit/upsmonitor
install -d -o root -g root -m 0755 /usr/libexec
install -d -o root -g root -m 0755 /etc/cockpit

for file in manifest.json dashboard.html app.js ups.css; do
    install -o root -g root -m 0644 \
        "$FILES/usr/share/cockpit/upsmonitor/$file" \
        "/usr/share/cockpit/upsmonitor/$file"
done

install -o root -g root -m 0755 \
    "$FILES/usr/libexec/upsmonitor-config" \
    /usr/libexec/upsmonitor-config

if [[ ! -e /etc/cockpit/upsmonitor.conf ]]; then
    install -o root -g root -m 0600 \
        "$FILES/etc/cockpit/upsmonitor.conf.example" \
        /etc/cockpit/upsmonitor.conf
    echo "Created /etc/cockpit/upsmonitor.conf from the example configuration."
else
    echo "Preserved existing /etc/cockpit/upsmonitor.conf."
fi

chown root:root /etc/cockpit/upsmonitor.conf
chmod 0600 /etc/cockpit/upsmonitor.conf

if command -v restorecon >/dev/null 2>&1; then
    restorecon -RFv /usr/share/cockpit/upsmonitor /usr/libexec/upsmonitor-config /etc/cockpit/upsmonitor.conf
fi

echo "UPS Monitor installed."
echo "Review /etc/cockpit/upsmonitor.conf, then refresh Cockpit."

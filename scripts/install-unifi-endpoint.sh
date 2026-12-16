#!/usr/bin/env bash
set -euo pipefail

if [ "$(uname -s)" != Linux ]; then
  echo "▶ Skipping UniFi Endpoint Desktop: Linux only"
  exit 0
fi
if [ "$(uname -m)" != x86_64 ]; then
  echo "▶ Skipping UniFi Endpoint Desktop: Linux x86_64 only"
  exit 0
fi

# Both official DEB and RPM packages are named unifi-endpoint.
if command -v apt-get >/dev/null 2>&1; then
  manager=apt-get
  format=deb
  command -v dpkg-query >/dev/null 2>&1 || { echo "UniFi Endpoint: dpkg-query is required" >&2; exit 1; }
  if [ "$(dpkg-query -W -f='${db:Status-Status}' unifi-endpoint 2>/dev/null || true)" = installed ]; then
    echo "▶ UniFi Endpoint Desktop is already installed; skipping"
    exit 0
  fi
elif command -v dnf >/dev/null 2>&1 || command -v yum >/dev/null 2>&1; then
  if command -v dnf >/dev/null 2>&1; then manager=dnf; else manager=yum; fi
  format=rpm
  command -v rpm >/dev/null 2>&1 || { echo "UniFi Endpoint: rpm is required" >&2; exit 1; }
  if rpm -q unifi-endpoint >/dev/null 2>&1; then
    echo "▶ UniFi Endpoint Desktop is already installed; skipping"
    exit 0
  fi
else
  echo "▶ Skipping UniFi Endpoint Desktop: requires apt-get, dnf, or yum"
  exit 0
fi

for dependency in curl sudo; do
  command -v "$dependency" >/dev/null 2>&1 || { echo "UniFi Endpoint: $dependency is required" >&2; exit 1; }
done

work="$(mktemp -d "${TMPDIR:-/tmp}/unifi-endpoint.XXXXXX")"
trap 'rm -rf -- "$work"' EXIT
trap 'exit 130' INT
trap 'exit 143' TERM
package="$work/unifi-endpoint.$format"
url="https://fw-update.ui.com/api/v2/firmware-latest/data?filter=eq~~product~~unifi-endpoint-desktop-app-$format&filter=eq~~platform~~linux&filter=eq~~channel~~release"

echo "▶ Downloading official UniFi Endpoint Desktop ($format, latest stable)..."
curl -fsSL --proto '=https' --proto-redir '=https' -o "$package" "$url"
echo "▶ Installing UniFi Endpoint Desktop (sudo required; vendor scripts may start components)..."
sudo "$manager" install -y "$package"

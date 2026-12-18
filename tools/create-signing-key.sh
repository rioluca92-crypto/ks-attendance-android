#!/usr/bin/env bash
set -euo pipefail
KEYSTORE="${1:-ks-attendance-release.jks}"
ALIAS="${2:-ksattendance}"
keytool -genkeypair -v \
  -keystore "$KEYSTORE" \
  -storetype JKS -keyalg RSA -keysize 2048 -validity 10000 \
  -alias "$ALIAS"
echo
printf 'Created %s with alias %s\n' "$KEYSTORE" "$ALIAS"
echo 'Back up this keystore and its passwords securely. Never commit it to Git.'

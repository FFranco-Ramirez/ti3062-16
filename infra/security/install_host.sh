#!/bin/bash
set -Eeuo pipefail
cd "$(dirname "$0")"
case "${1:-install}" in
 install)
  install -o root -g root -m 755 collector.py /usr/local/sbin/cloudops-audit.py
  /usr/bin/python3 /usr/local/sbin/cloudops-audit.py --install
  ;;
 prepare)
  install -d -o root -g root -m 700 /etc/cloudops-audit
  if [ ! -f /etc/cloudops-audit/pull_ed25519 ]; then
   ssh-keygen -q -t ed25519 -N '' -C cloudops-audit-readonly -f /etc/cloudops-audit/pull_ed25519
  fi
  cat /etc/cloudops-audit/pull_ed25519.pub
  ;;
 authorize)
  test "$(hostname)" = bd-16
  pub=$(printf '%s' "$2" | base64 -d)
  [[ "$pub" =~ ^ssh-ed25519\ [A-Za-z0-9+/=]+\ cloudops-audit-readonly$ ]]
  entry="from=\"10.16.1.39\",restrict,command=\"/usr/bin/cat /var/lib/cloudops-audit/latest.json\" $pub"
  runuser -u audit16 -- bash -c 'umask 077; f="$HOME/.ssh/authorized_keys"; grep -Fxq "$1" "$f" || printf "%s\n" "$1" >> "$f"' _ "$entry"
  ;;
 pin)
  test "$(hostname)" = web-16
  pub=$(printf '%s' "$2" | base64 -d)
  [[ "$pub" =~ ^ssh-ed25519\ [A-Za-z0-9+/=]+(\ .*)?$ ]]
  printf '10.16.2.44 %s\n' "$pub" > /etc/cloudops-audit/known_hosts
  chmod 600 /etc/cloudops-audit/known_hosts
  systemctl start cloudops-audit.service
  ;;
 *) exit 2;;
esac

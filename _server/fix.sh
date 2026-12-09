#!/bin/bash
# Kevarcade server fix-up. Run as root from the Contabo console:   bash /var/www/games/_server/fix.sh
# 1) lets Kevin's PC log in with ssh (adds the PUBLIC key in kevin_pc.pub for kevin and root)
# 2) makes sure the scores service starts at boot and always comes back, restarts it
# 3) prints what's going on, so a photo of the screen shows what's wrong
DIR="$(cd "$(dirname "$0")" && pwd)"
KEY="$(cat "$DIR/kevin_pc.pub")"
echo "== adding Kevin's PC key"
for u in kevin root; do
  home="$(getent passwd "$u" | cut -d: -f6)"; [ -n "$home" ] && [ -d "$home" ] || continue
  grp="$(id -gn "$u")"
  mkdir -p "$home/.ssh"; touch "$home/.ssh/authorized_keys"
  grep -qF "$KEY" "$home/.ssh/authorized_keys" || echo "$KEY" >> "$home/.ssh/authorized_keys"
  chown "$u:$grp" "$home/.ssh" "$home/.ssh/authorized_keys"; chmod 700 "$home/.ssh"; chmod 600 "$home/.ssh/authorized_keys"
  echo "   key OK for $u"
done
echo "== scores service"
mkdir -p /etc/systemd/system/games-scores.service.d
printf '[Service]\nRestart=always\nRestartSec=2\n' > /etc/systemd/system/games-scores.service.d/restart.conf
systemctl daemon-reload
systemctl enable games-scores >/dev/null 2>&1
systemctl restart games-scores
sleep 4
systemctl status games-scores --no-pager -n 0 | head -5
echo "== test:"; curl -s -m 5 localhost:8081/api/scores/latest?limit=1 | head -c 120; echo
echo "== disk:"; df -h / | tail -1
echo "== site version:"; git -C "$DIR/.." log -1 --format='%h %ci %s' 2>&1 | head -1
echo "== last log lines:"; journalctl -u games-scores -n 15 --no-pager | cut -c1-150

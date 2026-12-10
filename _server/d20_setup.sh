#!/bin/bash
# d20 Tales: give the scores service its Claude API key. Run as root from the Contabo console (or ssh as root):
#     bash /var/www/games/_server/d20_setup.sh
# It asks for the key (typing is hidden), keeps it in /etc/kevarcade/d20.env (readable by root only, never in the repo),
# tells systemd to hand it to the games-scores service, restarts the service and checks that the DM is ready.
# Run it again to change the key. To take the key away:   bash /var/www/games/_server/d20_setup.sh --remove
set -u
ENVF=/etc/kevarcade/d20.env
DROP=/etc/systemd/system/games-scores.service.d/d20.conf
if [ "$(id -u)" != 0 ]; then echo "Please run this as root (sudo bash $0)."; exit 1; fi

if [ "${1:-}" = "--remove" ]; then
  rm -f "$ENVF" "$DROP"; systemctl daemon-reload; systemctl restart games-scores
  echo "Key removed. d20 Tales tables will pause politely until a key is set again."; exit 0
fi

mkdir -p /etc/kevarcade; chmod 700 /etc/kevarcade
if [ -s "$ENVF" ] && grep -q '^ANTHROPIC_API_KEY=.' "$ENVF"; then
  read -r -p "A key is already set. Replace it? [y/N] " yn
  case "$yn" in [yY]*) ;; *) echo "Keeping the old key."; KEEP=1 ;; esac
fi
if [ -z "${KEEP:-}" ]; then
  echo "Paste your Anthropic API key (from console.anthropic.com > API keys). Nothing shows while you paste; press Enter."
  read -r -s KEY; echo
  KEY="$(printf '%s' "$KEY" | tr -d '[:space:]')"
  case "$KEY" in sk-ant-*) ;; *) echo "That doesn't look like an Anthropic key (they start with sk-ant-). Nothing changed."; exit 1 ;; esac
  echo "== checking the key with Anthropic"
  HDR="$(mktemp)"; chmod 600 "$HDR"
  printf 'x-api-key: %s\nanthropic-version: 2023-06-01\n' "$KEY" > "$HDR"
  CODE="$(curl -s -m 20 -o /dev/null -w '%{http_code}' -H @"$HDR" https://api.anthropic.com/v1/models)"
  rm -f "$HDR"
  if [ "$CODE" = 401 ] || [ "$CODE" = 403 ]; then echo "Anthropic said no to that key (HTTP $CODE). Nothing changed."; exit 1; fi
  if [ "$CODE" != 200 ]; then echo "   (couldn't check it: HTTP $CODE. Saving it anyway.)"; else echo "   key works"; fi
  umask 077
  OLD_MODEL="$(grep '^D20_MODEL=' "$ENVF" 2>/dev/null)"
  { echo "ANTHROPIC_API_KEY=$KEY"; [ -n "$OLD_MODEL" ] && echo "$OLD_MODEL"; } > "$ENVF"
  chown root:root "$ENVF"; chmod 600 "$ENVF"
  unset KEY
fi

echo "== telling the scores service about it"
mkdir -p "$(dirname "$DROP")"
printf '[Service]\nEnvironmentFile=-%s\n' "$ENVF" > "$DROP"
systemctl daemon-reload
systemctl restart games-scores
sleep 4
systemctl status games-scores --no-pager -n 0 | head -3

echo "== test"
OUT="$(curl -s -m 5 localhost:8081/api/d20/campaigns)"
case "$OUT" in
  *'"ready": true'*|*'"ready":true'*) echo "   d20 Tales is up and the DM is ready." ;;
  *campaigns*) echo "   d20 Tales is up, but the service didn't pick up the key. Check: journalctl -u games-scores -n 30" ;;
  *) echo "   d20 Tales didn't answer. Last log lines:"; journalctl -u games-scores -n 20 --no-pager | cut -c1-160 ;;
esac
echo "Spending caps and usage: https://kevarcade.uk/d20/admin/ (needs your admin key saved on https://kevarcade.uk/admin/)"

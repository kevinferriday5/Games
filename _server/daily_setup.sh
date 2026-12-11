#!/bin/bash
# Daily content (Morning Edition, challenges, Daily packs): check Claude's API key, then make today's content.
# Run as root on the server:
#     bash /var/www/games/_server/daily_setup.sh
# Daily content runs inside the games-scores service and asks Claude through the storyteller, which uses the same
# ANTHROPIC_API_KEY as d20 Tales and Thingummy (kept in /etc/kevarcade/d20.env, readable by root only, never in the
# repo). If there's no key yet, this runs d20_setup.sh to ask for one. The model, on/off and the daily cap are on
# https://kevarcade.uk/admin/daily/ (or STORY_MODEL=... in the same env file).
set -u
ENVF=/etc/kevarcade/d20.env
HERE="$(cd "$(dirname "$0")" && pwd)"
if [ "$(id -u)" != 0 ]; then echo "Please run this as root (sudo bash $0)."; exit 1; fi

if [ -s "$ENVF" ] && grep -q '^ANTHROPIC_API_KEY=.' "$ENVF"; then
  echo "== a Claude API key is already set up (shared with d20 Tales and Thingummy)"
else
  echo "== no Claude API key yet: setting one up"
  bash "$HERE/d20_setup.sh" || exit 1
fi

echo "== restarting the scores service"
systemctl restart games-scores
sleep 4

ADMIN_KEY="$(cat ~kevin/game-data/admin_key 2>/dev/null)"
STATUS="$(curl -s -m 5 -H "X-Admin-Key: $ADMIN_KEY" localhost:8081/api/daily/admin/status)"
case "$STATUS" in
  *'"key": true'*|*'"key":true'*) echo "   daily content is up and has the key" ;;
  *features*) echo "   daily content is up but didn't get the key. Check: journalctl -u games-scores -n 30"; exit 1 ;;
  *) echo "   daily content didn't answer. Last log lines:"; journalctl -u games-scores -n 20 --no-pager | cut -c1-160; exit 1 ;;
esac

echo "== making anything missing for today (Claude takes a minute or two; it carries on in the background)"
curl -s -m 10 -X POST -H "X-Admin-Key: $ADMIN_KEY" -H 'Content-Type: application/json' -d '{}' localhost:8081/api/daily/admin/run; echo
echo "Done. Preview, edit and costs: https://kevarcade.uk/admin/daily/ (needs your admin key saved on https://kevarcade.uk/admin/)"

#!/bin/sh
# Joins the parts into the single page the site serves, d20/index.html. Edit the parts here, then run:
#     sh _server/d20/web/build.sh
# Afterwards check the script parses:  node --check on the <script type="module"> part (see _server/d20/README.md).
cd "$(dirname "$0")"
cat 1_shell.html 2_core.js 3_dice.js 4_art.js 45_figures.js 5_pages.js 6_create.js 7_table.js 75_battle3d.js 8_combat.js 9_end.js > ../../../d20/index.html

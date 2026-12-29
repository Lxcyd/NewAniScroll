#!/bin/bash
# AniZone mesure en fond par le PC : ./pc_anizone.sh start | etat | stop  (cf. pc_anizone.py)
export ANIZONE_DIR=${ANIZONE_DIR:-$HOME/.cache/aniscroll-anizone}
D=$ANIZONE_DIR; U=aniscroll-anizone
case "$1" in
start)
  systemctl --user is-active -q $U && { echo "deja en marche"; exit 0; }
  mkdir -p "$D/tmp" "$D/hls"
  # Priorite la plus basse, 2 coeurs au plus, 1,8 Go au plus sans swap ; 4 connexions vers AniZone.
  systemd-run --user --unit=$U --collect -p KillMode=mixed -p TimeoutStopSec=180 \
    -p MemoryMax=1800M -p MemorySwapMax=0 -p Nice=19 -p IOSchedulingClass=idle -p CPUWeight=10 -p CPUQuota=200% \
    --working-directory="$D/code/tools/opening-detector-v2" \
    --setenv=ANIZONE_DIR="$D" --setenv=PATH="$D/bin:$HOME/.local/opt/node-v22.24.0-linux-x64/bin:/usr/bin" \
    --setenv=OPED_BACKUPS= --setenv=OPED_DIRECT=1 --setenv=OPED_TMP="$D/tmp" --setenv=TMPDIR="$D/tmp" --setenv=PYTHONUNBUFFERED=1 \
    --setenv=OPED_HLS_CACHE="$D/hls" --setenv=OPED_HLS_CACHE_GB=3 --setenv=OPED_HLS_WORKERS=4 --setenv=OPED_HLS_PER_DOMAIN=4 \
    -p StandardOutput=append:"$D/lanceur.log" -p StandardError=append:"$D/lanceur.log" \
    python3 pc_anizone.py ;;
stop) systemctl --user stop $U; echo "arrete, resultats envoyes" ;;
*) systemctl --user is-active $U; cat "$D/etat.json" 2>/dev/null; echo; grep -E "ep[0-9]+ " "$D/sortie.log" 2>/dev/null | tail -3 | cut -c1-150 ;;
esac

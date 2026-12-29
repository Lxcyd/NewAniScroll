#!/bin/bash
# AniZone mesure en fond par le PC (cf. pc_anizone.py) :
#   install    demarre seul 2 min apres l'ouverture de session, puis repasse 12 h apres chaque fin
#   start      demarre maintenant          etat   ou ca en est
#   stop       arrete proprement (repart a la prochaine session si installe)
#   uninstall  plus jamais seul
D=${ANIZONE_DIR:-$HOME/.cache/aniscroll-anizone}; U=aniscroll-anizone; S=$HOME/.config/systemd/user
unite() {
  mkdir -p "$S" "$D/tmp" "$D/hls"
  # Priorite la plus basse, 2 coeurs et 1,8 Go au plus, sans swap ; 4 connexions vers AniZone.
  cat > "$S/$U.service" <<F
[Unit]
Description=AniScroll : generiques d'AniZone
[Service]
WorkingDirectory=$D/code/tools/opening-detector-v2
ExecStart=/usr/bin/python3 pc_anizone.py
Environment=ANIZONE_DIR=$D PATH=$D/bin:$HOME/.local/opt/node-v22.24.0-linux-x64/bin:/usr/bin
Environment=OPED_BACKUPS= OPED_DIRECT=1 OPED_TMP=$D/tmp TMPDIR=$D/tmp PYTHONUNBUFFERED=1
Environment=OPED_HLS_CACHE=$D/hls OPED_HLS_CACHE_GB=3 OPED_HLS_WORKERS=4 OPED_HLS_PER_DOMAIN=4
StandardOutput=append:$D/lanceur.log
StandardError=append:$D/lanceur.log
KillMode=mixed
TimeoutStopSec=180
OOMPolicy=continue
MemoryMax=1800M
MemorySwapMax=0
Nice=19
IOSchedulingClass=idle
CPUWeight=10
CPUQuota=200%
F
  cat > "$S/$U.timer" <<F
[Unit]
Description=AniScroll : relance la mesure d'AniZone
[Timer]
OnStartupSec=2min
OnUnitInactiveSec=12h
[Install]
WantedBy=timers.target
F
  systemctl --user daemon-reload
}
case "$1" in
install) unite; systemctl --user enable --now $U.timer; systemctl --user start --no-block $U.service ;;
start) unite; systemctl --user start --no-block $U.service ;;
stop) systemctl --user stop $U.timer $U.service; echo "arrete, resultats envoyes" ;;
uninstall) systemctl --user disable --now $U.timer; systemctl --user stop $U.service; rm -f "$S/$U.service" "$S/$U.timer"; systemctl --user daemon-reload ;;
*) systemctl --user is-active $U.service; cat "$D/etat.json" 2>/dev/null; echo; grep -E "ep[0-9]+ " "$D/sortie.log" 2>/dev/null | tail -3 | cut -c1-150 ;;
esac

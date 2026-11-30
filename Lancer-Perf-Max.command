#!/bin/bash
# Lance le site en local puis ouvre Chrome en mode performance max (Mac).
# Double-cliquer dans le Finder.   ./Lancer-Perf-Max.command uncapped  -> FPS non plafonnés (V-Sync coupée)
cd "$(dirname "$0")" || exit 1
PORT=8080
URL="http://localhost:$PORT"

lsof -ti tcp:$PORT -sTCP:LISTEN | xargs kill 2>/dev/null
python3 -m http.server $PORT --bind 127.0.0.1 >/dev/null 2>&1 &
SERVEUR=$!
trap 'kill $SERVEUR 2>/dev/null; exit' INT TERM EXIT
sleep 1

CHROME="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
[ -x "$CHROME" ] || { echo "Google Chrome introuvable."; open "$URL"; wait $SERVEUR; exit; }

# Profil dédié : sinon un Chrome déjà ouvert ignore les options ci-dessous.
PROFIL="${TMPDIR:-/tmp}/ami-perf-max-chrome"
FLAGS=(
  --user-data-dir="$PROFIL"
  --no-first-run --no-default-browser-check
  --force_high_performance_gpu          # GPU dédié sur les Mac bi-GPU
  --ignore-gpu-blocklist                 # WebGL accéléré même si le GPU est sur liste noire
  --enable-gpu-rasterization
  --enable-zero-copy
  --use-angle=metal
  --disable-background-timer-throttling
  --disable-renderer-backgrounding
  --autoplay-policy=no-user-gesture-required   # musique lancée avec l'intro sans clic
  --disable-backgrounding-occluded-windows
  --disable-features=CalculateNativeWinOcclusion,IntensiveWakeUpThrottling
  --start-fullscreen
  --app="$URL"
)
if [ "$1" = "uncapped" ]; then
  FLAGS+=(--disable-gpu-vsync --disable-frame-rate-limit)
fi

"$CHROME" "${FLAGS[@]}" >/dev/null 2>&1 &
echo "Site : $URL  (Chrome perf max). Ctrl+C ou fermer cette fenêtre pour arrêter."
wait $SERVEUR

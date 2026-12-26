#!/bin/bash
# Refait assets/calme.mp3 et assets/combat.mp3 à partir des deux morceaux d'origine, qui ne sont pas dans ce dossier :
#   bash fabrication/musique/faire.sh "Free sky.mp3" "Iron and Obsidian.mp3"
# Il faut : ffmpeg, g++, git et python3. Le reste (madmom pour repérer les temps, Rubber Band pour étirer) s'installe dans outils/.
# Pour d'autres morceaux : outils/venv/bin/python caler.py voir morceau.mp3, choisis les mesures, puis change les deux dernières lignes.
set -e
[ $# = 2 ] || { sed -n 2,5p "$0"; exit 1; }
CALME=$(realpath "$1"); COMBAT=$(realpath "$2")
cd "$(dirname "$0")"; mkdir -p outils
if [ ! -x outils/venv/bin/python ]; then
  python3 -m venv outils/venv
  outils/venv/bin/pip install -q setuptools wheel cython numpy scipy librosa soundfile mido
  outils/venv/bin/pip install -q --no-build-isolation git+https://github.com/CPJKU/madmom
fi
if [ ! -x outils/etire ]; then
  [ -d outils/rubberband ] || git clone -q --depth 1 https://github.com/breakfastquay/rubberband outils/rubberband
  g++ -O3 -std=c++17 -I outils/rubberband -o outils/etire etire.cpp outils/rubberband/single/RubberBandSingle.cpp -lpthread
fi
outils/venv/bin/python caler.py calme "$CALME" 6 78 14
outils/venv/bin/python caler.py combat "$COMBAT" 27 75

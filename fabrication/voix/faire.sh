#!/bin/bash
# Les voix de la radio : assets/radio.mp3 et js/voix.js.
#   bash fabrication/voix/faire.sh                      refait les deux fichiers à partir des prises du dossier prises/
#   bash fabrication/voix/faire.sh jouer devant_B1      fait rejouer une phrase huit fois, dans essais/ : écoute, puis copie celle que tu préfères dans prises/
#   bash fabrication/voix/faire.sh jouer devant_B1 --texte "He's right there! Fire!" --humeur cri      la même chose avec un autre texte ou une autre humeur
# Une prise s'appelle phrase_VoixNuméro : E pour Echo, B pour Bravo, T pour Tango.
# Si tu changes un texte, change aussi ce qui s'affiche : TEXTE, en tête de js/radio.js.
# Il faut : ffmpeg, curl et python3. Le reste s'installe dans outils/ ; le modèle de voix (170 Mo) n'est pris que pour « jouer ».
set -e
cd "$(dirname "$0")"; mkdir -p outils
if [ ! -x outils/venv/bin/python ]; then
  python3 -m venv outils/venv
  outils/venv/bin/pip install -q numpy scipy soundfile pyloudnorm sherpa-onnx
fi
if [ "$1" = jouer ]; then
  shift; M=sherpa-onnx-pocket-tts-2026-01-26
  [ -d outils/$M ] || curl -L https://github.com/k2-fsa/sherpa-onnx/releases/download/tts-models/$M.tar.bz2 | tar xj -C outils
  outils/venv/bin/python jouer.py "$@"
else
  outils/venv/bin/python voix.py
fi

#!/bin/bash
# Refait les engins au sol, le char antiaérien, le lance-missiles et la citerne, puis remplit ../../assets : engins.png, engins_a.webp, engins_b.webp.
# Il faut : gcc, python3, fontconfig, la police Liberation Sans Narrow pour les marquages (sinon une autre la remplace), et
#   pip install numpy scipy opencv-python pillow trimesh embreex xatlas fast-simplification
# et Node.js, après npm install à la racine, pour la dernière étape. Deux minutes environ.
set -e
cd "$(dirname "$0")"
[ -f ../avions/librast.so ] || gcc -O3 -march=native -ffast-math -shared -fPIC -o ../avions/librast.so ../avions/rast.c -lm
python3 peinture.py 2048                   # géométrie (geo.py, vehicules.py), dépliage et peinture
python3 emballe.py                         # peinture en WebP, géométrie dans brut.png
node lod.mjs brut.png ../../assets/engins.png   # versions légères, pour le lointain
# Les terrains où ils roulent : python3 pistes.py les cherche dans l'île et les écrit dans pistes.json. Si tu changes le relief, relance-le et recopie la liste dans PISTES, en tête de js/sol.js.

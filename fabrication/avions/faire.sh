#!/bin/bash
# Refait les avions, le missile et les rochers, puis remplit ../../assets.
# Il faut : gcc, python3, fontconfig, la police Saira Condensed pour les marquages (sinon une autre la remplace), et
#   pip install numpy scipy scikit-image opencv-python pillow trimesh embreex xatlas fast-simplification
# et Node.js, après npm install à la racine, pour la dernière étape. Trois minutes environ. Facultatif : pip install bpy, puis python3 prev.py pour un rendu Blender du Kría.
set -e
cd "$(dirname "$0")"
gcc -O3 -march=native -ffast-math -shared -fPIC -o librast.so rast.c -lm
python3 jet.py            # géométrie du Kría (le joueur)
python3 paint_kria.py     # dépliage et première peinture, en 2048
python3 paint_kria2.py    # peinture finale, en 4096
python3 hrafn.py          # aile volante ennemie, géométrie et peinture
python3 rocks.py          # aiguilles et arche de basalte
python3 packmodels.py     # tout dans ../../assets
node lod.mjs ../../assets/models.png ../../assets/models.png   # versions légères, pour le lointain (npm install d'abord, à la racine)

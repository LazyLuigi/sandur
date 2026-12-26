#!/bin/bash
# Refait l'île, les matières et la fumée, puis remplit ../../assets.
# Il faut : gcc, python3, et  pip install numpy opencv-python pillow
# Environ 1 Go de mémoire et cinq minutes. Les données brutes, 550 Mo, restent dans sortie/ : tu peux l'effacer ensuite.
set -e
cd "$(dirname "$0")"
mkdir -p sortie
for p in terrain masks refine tex smoke view; do gcc -O3 -march=native -ffast-math -o "$p" "$p.c" -lm 2>/dev/null; done
gcc -O3 -march=native -ffast-math -fopenmp -o sol sol.c -lm
./terrain      # relief, érosion, rivières en tresses, côte
./masks        # herbe, mousse, éboulis, sable, occlusion du ciel
./refine 4200000   # ravines et coulées à 6 m ; le nombre de gouttes règle la force de l'érosion
./tex          # basalte des parois, neige, falaise, bruit commun à tous les shaders
./sol          # matières du sol : pierres, mousse en coussins, herbe en touradons, gravier, dalles de lave
./smoke        # fumée éclairée depuis six directions
python3 pack.py
python3 pack_sol.py
echo "Île refaite. Pour voir la carte : python3 apercu_carte.py ; les matières : python3 apercu_matieres.py"

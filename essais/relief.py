# Prépare le relief pour les essais sans affichage : même calcul que affiner() dans js/terrain.js.
# usage : python3 essais/relief.py   (pip install numpy opencv-python pillow). Écrit essais/relief.u16, 33 Mo.
import os
import cv2
import numpy as np
from PIL import Image

Image.MAX_IMAGE_PIXELS = None
ici = os.path.dirname(os.path.abspath(__file__))
assets = os.path.join(ici, '..', 'assets')
n = 2048
h = cv2.imread(os.path.join(assets, 'height.png'), cv2.IMREAD_UNCHANGED).astype(np.float32)
poids = lambda t: np.array([((-.5*t+1)*t-.5)*t, ((1.5*t-2.5)*t)*t+1, ((-1.5*t+2)*t+.5)*t, ((.5*t-.5)*t)*t], np.float32)
A, B = poids(.75), poids(.25)


def double(h):
    """agrandissement bicubique par deux, dans le sens des colonnes"""
    p = np.pad(h, ((0, 0), (2, 2)), 'edge')
    c = lambda k: p[:, 2+k:2+k+n]
    t = np.empty((h.shape[0], 2*n), np.float32)
    t[:, 0::2] = c(-2)*A[0] + c(-1)*A[1] + c(0)*A[2] + c(1)*A[3]
    t[:, 1::2] = c(-1)*B[0] + c(0)*B[1] + c(1)*B[2] + c(2)*B[3]
    return t


H = double(double(h).T.copy()).T
ecart = np.array(Image.open(os.path.join(assets, 'relief.webp')).convert('RGB'))[..., 1].astype(np.float32) - 128
H = np.clip(H + ecart*2.4016 + .5, 0, 65535).astype('<u2')
H.tofile(os.path.join(ici, 'relief.u16'))
print('relief.u16 prêt, de', round(H.min()*.04-128, 1), 'à', round(H.max()*.04-128, 1), 'm')

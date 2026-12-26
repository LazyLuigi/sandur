# Cale un morceau sur le tempo du jeu, puis le coupe en blocs de 4 mesures dans ../../assets. Lancé par faire.sh.
#   python caler.py voir   morceau.mp3                        tempo et numéro des mesures, pour choisir
#   python caler.py calme  morceau.mp3 debut fin [boucle]     mesures gardées (fin non comprise) ; boucle : la mesure où l'on revient à la fin
#   python caler.py combat morceau.mp3 debut fin [boucle]
# debut, fin et boucle doivent être séparés de 4, 8, 12... mesures. Morceaux à 4 temps seulement.
import os, subprocess, sys, tempfile
import numpy as np, librosa, soundfile as sf
from scipy.interpolate import LSQUnivariateSpline
from madmom.features.downbeats import RNNDownBeatProcessor, DBNDownBeatTrackingProcessor

BPM, SR, PAS, BORD, DEBIT = 86.4, 48000, 4, 0.12, '160k'  # comme BPM, BLOC et AVANCE dans js/musique.js
TEMPS = 60 / BPM; ICI = os.path.dirname(os.path.abspath(__file__)); ASSETS = os.path.join(ICI, '..', '..', 'assets')
if len(sys.argv) < 3 or sys.argv[1] not in ('voir', 'calme', 'combat') or sys.argv[1] != 'voir' and len(sys.argv) < 5: sys.exit('voir les usages en tête de caler.py')
nom, source = sys.argv[1:3]; tmp = tempfile.mkdtemp(); wav = os.path.join(tmp, 'x.wav')
subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', source, '-ac', '2', '-ar', str(SR), '-c:a', 'pcm_f32le', wav], check=True)
y = sf.read(wav, dtype='float32')[0]

# 1. les temps et les premiers temps de mesure, au centième de seconde
r = DBNDownBeatTrackingProcessor(beats_per_bar=[4], fps=100, min_bpm=55, max_bpm=215, transition_lambda=100)(RNNDownBeatProcessor()(wav)); t, mes = r[:, 0], np.where(r[:, 1] == 1)[0]

# 2. à la milliseconde : pic d'attaque autour de chaque temps, puis courbe lisse, car le tempo d'un morceau dérive un peu
S = librosa.feature.melspectrogram(y=y.mean(1), sr=SR, n_fft=1024, hop_length=96, n_mels=80, fmax=14000, center=True); L = np.log1p(100 * S / np.percentile(S, 99))
on = np.pad(np.maximum(0, L[:, 2:] - L[:, :-2]), ((0, 0), (1, 1))).sum(0); fr = SR / 96; pic, poids = [], []
for x in t:
    a, b = max(0, int((x - .05) * fr)), int((x + .05) * fr); seg = on[a:b]; i = a + int(np.argmax(seg)); p = on[max(i - 1, 0):i + 2]; q = np.arange(len(p)) + max(i - 1, 0)
    pic.append((q * p).sum() / max(p.sum(), 1e-9) / fr); poids.append(seg.max() / np.median(on[max(0, a - 200):b + 200]))
pic, poids = np.array(pic), np.clip(np.array(poids) / 4, .1, 3); ix = np.arange(len(t), dtype=float); ok = np.ones(len(t), bool)
n1 = len(t) - 1 if nom == 'voir' else mes[int(sys.argv[4])]; net = ix <= n1  # au-delà de la dernière mesure gardée, les temps sont souvent douteux (fin du morceau)
for _ in range(8): g = ok & net; s = LSQUnivariateSpline(ix[g], pic[g], np.arange(32, n1 - 31, 32, dtype=float), w=poids[g], k=3); ok = np.abs(pic - s(ix)) < .024
te = s(ix); te[n1:] = te[n1] + (te[n1] - te[n1 - 16]) / 16 * (ix[n1:] - n1); g = ok & net  # après la fin : même tempo, pour le débord du dernier bloc
print(f'{os.path.basename(source)} : {len(mes)} mesures, {g.sum()} temps nets sur {net.sum()}, écart {(pic - te)[g].std() * 1000:.1f} ms')
if nom == 'voir':
    for k in range(0, len(mes) - 8, 8): a, b = mes[k], mes[k + 8]; x = y[int(te[a] * SR):int(te[b] * SR)]; print(f'mesure {k:3d}  à {te[a]:6.1f} s  tempo {60 * (b - a) / (te[b] - te[a]):6.2f}  force {20 * np.log10(np.sqrt((x ** 2).mean()) + 1e-9):6.1f} dB')
    sys.exit()

# 3. étirement à tempo variable, sans toucher à la hauteur : un repère par mesure
a, b = int(sys.argv[3]), int(sys.argv[4]); l = int(sys.argv[5]) if len(sys.argv) > 5 else a; assert (b - a) % PAS == 0 and (l - a) % PAS == 0 and b < len(mes) and mes[b] + 1 < len(t), 'mesures à revoir'
A = max(a - 2, 0); ia, iz = mes[A], mes[b] + 1; s0, s1 = int(te[ia] * SR), int(te[iz] * SR); cible = round((iz - ia) * TEMPS * SR); f = lambda e: os.path.join(tmp, e)
y[s0:s1].astype('float32').tofile(f('a.f32')); open(f('carte.txt'), 'w').writelines(f'{round((te[i] - te[ia]) * SR)} {round((i - ia) * TEMPS * SR)}\n' for i in range(ia + 4, iz - 1, 4))
subprocess.run([os.path.join(ICI, 'outils', 'etire'), str(SR), f('a.f32'), f('b.f32'), f('carte.txt'), str(cible)], check=True); y = np.fromfile(f('b.f32'), 'float32').reshape(-1, 2).astype('float64')

# 4. blocs de 4 mesures, avec un débord de chaque côté pour les raccords, encodés un par un puis mis bout à bout
y *= min(1, .89 / np.abs(y).max()); d = lambda m: round((m - A) * 4 * TEMPS * SR); blocs = []
for m in range(a, b, PAS):
    sf.write(f('b.wav'), y[max(0, d(m) - int(BORD * SR)):d(m + PAS) + int(BORD * SR)].astype('float32'), SR, subtype='FLOAT')
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', f('b.wav'), '-ar', '44100', '-c:a', 'libmp3lame', '-b:a', DEBIT, '-compression_level', '0', '-joint_stereo', '1', '-id3v2_version', '0', '-write_id3v1', '0', '-map_metadata', '-1', f('b.mp3')], check=True); blocs.append(open(f('b.mp3'), 'rb').read())
tailles = {len(x) for x in blocs}; assert len(tailles) == 1, f'blocs de tailles différentes : {tailles}'  # le jeu les retrouve par leur taille
open(os.path.join(ASSETS, nom + '.mp3'), 'wb').write(b''.join(blocs)); print(f'assets/{nom}.mp3 : {len(blocs)} blocs. Dans js/musique.js : TAILLE = {tailles.pop()}, boucle: {(l - a) // PAS}')

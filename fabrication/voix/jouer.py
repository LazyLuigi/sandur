# Fait dire une phrase plusieurs fois. Le modèle (Pocket TTS, de Kyutai) imite le jeu d'une réplique d'exemple : exemples/<personnage>_<humeur>.flac.
# Chaque essai est différent, comme avec un comédien : écoute, garde le meilleur. Pour un autre jeu, change l'exemple ; ces répliques sont toutes des voix de synthèse.
import argparse, glob, json, os, re
import numpy as np, sherpa_onnx, soundfile as sf

ICI = os.path.dirname(os.path.abspath(__file__)); SR = 24000; NOM = {'E': 'echo', 'B': 'bravo', 'T': 'tango'}
a = argparse.ArgumentParser(); a.add_argument('prise', help='par exemple devant_B1'); a.add_argument('--texte'); a.add_argument('--humeur', choices=['cri', 'joie', 'tension', 'calme']); a.add_argument('--essais', type=int, default=8); a.add_argument('--variete', type=float, default=0.8, help='0.6 : sage, 1.1 : risqué'); a.add_argument('--tirage', type=int, default=1, help='numéro du premier essai'); o = a.parse_args()
cle, qui, n = re.match(r'(.+)_([EBT])(\d)$', o.prise).groups(); P = json.load(open(os.path.join(ICI, 'phrases.json'), encoding='utf8'))[cle][qui][int(n) - 1]; texte, humeur = o.texte or P['texte'], o.humeur or P['humeur']
M = glob.glob(os.path.join(ICI, 'outils', 'sherpa-onnx-pocket-tts-*'))[0] + '/'; f = lambda x: M + x + '.onnx'
TTS = sherpa_onnx.OfflineTts(sherpa_onnx.OfflineTtsConfig(model=sherpa_onnx.OfflineTtsModelConfig(pocket=sherpa_onnx.OfflineTtsPocketModelConfig(lm_flow=f('lm_flow'), lm_main=f('lm_main'), encoder=f('encoder'), decoder=f('decoder'), text_conditioner=f('text_conditioner'), vocab_json=M + 'vocab.json', token_scores_json=M + 'token_scores.json'), num_threads=os.cpu_count() or 2)))
exemple, sr = sf.read(os.path.join(ICI, 'exemples', f'{NOM[qui]}_{humeur}.flac'), dtype='float32')

# le modèle avale parfois la première consonne : on lui fait dire une amorce, coupée ensuite. Les nombres et les directions sont pris dans une annonce entière.
MOITIE = 1 if re.match(r'[bp]\d+$', cle) else 2 if re.match(r'h\d+$', cle) else 0; AMORCE = {'cri': 'Look out!', 'joie': 'Ha!', 'tension': 'Okay!', 'calme': ''}[humeur]
dit = texte + " Two o'clock!" if MOITIE == 1 else 'Five bandits! ' + texte if MOITIE == 2 else (AMORCE + ' ' + texte).strip()

def silences(y, seuil):
    e = np.sqrt(np.convolve(y ** 2, np.ones(240) / 240, 'same')); q = np.concatenate([[0], (e < seuil * e.max()).astype(int), [0]]); d = np.diff(q); return e, list(zip(np.flatnonzero(d == 1), np.flatnonzero(d == -1)))
def propre(y):  # coupe les bords, resserre les silences entre deux phrases
    e, _ = silences(y, 0.014); v = np.flatnonzero(e > 0.014 * e.max()); y = y[max(0, v[0] - int(0.03 * SR)):v[-1] + int(0.05 * SR)]; _, S = silences(y, 0.022); g = int(0.065 * SR); z, p = [], 0
    for i, j in S:
        if j - i > 0.17 * SR and i > 0 and j < len(y): z += [y[p:i + g]]; p = j - g
    return np.concatenate(z + [y[p:]])
os.makedirs(os.path.join(ICI, 'essais'), exist_ok=True); print(f'{NOM[qui]}, {humeur} : {texte}')
for t in range(o.tirage, o.tirage + o.essais):
    c = sherpa_onnx.GenerationConfig(); c.reference_audio = exemple.tolist(); c.reference_sample_rate = sr; c.num_steps = 2; c.extra = {'seed': str(t), 'temperature': str(o.variete), 'frames_after_eos': '4'}
    y = np.array(TTS.generate(dit, c).samples, dtype=np.float64)
    if MOITIE or AMORCE:
        L = len(y); S = [(j - i, i, j) for i, j in silences(y, 0.03)[1] if i > 0.08 * SR and j < 0.9 * L]
        if not S: print(f'  essai {t} : pas de silence où couper, laissé de côté'); continue
        _, i, j = max(S); y = y[:i + int(0.03 * SR)] if MOITIE == 1 else y[j - int(0.04 * SR):]
    y = propre(y); s = os.path.join(ICI, 'essais', f'{o.prise}_{t}.flac'); sf.write(s, y / np.abs(y).max() * 0.8, SR, subtype='PCM_16'); print(f'  essai {t} : {len(y) / SR:.2f} s, essais/{os.path.basename(s)}', flush=True)
print(f'Écoute-les, copie le meilleur sur prises/{o.prise}.flac, puis relance : bash fabrication/voix/faire.sh')

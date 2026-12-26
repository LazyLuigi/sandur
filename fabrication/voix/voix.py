# Donne aux prises le timbre d'une radio, et écrit assets/radio.mp3 et js/voix.js.
# prises/ : les voix brutes. phrases.json : le texte, l'humeur et la force de chacune ; plus la force est grande, plus le micro sature, comme quand on crie.
# Le souffle, les crépitements et les coupures ne sont pas ici : js/radio.js les ajoute en direct, selon la situation.
import glob, json, os, re, subprocess, sys, tempfile
import numpy as np, pyloudnorm, soundfile as sf
from scipy.signal import butter, lfilter, sosfilt

ICI = os.path.dirname(os.path.abspath(__file__)); RACINE = sys.argv[1] if len(sys.argv) > 1 else os.path.join(ICI, '..', '..'); SR = 24000
PHRASES = json.load(open(os.path.join(ICI, 'phrases.json'), encoding='utf8')); MESURE = pyloudnorm.Meter(SR, block_size=0.4)

def filtre(y, f, type, n): return sosfilt(butter(n, f, type, fs=SR, output='sos'), y)
def radio(y, force):  # bande étroite, compression douce, micro qui sature quand on crie
    y = lfilter([1, -(0.62 + 0.16 * force)], [1], y); y = filtre(y, [250, 5600], 'bandpass', 3); a = np.abs(y); y = y / (np.sqrt(np.mean(y[a > a.max() * 0.05] ** 2)) + 1e-9)
    niveau = np.sqrt(filtre(y * y, 22, 'lowpass', 2).clip(1e-6)); y = y / (niveau ** 0.40 + 0.10) * (1.25 + force); y = np.tanh(y * (1 + 0.18 * np.sign(y))); y = filtre(y, [250, 5600], 'bandpass', 4)
    n = int(0.006 * SR); y[:n] *= np.linspace(0, 1, n); y[-n:] *= np.linspace(1, 0, n); return y
def regle(y, force):  # le même niveau pour toutes ; un cri reste un peu plus fort
    long = np.pad(y, (0, max(0, int(0.42 * SR) - len(y)))); y = y * 10 ** ((-12.2 + 1.6 * (force - 0.5) - MESURE.integrated_loudness(long)) / 20); c = np.abs(y).max()
    return y if c <= 0.98 else y * 0.98 / c if c <= 1.6 else np.tanh(y / 0.98) * 0.98 / np.tanh(c / 0.98)

paquet, index = b'', {}
for f in sorted(glob.glob(os.path.join(ICI, 'prises', '*.flac'))):
    cle, qui, n = re.match(r'(.+)_([EBT])(\d)\.flac', os.path.basename(f)).groups(); y, sr = sf.read(f); assert sr == SR, f
    z = regle(radio(y, PHRASES[cle][qui][int(n) - 1]['force']), PHRASES[cle][qui][int(n) - 1]['force'])
    if re.match(r'[bp]\d+$|chars$|lance$', cle): z = np.concatenate([z, np.zeros(int(0.09 * SR))])  # « Seven bandits! », un temps, « Two o'clock! »
    with tempfile.TemporaryDirectory() as d:
        sf.write(d + '/p.wav', z, SR); mp3 = subprocess.run(['ffmpeg', '-v', 'error', '-i', d + '/p.wav', '-ac', '1', '-ar', str(SR), '-c:a', 'libmp3lame', '-b:a', '56k', '-write_xing', '0', '-id3v2_version', '0', '-map_metadata', '-1', '-f', 'mp3', '-'], capture_output=True, check=True).stdout
    index.setdefault(cle, {}).setdefault(qui, []).append([len(paquet), len(mp3), round(len(z) / SR, 2)]); paquet += mp3
open(os.path.join(RACINE, 'assets', 'radio.mp3'), 'wb').write(paquet)
lignes = ''.join('  ' + k + ': { ' + ', '.join(f'{q}: {json.dumps(v)}' for q, v in sorted(index[k].items())) + ' },\n' for k in sorted(index))
open(os.path.join(RACINE, 'js', 'voix.js'), 'w', encoding='utf8').write("// Index de assets/radio.mp3 : pour chaque phrase et chaque voix (E : Echo, B : Bravo, T : Tango), les prises, chacune avec sa place et sa taille en octets, puis sa duree en secondes.\nexport const VOIX = {\n" + lignes + '};\n')
print(sum(len(v) for d in index.values() for v in d.values()), 'prises,', len(paquet) // 1024, 'Ko')

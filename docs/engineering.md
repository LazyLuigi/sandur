# How Sandur renders a flight

[Play](https://lazyluigi.github.io/sandur/) · [README](../README.md) · [Flight guide](flight-guide.md) · [Build and test](#build-and-test)

## One view, two renderers

[main.js](../js/main.js) selects the backend. [engine.js](../js/engine.js) owns the camera, frame history and pass order. The WebGL 2 path uses the bundled Three.js renderer. [gpu.js](../js/gpu.js) implements the subset of the renderer interface that Sandur needs on WebGPU.

Shaders live alongside their passes in JavaScript, with shared GLSL in [glsl.js](../js/glsl.js). The [build script](../fabrication/webgpu/refaire.mjs) collects program variants in Chromium, translates GLSL through SPIR-V into WGSL and serializes the results and binding data. Each quality preset gets one grayscale PNG. Each pixel holds one byte. [assets.js](../js/assets.js) inflates the data and reads the length-prefixed JSON.

For version 2.8.1 the High preset packs 63 program entries into 253,800 bytes. The browser still creates the GPU shader modules and render pipelines. The PNG is a lossless transport format. Translation happens ahead of time.

## What the jet leaves behind

**At sea level.** [The spray pass](../js/gerbe.js) samples each low flight path at 34 m intervals. Instanced segments follow turns, so an aircraft can curve away while the old spray falls back into the sea. For a sample inside the volume the shader solves the trajectory backwards, asking which launch velocity could have brought water here. For individual droplets the vertex shader runs the same drag and gravity model forwards. The two layers agree even during slow motion.

The renderer marches the volume at reduced resolution. Alternating near and far depth samples help it reconstruct the spray around the aircraft silhouette. The [quality settings](../js/quality.js) budget 0, 900, 3,200 or 6,000 individual droplet instances from Low through Ultra. Low keeps the volume. Foam can outlast the airborne water.

**Under the cloud deck.** [The crossing tracker](../js/percee.js) watches for aircraft passing through the dense part of the layer at a vertical speed of at least 16 m/s. It merges nearby crossings and tracks up to two openings in wind space. [The density mask](../js/glsl.js) and [the light shafts](../js/clouds.js) share an axis, so the opening and the light below drift together. Each opening starts closing after 17 seconds and expires at 32 seconds unless refreshed. Try the Mist preset for an overcast sky with enough sunlight to see the shafts.

The spray adapts work by [M7mdt7](https://github.com/M7mdt7/jet-threejs-video), which also inspired the cloud opening and the [vapor skirt](../js/fx.js). See the [original MIT notice](../js/gerbe.js#L7-L30).

## From the clouds to the ground

1. **Sky and light.** [sky.js](../js/sky.js) defines six lighting presets in `MOODS`. The renderer samples an HDR environment and the sun. Mist has separate lighting above the clouds and over the island.
2. **Cloud volume.** [clouds.js](../js/clouds.js) uses two maps of cloud tops to skip empty intervals along each ray. The main march cycles through four offsets in a 2 × 2 block. The accumulation pass reprojects samples with depth and history checks. During the opening flight, [arrivee.js](../js/arrivee.js) tracks up to 14 points in wind space. The density function cuts a wake with an irregular rim. The opening camera follows the `FPV` path.
3. **Terrain.** [terrain.js](../js/terrain.js) traverses a quadtree and instances a shared grid. [relief.js](../js/relief.js) builds and caches surface tiles on the GPU. A patch can use its nearest available ancestor while finer data is pending. [scatter.js](../js/scatter.js) places rocks and grass.
4. **Rivers.** In `courant`, each of four neighboring cells scrolls noise along its own flow vector. Blending these samples lets the current turn without twisting a single texture around the entire bend. The reflection pass blends screen-space hits, terrain height-field samples and the sky.
5. **Aircraft and effects.** [aircraft.js](../js/aircraft.js) handles the aircraft models. [fx.js](../js/fx.js) adds smoke, explosions and afterburners. The `JF` shader draws the exhaust.

![The final valley and its terrain patches. Teal tiles cover 48 m per side, amber 96 m, coral 192 m and purple 384 m or more.](images/terrain.jpg)

The color overlay reads the patch level from the instance data. In this view the renderer submitted 162 terrain patches, including distant water. The color key describes tile width.

## Temporal reconstruction

[post.js](../js/post.js) composites contact shadows, occlusion, reflections and clouds before reconstructing the image. Each frame uses a small Halton offset. The upscaler reprojects aircraft independently, constrains history to the current neighborhood and rejects samples when the object covering a pixel changes.

![The highlighted wingtip magnified from one frame. Left shows a 960 × 540 input and right shows the 1920 × 1080 temporal reconstruction.](images/upscale.jpg)

For this comparison the internal pixel budget was fixed at 960 × 540. The camera, exposure, final display pass and crop are shared. The left crop samples the current internal image and the right samples the reconstructed buffer. The image illustrates edge quality at a fixed pose. In flight, [cadence.js](../js/cadence.js) adjusts the internal budget according to load.

[quality.js](../js/quality.js) defines the four presets. Start with `px` for the internal budget and `sortie` for the reconstruction target. The `HALO` array in the post pass weights the bloom pyramid. The four components of `uOpt` control bloom, the horizontal light streak, local exposure and sharpness. Motion blur, sharpening, exposure and grading finish the frame.

## Combat and controls

| Change | Where to start |
| --- | --- |
| Wave composition, score and slow motion | [game.js](../js/game.js) · `vague`, `auSol`, `temps`, `poursuite` |
| Flight model and ground warning | [vol.js](../js/vol.js) · `GAZ`, `joue`, `danger` and [flight.js](../js/flight.js) |
| Maneuver recognition | [combos.js](../js/combos.js) and the `COUPE`, `PLEIN`, `BASCULE` thresholds in [vol.js](../js/vol.js) |
| Pursuit, overshoot, wingmen | [ia.js](../js/ia.js) · `talonne`, `double`, `proie`, `assaut` |
| Dodge windows, weapons and collisions | [world.js](../js/world.js) · `FENETRE`, `IDEAL`, `PARFAIT`, `racle` |
| Ground columns and attacks | [sol.js](../js/sol.js) · `ENGINS`, `PISTES`, `arrose`, `eclate`, `guette` |
| Input, HUD and tutorial | [input.js](../js/input.js), [hud.js](../js/hud.js), [ink.js](../js/ink.js), [lecon.js](../js/lecon.js) |
| Localization | [langue.js](../js/langue.js), inline `L2` pairs in JavaScript and `data-fr` in [index.html](../index.html) |

## Build and test

The distributed game runs with `npm start`. The following steps are for development. Run commands from the repository root. Use a Python virtual environment for the Python dependencies.

### Simulation checks

```sh
npm install
python3 -m pip install numpy opencv-python pillow
python3 essais/relief.py
npm run essais
```

[The test runner](../essais/tout.mjs) runs simulated flights without a GPU. To run a subset, use `npm run essais -- poursuite missiles camera`. Regenerate the test height field after changing the island.

### Shader changes

Run the following after editing GLSL or a quality preset. Install the development dependencies first. The translator uses Rust's Cargo to install Naga.

```sh
npx playwright install chromium
cargo install naga-cli --version 31.0.1
node fabrication/webgpu/refaire.mjs
```

Commit the updated `assets/wgsl_*.png` files with the shader change. An unavailable translation can trigger a fallback to WebGL 2. Select WebGPU in Settings to retry after rebuilding.

### Asset generation

The scripts write into `assets/`. The headers list compiler, Python and font requirements. Run only the stages needed for a change.

| Stage | Command |
| --- | --- |
| Terrain, rivers, ground materials and smoke | `bash fabrication/ile/faire.sh` |
| Kría, Hrafn, missile, rocks and lower-detail meshes | `bash fabrication/avions/faire.sh` |
| Anti-air tank, missile launcher and fuel truck | `bash fabrication/engins/faire.sh` |

### Audio

[musique.js](../js/musique.js) keeps two tracks aligned at 86.4 BPM and crossfades over one bar starting on a beat. The player decodes four-bar blocks on demand. To prepare replacement tracks, start from your own masters and adjust the bar selections in [the music script](../fabrication/musique/faire.sh). Original full-length masters are not included.

```sh
bash fabrication/musique/faire.sh "Free sky.mp3" "Iron and Obsidian.mp3"
```

[radio.js](../js/radio.js) schedules lines, priorities and cooldowns. Static responds to distance, nearby terrain and hull damage. [audio.js](../js/audio.js) mixes the voices and synthesized effects. [voix.js](../js/voix.js) indexes the packed voice file.

Run `bash fabrication/voix/faire.sh` to repack the included takes. To audition eight new takes of a line, run `bash fabrication/voix/faire.sh jouer devant_B1`. Copy the chosen take into the takes directory and repack. Keep `phrases.json` and the subtitle table `TEXTE` consistent.

## Deploy

Serve `index.html`, `style.css`, `js/`, `assets/` and `three/` at the same relative paths. For GitHub Pages this repository serves the root of `main` with `.nojekyll`. Keep the license notices and source available alongside the game.

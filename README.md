# Sandur

**[Play Sandur in your browser](https://lazyluigi.github.io/sandur/)** · [Flight guide](docs/flight-guide.md) · [Rendering breakdown](docs/engineering.md) · [Run locally](#run-locally)

Fly a Kría fighter over a volcanic island. Dive through the cloud layer, follow a river through the gorge and use the terrain to shake a missile lock. If a fighter gets on your tail, cut the throttle and pull up. A well-timed Cobra puts it right in front of your guns.

[![A Kría fighter skims the sea under a basalt arch, kicking up two walls of spray. Click to play Sandur.](apercu.jpg)](https://lazyluigi.github.io/sandur/)

**New in 2.8.1** · Skim the sea in Free flight and look back at the spray. Then switch to Mist, dive through the cloud layer and watch sunlight follow the opening as it drifts downwind.

## First flight

Start with **Tutorial** to practice above the clouds. For a closer look at the island, choose **Free flight** and try the same route at dusk.

| Mode | Objective |
| --- | --- |
| Combat | Fly with two autonomous wingmen against increasingly difficult waves of aircraft and ground vehicles. |
| Training | Race through the gorge, hit the gates and stay low enough to avoid radar. |
| Free flight | Explore the island and practice maneuvers without enemies. |

On desktop, steer with the mouse, use the wheel for throttle, hold left click for the gun and right click for a missile. Press **F** for flares and **V** to change views. Touch and gamepad controls are also available. The [flight guide](docs/flight-guide.md) covers controls, maneuvers and scoring.

## Under the hood

Sandur uses Three.js with a custom WebGPU renderer and a WebGL 2 fallback. Both paths use the same scene and GLSL shader sources. During the build, a tool translates the shaders to WGSL and packages a library for each quality preset.

![The jet crosses the cloud layer. On the left, a diagnostic colors nearby clouds yellow and distant clouds blue. The right side shows the finished frame.](docs/images/clouds.jpg)

- **Clouds.** The renderer skips empty air and updates one pixel per 2 × 2 block in the main cloud pass each frame. It reprojects earlier samples to fill the other positions.
- **Water spray.** The shader traces the spray back to the flight path and launches individual droplets forward using the same ballistics. Foam lingers after the spray falls.
- **Terrain.** A quadtree places instances of one grid across the island. Nearby tiles get finer detail. Rivers blend overlapping patches of moving noise to follow the current.
- **Temporal upscaling.** The renderer tracks aircraft motion separately from the landscape and rejects stale samples when a wing uncovers the ground.
- **Combat.** Pursuers follow a short history of the player's path. During a close overshoot, the simulation slows while the camera keeps moving in real time.

[Explore the render passes, source files and asset tools →](docs/engineering.md)

## Run locally

Use Node.js 18 or later. The runtime dependencies and assets are included.

```sh
git clone https://github.com/LazyLuigi/sandur.git
cd sandur
npm start
```

Open [localhost:8000](http://localhost:8000) or the address printed by the server if that port is in use. You can also serve the directory with `python3 -m http.server 8000 --bind 127.0.0.1`. Opening `index.html` directly from disk can block ES module loading.

For a phone on the same trusted Wi-Fi network, run `npm run telephone` and open the LAN address printed in the terminal. Use the [HTTPS game page](https://lazyluigi.github.io/sandur/) to try WebGPU on a compatible device. If the game starts in WebGL 2, check **Settings** for the renderer selection. Lower the quality preset if the frame rate drops.

The interface is available in English and French. Radio dialogue is in English.

## License and credits

Created by [LazyLuigi](https://github.com/LazyLuigi) · [@theLazyLuigi](https://x.com/theLazyLuigi)

Sandur is distributed under [GPL-3.0-only](LICENSE). See [licenses and credits](LICENCES.md) for the flight effects adapted from M7mdt7’s work, soundtrack, radio voices, bundled Three.js and fonts.

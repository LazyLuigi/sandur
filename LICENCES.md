# Licenses and credits

Copyright (C) 2026 LazyLuigi (@theLazyLuigi).

The game code, terrain, models, textures, sound effects, music and radio voices are released under the GNU General Public License, version 3 only (`GPL-3.0-only`). See [LICENSE](LICENSE) for the full text.

## Soundtrack

LazyLuigi created both tracks with Suno using a Pro account. The project license covers both tracks.

| Track | Game asset |
| --- | --- |
| Free sky | `assets/calme.mp3` |
| Iron and Obsidian | `assets/combat.mp3` |

## Bundled third-party files

These components retain their own licenses. Keep the corresponding notices when redistributing them.

| Component | Files | Notice |
| --- | --- | --- |
| [jet-threejs-video](https://github.com/M7mdt7/jet-threejs-video) by M7mdt7. Adapted spray shape, noise and lighting, with inspiration for the vapor skirt, cloud opening and shafts of light. | `js/gerbe.js`, `js/percee.js`, parts of `js/fx.js` and `js/clouds.js` | [MIT, Copyright (c) 2026 M7mdt7](js/gerbe.js#L7-L30) |
| Three.js 0.184.0 | `three/three.module.min.js`, `three/three.core.min.js` | [MIT](three/LICENCE-three.txt) |
| B612 | `assets/b612.woff2`, `assets/b612-gras.woff2` | [SIL Open Font License 1.1](assets/LICENCE-b612.txt) |
| B612 Mono | `assets/b612-mono.woff2`, `assets/b612-mono-gras.woff2` | [SIL Open Font License 1.1](assets/LICENCE-b612-mono.txt) |
| Six Caps | `assets/six-caps.woff2` | [SIL Open Font License 1.1](assets/LICENCE-six-caps.txt) |

## Radio voices and tools

The radio voices in `assets/radio.mp3` were synthesized using Kyutai's [Pocket TTS](https://github.com/kyutai-labs/pocket-tts) (CC BY 4.0) with sherpa-onnx (Apache 2.0). The performance references in [fabrication/voix/exemples](fabrication/voix/exemples) were synthesized with Kokoro-82M v1.0 (Apache 2.0). No real person's voice was copied. The models and sherpa-onnx are not bundled.

Production and testing tools include Playwright, glslang, Naga, madmom, Rubber Band and the Python libraries listed in the individual scripts. These tools are installed separately.

The appearance of the clouds and the aircraft wake were inspired by [Cloud Surfing](https://github.com/Aureliengmz/cloud-surfing) by Lumaris (MIT). No files from that project are included.

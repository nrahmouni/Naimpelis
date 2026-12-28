# World2Code upstream

This directory vendors the public playable demos from:

- Repository: https://github.com/Westlake-AGI-Lab/World2Code
- Commit: `c2f7df82aabba8cc709b1e59dbdff40bb5605a01`
- Paper: https://arxiv.org/abs/2612.41084
- Project page: https://kevinwang363.github.io/World2Code/

Authors: Xuechen Wang, Yangguang Zhang, Yanming Yang, Bingshan Hu, Wenguan Wang, Weiwei Xu, Chi Zhang
(AGI Lab, Westlake University · Zhejiang University).

## What is vendored

The static WebGL 2 player (`index.html`, `app.js`, `style.css`), Three.js r180, Rapier 3D, runtime modules, and the six executable worlds (`cafe`, `rabbit-hole`, `bicycle`, `museum`, `racing`, `wukong`), including `demos/cafe/world/table.mp4` because Garden café replay fetches that clip locally.

## What is streamed

To keep the Naimpelis repository smaller, these large binaries are **not** committed:

- `demos/*/proxy.mp4`
- `demos/cafe/world/walk.mp4`
- `demos/*/render/first.png`

They stream from the pinned GitHub raw URLs and from the project-page comparison videos.

## License / attribution

GitHub currently lists **no SPDX license** for World2Code. Third-party notices from upstream are preserved in `THIRD_PARTY.md`, `vendor/THREE-LICENSE.txt` (MIT) and `vendor/APACHE-2.0.txt` (Rapier). Videos, images, names and likenesses remain subject to their respective owners.

The official World2Code video-to-world **agent source code is still marked “Coming soon”** upstream and is not part of this vendor drop.

Local player tweaks for Naimpelis:

- `?embed=1` hides the upstream header so the player can sit inside the RiffanTV section.
- Proxy / first-frame / walk-reel links point at the pinned upstream raw files.

# Sky Ruins

3D first-person movement parkour sandbox in the browser built with **Vite + TypeScript + Three.js**.

**Play in browser:** https://gjedy.github.io/sky-ruins/

## Movement Mechanics
- **B-Hop & Air-Strafe (`W A S D` + `Space`)** — momentum conservation on timed jumps and mid-air curve acceleration
- **Double Jump (`Space` in mid-air)** — directional air redirect; refreshes on ground, walls, jump pads, and rings
- **Wall-Run & Wall-Kick** — automatic run along gold monolith panels with camera tilt and speed-boosting kicks
- **Slide & Slope Boost (`Ctrl` / `C`)** — crouch slide under low arches and rocket down sloped ramps (40+ m/s)
- **Air Dash (`Shift` / `RMB` / `E`)** — instant burst along look vector; refreshed on ground, walls, pads, and turquoise rings
- **3-Phase Ledge Grab & Mantle + Superglide** — grab, pull up with 3D first-person arms, and step over ledges; press `Space` near the top for a Superglide launch
- **Pause (`Esc` / `P`)** — freezes physics & audio, sensitivity slider, fullscreen toggle

## Local Development
```bash
npm install
npm run dev
npm test
npm run build
```

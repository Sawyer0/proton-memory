# CNT(6,6) Proton-Wire 3D Viewer

A 100% client-side single-page web application for inspecting `CNT(6,6)` confined proton-wire simulations (`W16_H+` inside `C374H24`). All parsing, validation, sorting, excess-proton localization, caching, and WebGL rendering run strictly in your browser — **simulation files never leave your machine**.

## Features

- **Streaming Web Worker parsing** (`file.stream()` + `TextDecoder({ fatal: true })`):
  - Single-frame & concatenated multi-frame `.xyz` trajectories
  - Large Stampede3 Gaussian 16 `.log` files (9.7–40 MB+) with throttled progress (`250 ms` / `2 MB`), column-70 wrapped `Field=` route-card reconstruction (`Field=Z-20`, `Field=Z+20`), and `Standard` vs. `Input` orientation deduplication
  - Instant pre-flight rejection of binary `.chk` checkpoint files
- **Deterministic Validation Engine (`V1`–`V6`)**:
  - `V1` (**HARD_REJECT**): File integrity — rejects empty, binary/`.chk`, unsupported extensions, truncated blocks, and `NaN`/`Inf` coordinates
  - `V2` (**HARD_REJECT**): Full System (`447` atoms) CNT vs. water-wire role separation (`374 C + 24 H` caps, `16 O + 33 H`) and `< 0.5 Å` overlap detection
  - `V3` (**HARD_REJECT**): Exact topology (`447` or `49` atoms) and mixed-batch rejection
  - `V4` (**HARD_REJECT** / **SOFT_BLOCK_WITH_OVERRIDE**): Gaussian 16 termination and convergence criteria; crashed runs are rejected, incomplete wall-time stops (e.g., Step 158) offer an explicit **"Inspect partial frames anyway"** override
  - `V5` (**WARNING**): Compares internal `Field=` header against filename tags without silently flipping signs
  - `V6` (**WARNING** / **HARD_REJECT**): Orders `O₁–O₁₆` along the tube axis, localizes the hydronium host (`O₅`, `O₈`, `O₁₂`, etc.), counts `+z`/`-z` O–H bond orientations, and flags `> 3.5 Å` O–O gaps or shared Zundel ties
- **Auto-Sorting & Timeline Stitching**:
  - Auto-selects `field_sweep` (`Fzm → F0 → Fzp`), `continuation_step` (`F0 → F0_restart → F0_restart2`, `Step1 → Step2 → Step10`), or `natural_filename`
  - Manual drag-and-drop (and Up/Down button) reordering via the **Files** drawer
- **Interactive Three.js 3D Viewer**:
  - Dual-composer **selective Unreal Bloom** highlighting only the active excess-proton host halo and proton core
  - Zero-GC `InstancedMesh` rendering for water wire, bonds, O–H orientation arrow cones (`+z` cyan / `-z` rose), and optional semi-transparent CNT(6,6) shell (bypassed in Water-Only mode)
  - Crisp DOM subscript `CSS2D` labels (`O₁–O₁₆`, `H⁺ @ Oₙ`), camera presets (`Axial View`, `Side Profile`, `Focus Proton`), representation toggles (`Atoms`, `Bonds`, `Atoms + Bonds`), and `0.5x–5x` timeline playback
  - Compact 6-step anchored walkthrough (first-time auto-open, `localStorage` persisted) and collapsible **`? Guide`** color legend
- **Local Browser Cache (IndexedDB)**:
  - Opt-in **Save locally** button stores compact parsed `SimulationDataset` records (10-session LRU cap) for instant reload without re-parsing 30–40 MB logs
  - Preserves exact validation, `PARTIAL`, and warning flags across reloads; isolated per browser profile and origin
- **Responsive Design**:
  - Side-by-side **Upload** and **Saved Locally** panels on desktop (`>= 960px`)
  - Clean stacked mobile flow (`banners → 3D canvas → timeline → controls → telemetry → legend`) with zero horizontal overflow or HUD overlap

## Architecture

Hexagonal (ports-and-adapters) layout with strict TypeScript (`strict: true`) and modular `< 200`-line source files:

```text
src/
├── domain/      # Canonical immutable TypeScript schema
├── ports/       # FileParserPort and DatasetCachePort interfaces
├── adapters/    # Streaming .xyz & Gaussian 16 .log parsers + shared line streamer
├── workers/     # Dedicated module Web Worker with cancellation support
├── validation/  # Pure V1–V6 validation gates and proton-chain localization
├── sorting/     # Pure field-sweep, continuation, natural, and manual sorters
├── storage/     # IndexedDB cache adapter, LRU builder, and in-memory test adapter
├── state/       # Deterministic 4-state machine (idle | parsing | error | ready)
├── viewer/      # Three.js scene, selective bloom, instancing, labels, HUD, walkthrough
└── ui/          # Upload, Parsing, Error, ReadyWorkspace, SortDrawer, SavedSessionsList
```

## Getting Started

```bash
npm install
npm run dev
```

## Scripts

| Command | Description |
| --- | --- |
| `npm run dev` | Start Vite dev server |
| `npm run typecheck` | Run `tsc --noEmit` |
| `npm test` | Run Vitest unit & integration test suite |
| `npm run build` | Type-check and build production bundle to `dist/` |
| `npm run preview` | Preview the production build locally |

## Deployment (Vercel)

Because the app is 100% static with no backend, environment variables, or API keys:

- **Framework Preset**: `Vite`
- **Build Command**: `npm run build`
- **Output Directory**: `dist`

All uploaded `.xyz` and `.log` files remain strictly inside each user's browser.

## License

Licensed under the [PolyForm Noncommercial License 1.0.0](https://polyformproject.org/licenses/noncommercial/1.0.0/) (`SPDX: PolyForm-Noncommercial-1.0.0`) — see [LICENSE](LICENSE).

- Free to view, use, modify, and share for **noncommercial purposes** (personal, educational, academic research, and qualifying noncommercial organizations).
- **Commercial use is prohibited** without written permission from the copyright holder.
- *Note: Because commercial use is restricted, this is technically a **source-available** license rather than an OSI-approved open-source license.*


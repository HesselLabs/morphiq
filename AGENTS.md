# MorphiQ contributor guide

## Product

MorphiQ is a lightweight, offline desktop application for transparent 2D image
morphology and target-size analysis. The v0.1 workflow is Open → Calibrate →
Segment → Inspect → Measure → Export. It is not an ImageJ replacement, an AI
recognition platform, or a true 3D particle-sizing instrument.

## Required stack

- Tauri 2, Rust, React, TypeScript, Vite, and pnpm.
- Frontend owns UI, canvas interaction, parameter control, presentation state,
  charts, and user actions.
- Rust owns decoding, TIFF metadata, source sessions, preprocessing,
  segmentation, morphology, connected components, measurements, statistics, and
  export.
- The application must remain fully offline. Do not add Python sidecars, OpenCV
  system dependencies, Electron, cloud services, databases, accounts, remote
  uploads, AI/LLM services, SAM, YOLO, or deep-learning runtimes.

## Directory boundaries

- `src/components`: reusable UI/chrome and viewer primitives.
- `src/features`: workflow-specific UI and adapters.
- `src/stores`: the single authoritative frontend analysis state.
- `src/lib`: IPC, units, strings, and pure helpers; no image algorithms.
- `src-tauri/src/image`: image sessions, decoding, metadata, and previews.
- `src-tauri/src/analysis`: pure analysis algorithms and tests.
- `src-tauri/src/commands`: coarse-grained Tauri API only.
- `src-tauri/src/export`: CSV, overlay, and session persistence.
- Never place substantial analysis logic in React components.

## UI principles

- The image viewer is the visual and interaction center.
- Use compact desktop-tool rails, dividers, lists, and aligned controls. Avoid
  dashboard cards, giant radii, marketing layout, decorative gradients, rainbow
  color, or heavy overlay fills.
- Keep Original, Mask, and Overlay transforms identical. Units and processing
  state must always be visible.
- All product strings go through `src/lib/i18n.tsx`; do not scatter literal UI
  copy through components.
- Overlay states: cyan included, amber selected/calibration, muted red excluded.
- Preserve responsive use at 960 × 640 and ordinary 1080p screens without page
  overflow.

## Scientific correctness

- Measurements are 2D image-based apparent dimensions. Never imply an automatic
  correspondence to a true 3D size distribution.
- Without confirmed calibration, report only px and px².
- D10/D50/D90 in v0.1 are number-weighted percentiles of included equivalent
  circular diameters.
- Equivalent circular diameter is `2 * sqrt(area / pi)`.
- Area fraction is included target pixels divided by valid analyzed ROI pixels.
- Circularity is `4*pi*area/perimeter²`; perimeter implementation must be stated
  in `docs/analysis-method.md`.
- An ROI boundary is an analysis border for border-object exclusion.
- Intensity segmentation identifies a user-defined target, not a material class.

Do not silently change measurement definitions. Any change to equivalent
diameter, D10/D50/D90, area fraction, circularity, perimeter, or border handling
must update algorithm tests and `docs/analysis-method.md` in the same change.

## Naming and APIs

- TypeScript: `camelCase` values/functions, `PascalCase` types/components.
- Rust: standard `snake_case`; serialized API fields use `camelCase` via serde.
- One `AnalysisConfig` is the source of truth; do not duplicate parameter state
  across components.
- Prefer a small number of coarse commands (`open_image`, `update_analysis`,
  `exclude_object`, `export_csv`, etc.) over many granular IPC calls.
- Return actionable errors; never expose panics or raw index errors to users.

## Tests and dependencies

- Rust analysis changes require focused unit tests and `cargo test`.
- Frontend unit/state/unit-conversion changes require `pnpm test`.
- Verify `pnpm build` for every UI change and a Tauri compile/build for release
  work.
- Test both synthetic known geometry and representative read-only files in
  `260824/`; never modify reference inputs.
- Before adding a dependency, check the standard library and existing packages.
  Choose small, maintained packages and document any meaningful tradeoff.
- Tauri permissions must remain least-privilege. Do not enable shell execution or
  broad filesystem scopes.

# Morphiq

Lightweight image morphology and target analysis desktop app.

## What it does

Morphiq provides one offline workflow for SEM, TEM, optical microscopy, and
metallography images:

```text
Open → Calibrate → Segment → Inspect → Measure → Export
```

It measures user-defined particles, pores, dispersed phases, agglomerates, or a
custom target in a 2D image. It is not an ImageJ replacement and does not claim to
recognize material classes.

## Features

- TIFF, PNG, JPEG, BMP, and WebP import; 8-bit grayscale/RGB and 16-bit grayscale.
- Cached Rust image sessions with a downsampled display preview.
- Cautious FEI pixel-size metadata detection, manual pixel scale, and scale-line
  calibration.
- Shared zoom/pan/fit/100% viewer with Original, Mask, and Overlay modes.
- Rectangular ROI for excluding scale bars and instrument information.
- Dark/bright targets, Otsu/Sauvola-style adaptive/local-contrast/manual
  threshold, light smoothing/background correction, opening, and closing.
- Analysis-target terminology is separate from transparent, explicitly applied
  starting presets; selecting a target is never presented as material recognition.
- 8-connected components, equivalent circular diameter, area, pixel-edge
  perimeter, circularity, bounding box, aspect ratio, centroid, and border state.
- Diameter, circularity, aspect-ratio, and border filters with explicit exclusion
  reasons shared by overlay, statistics, distribution, and CSV export.
- Number-weighted mean/median/std dev/D10/D50/D90, 2D area fraction, and histogram.
- Overlay object selection, individual exclusion/undo, and restore all.
- Repeated-context CSV, original-resolution annotated PNG, JSON sessions, and
  offline Word/PDF analysis reports with original/annotated images, a distribution
  chart, statistics, parameters, and the scientific 2D-measurement note.
- Signed in-app updates from GitHub Releases, manual/optional automatic checks,
  and release notes on the first launch after an upgrade.
- English/Simplified Chinese UI, system/light/dark themes, and a compact desktop
  layout.

## Screenshots

The implementation follows the production concepts in
[`docs/design/workspace-concept.png`](docs/design/workspace-concept.png) and
[`docs/design/calibration-object-concept.png`](docs/design/calibration-object-concept.png).

![Morphiq workspace](docs/screenshots/workspace.png)

Additional interaction states:
[`scale-line calibration`](docs/screenshots/calibration-line.png) and
[`object inspection`](docs/screenshots/object-inspector.png).

## Architecture

React owns the application shell, controls, SVG interaction layer, chart, and
single frontend config state. Tauri IPC sends coarse commands to Rust. Rust owns
source pixels, TIFF/metadata handling, the full analysis pipeline, measurements,
statistics, and exports. See [`docs/architecture.md`](docs/architecture.md).

## Development

Requirements:

- Node.js 20+ and pnpm 10+
- Current stable Rust toolchain
- Tauri 2 platform prerequisites (WebView2 and MSVC build tools on Windows)

```bash
pnpm install
pnpm tauri dev
```

Checks:

```bash
pnpm test
pnpm build
cd src-tauri
cargo test
```

## Build

```bash
pnpm tauri build
```

On Windows, Tauri creates an NSIS installer under
`src-tauri/target/release/bundle/nsis`. Release builds require the updater signing
private key via `TAURI_SIGNING_PRIVATE_KEY`. Windows Authenticode signing is not
configured. See [`docs/updating.md`](docs/updating.md) for the release procedure.
Only update checks/downloads use the network; image analysis remains offline.

## Scientific notes

Morphiq reports 2D image-based apparent dimensions. Without confirmed
calibration, output remains in px and px². v0.1 D10/D50/D90 are number-weighted
percentiles of included equivalent circular diameters; area fraction is included
target pixels divided by valid ROI pixels. Definitions and perimeter details are
in [`docs/analysis-method.md`](docs/analysis-method.md).

## Roadmap

### v0.1

- [x] image import and TIFF preview
- [x] scale calibration and rectangular ROI
- [x] global/adaptive/local-contrast threshold, morphology, and connected components
- [x] equivalent diameter, statistics, and histogram
- [x] manual exclusion, CSV, and original-resolution overlay export
- [x] offline Word/PDF reports with image evidence and analysis charts

### v0.2

- [ ] Feret maximum diameter
- [ ] distance-transform/marker watershed after validation
- [ ] batch analysis and user-named presets
- [ ] broader vendor-specific calibration metadata
- [ ] session image-hash verification

### Later

- Optional segmentation-engine plugins, including carefully validated AI methods
- Batch experiments and report generation

The governing principle is: **simple enough for routine use, transparent enough
for scientific work.**

# Architecture

MorphiQ is an offline Tauri 2 desktop application. React owns interaction and
presentation; Rust owns image data and scientific computation. Large source
pixels are never materialized as JavaScript arrays.

## Boundary

```text
React UI / SVG interaction layer
        │ AnalysisConfig + user actions
        ▼
Tauri IPC (coarse commands)
        │
        ▼
Rust image session ── cached source pixels + preview + latest labels
        │
        ├── preprocessing / threshold / morphology
        ├── connected components / measurement / statistics
        └── CSV / full-resolution overlay / DOCX/PDF report / JSON session export
```

The frontend has one authoritative `AnalysisConfig` in
`src/stores/analysis-store.tsx`. Controls patch that object; a short debounce sends
the complete config to `update_analysis`. Components do not keep independent
copies of threshold, filters, ROI, or calibration.

`I18nProvider` owns the `en` / `zh-CN` locale, persists the user's choice in the
local webview, and exposes one typed string contract to all rendered surfaces.
Scientific units and measurement definitions remain locale-independent.

## Frontend

- `src/app`: shell and providers.
- `src/components/layout`: compact toolbar, rails, and status bar.
- `src/components/image-viewer`: pan, zoom, fit, 100%, shared image transform,
  ROI/calibration drawing, object hit requests, and optional IDs.
- `src/features`: calibration, segmentation controls, measurement inspector, and
  results presentation.
- `src/stores`: session/config/result state and IPC orchestration.
- `src/lib`: Tauri adapter, typed bilingual strings, units, histogram calculation,
  and pure config helpers.

Original, Mask, and Overlay are same-size preview images placed in the same viewer
stack. ROI and calibration geometry use an SVG `viewBox` in original-image pixel
coordinates, so switching modes cannot shift alignment.

## Rust

- `image/loader.rs`: decode TIFF/PNG/JPEG/BMP/WebP, identify source bit depth,
  retain u16 analysis luminance, create an RGBA display preview, and create an
  in-memory session.
- `image/metadata.rs`: cautiously parse explicit FEI `Scan.PixelWidth` and scan
  resolution from vendor metadata. Generic TIFF DPI is ignored as scientific
  scale.
- `analysis`: pure preprocessing, Otsu/adaptive/local-contrast/manual threshold,
  morphology, 8-connected components, measurements, filtering, and statistics.
- `export`: repeated-context CSV, original-resolution annotated PNG, compact JSON
  session files, and self-contained DOCX/PDF reports. Report images and the
  Sturges-binned distribution chart are rendered in Rust from the same immutable
  analysis snapshot used for statistics.
- `commands`: coarse, user-action-oriented Tauri API.

`AppState` owns a mutex-protected map of image sessions. A session retains:

- original RGBA pixels for full-resolution export;
- original-range u16 grayscale pixels for analysis, including true 16-bit data;
- a display-size RGBA preview;
- current config and manual exclusions;
- the latest component label map and measurements.

## Image loading lifecycle

1. The native dialog or Tauri drag event returns a user-selected path.
2. `open_image` decodes once and stores original pixels in Rust.
3. Rust generates a preview with a maximum edge of 1,800 px.
4. Explicit vendor calibration and a data-bar-excluding ROI may be suggested.
5. The frontend receives image facts, preview data URL, and initial config only.

Physical calibration metadata remains unconfirmed until the user applies it.

## Analysis lifecycle

1. UI patches the single config.
2. After debounce, `update_analysis` validates ROI and scale.
3. Rust preprocesses cached grayscale data, thresholds, cleans the binary mask,
   labels components, applies filters/manual exclusions, and computes statistics.
4. Rust returns a mask preview, inspectable overlay preview, measurements, and
   statistics from the same result snapshot.
5. Clicking Overlay sends only an original-pixel coordinate; Rust uses the label
   map to select the exact object and re-renders selection color.
6. Manual exclusion reuses the same pipeline and therefore updates overlay,
   object count, statistics, and histogram together.

## Export lifecycle

- The frontend obtains an explicit native save path.
- `export_csv` writes every candidate object plus analysis context and exclusion
  state.
- `export_overlay` draws contours and optional IDs onto original RGBA pixels, not
  a screenshot of the preview.
- `export_report` first prepares a detached report bundle (downsampled display
  copies of the original and full-resolution overlay, chart, statistics, and
  config), releases the session lock, then writes DOCX or PDF. Reports are fully
  offline and include current target terminology, filters/manual exclusions,
  number-weighted percentiles, and the 2D apparent-dimension disclaimer.
- `save_session` stores image path, config, target, ROI, calibration, and manual
  exclusions. It never embeds the TIFF.

## Security

Only Tauri core and native dialog default permissions are enabled. There is no
shell plugin, general filesystem plugin, network service, account, database, or
remote upload. Rust reads/writes only paths returned by a user action and passed
to the narrow commands.

## Segmentation engine boundary

The current engine is a classical intensity pipeline isolated under
`src-tauri/src/analysis`. UI types do not depend on a specific algorithm beyond
`AnalysisConfig`. A later engine interface can add other implementations without
putting model logic into React, but v0.1 deliberately contains no AI segmentation.

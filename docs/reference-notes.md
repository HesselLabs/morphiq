# Reference review

Reviewed on 2026-08-25 before implementation. The repository did not contain an
existing application; the only initial content was `260824/`, which is treated as
the reference-data directory. Its 28 TIFF files were inspected as rendered images
and through their TIFF/FEI metadata. The source files are read-only inputs and must
not be modified, renamed, or copied into product source/assets.

## What is in the reference set

- All files are Axia ChemiSEM images of porous or dispersed microstructures at
  500×, 1,000×, 2,000×, 5,000×, and 10,000×.
- 23 files are 1,536 × 1,094 RGB, 8-bit-per-channel TIFFs. The scientific image
  region reported by metadata is 1,536 × 1,024; the final 70 rows are a black
  instrument information bar.
- 5 files are 3,072 × 2,188 RGB, 8-bit-per-channel TIFFs. Their scientific image
  region is 3,072 × 2,048; the final 140 rows are the same information bar.
- The visible specimen information is effectively grayscale, but some paired
  files contain colored/manual measurement annotations. RGB must therefore be
  decoded faithfully before conversion to analysis luminance.
- No true 16-bit grayscale example is present. 16-bit support must be verified
  with synthetic fixtures in addition to this reference set.
- Unannotated and manually annotated pairs are present, for example `_003` /
  `_004` and `_006` / `_007`. The annotated versions are useful for qualitative
  comparison, but are not clean segmentation inputs because the labels and
  measurement lines become foreground pixels.

## Scale and metadata findings

The files contain FEI metadata in TIFF tag `34682`. It provides explicit SI-valued
`Scan.PixelWidth`, `Scan.PixelHeight`, horizontal field size, and the actual scan
resolution. These values agree with the rendered scale bars and are suitable for
an auto-filled calibration that the user can confirm.

| Acquisition | Scan resolution | Pixel width | Visible scale bar |
| --- | ---: | ---: | ---: |
| 10,000× | 1,536 × 1,024 | 8.26823 nm/px | 3 µm |
| 10,000× | 3,072 × 2,048 | 4.13411 nm/px | 3 µm |
| 5,000× | 1,536 × 1,024 | 16.5365 nm/px | 5 µm |
| 5,000× | 3,072 × 2,048 | 8.26823 nm/px | 5 µm |
| 2,000× | 1,536 × 1,024 | 41.3411 nm/px | 10 µm |
| 1,000× | 1,536 × 1,024 | 82.6823 nm/px | 30 µm |
| 500× | 1,536 × 1,024 | 165.365 nm/px | 50 µm |

The generic 96/192 DPI TIFF tags describe display density, not specimen scale,
and must never be interpreted as nm/px or µm/px. Vendor metadata detection should
surface its source and require confirmation rather than silently guessing.

## Image-content observations

- The clearest targets are dark pores on a lighter matrix. Their size spans from
  small near-circular pits at 10,000× to irregular micron-scale voids at 5,000×.
- Topographic edges and fractured ridges are also dark or bright. Intensity alone
  cannot prove that a region is a pore; the UI must consistently describe the
  segmented class as the user-defined target.
- Background intensity changes gradually across some fields and strongly around
  relief features. Light smoothing and background correction are useful, but the
  uncorrected original must remain inspectable.
- Several pores merge through narrow necks, so connected-components results can
  contain agglomerated regions. A reliable basic component pipeline is more useful
  for v0.1 than an unreliable watershed.
- The bottom data bar, scale bar, labels, and manually drawn measurement text are
  high-contrast structures that will be segmented unless excluded by ROI/crop.
- The 3,072-pixel images demonstrate the need for preview processing and cached
  source sessions even though this set does not reach the 5K–8K target range.

## UI/UX implications

### Worth borrowing

- The instrument images keep acquisition facts in one compact, low-height strip.
  MorphiQ should use the same information-density principle in its status bar,
  without reproducing the instrument styling.
- The physical scale bar is visually direct. Calibration-line mode should show a
  thin line, endpoint handles, measured pixel length, entered physical length, and
  the calculated scale together.
- Manual annotations demonstrate that users need object-level inspection and
  traceability. Overlay IDs should be optional and selection should reveal a
  precise measurement inspector.

### Canvas behavior

- Fit should initially frame the complete source, but ROI selection must make it
  easy to exclude the instrument strip. An explicit “analyze ROI only” mode is
  safer than silently cropping pixels.
- Pan and wheel zoom must remain available in Original, Mask, and Overlay modes;
  all modes must share the same transform so alignment never changes.
- Overlay should use thin cyan contours, a very light translucent fill, amber for
  selection, and muted red for excluded objects. Permanent dense labels like the
  annotated reference files would hide morphology, so IDs default to off or use
  adaptive visibility at low zoom.
- Pixel coordinates must be based on the original image, not the downsampled
  preview, and the ROI boundary must count as a border for border exclusion.

### Parameters users are most likely to adjust

1. Target type and dark/bright foreground polarity.
2. ROI, especially to remove the 70/140-pixel instrument information bar.
3. Confirmed metadata scale or a manual scale line.
4. Otsu/manual threshold, then minimum equivalent diameter.
5. Light smoothing/background correction for uneven relief.
6. Border exclusion and individual false-positive exclusion.

### What not to copy

- Do not burn measurement text or lines into the working image.
- Do not show every object ID at every zoom level; the supplied annotated images
  illustrate how quickly labels obscure the specimen.
- Do not infer “pore” solely from darkness, and do not present 2D apparent size as
  a true 3D particle-size distribution.
- Do not use the TIFF DPI tags as scientific calibration.
- Do not include the black instrument bar, scale-bar glyphs, or annotations in the
  default analyzed region when trustworthy scan-height metadata is available;
  instead propose an ROI and leave the decision visible and reversible.

## Reference-driven acceptance checks

During implementation, at minimum test one unannotated 1,536-pixel TIFF, one
unannotated 3,072-pixel TIFF, and one annotated pair. Confirm decoded dimensions,
FEI pixel scale, proposed scientific-image ROI, dark-target threshold response,
overlay alignment, and that labels/data bars can be excluded without changing the
source. Results are qualitative unless compared against synthetic known geometry.

## Full-set segmentation audit (2026-08-26)

All 28 TIFF files were decoded, calibrated from FEI metadata, analyzed at full
resolution, and reviewed as Original/Overlay comparisons. File compatibility was
28/28, but compatibility must not be confused with segmentation accuracy.

- Default dark-target Otsu was highly fragmented on 13/28 files using the UI's
  fragmentation definition; included counts ranged from 43 to 31,351.
- Sauvola-style Adaptive removed the fragmentation warning on this set, but
  severely under-selected several low-contrast KP8128 fields.
- The added Local contrast method with opening level 1 produced inspectable,
  non-fragmented candidates across the set and recovered subtle KP8128 features.
  It still selects topographic texture and is therefore an optional starting
  method, not an accuracy claim.
- Clear 5,000×–10,000× dark pores are the most usable cases. Rough 500×–2,000×
  surfaces remain difficult for intensity-only segmentation.
- Files containing red manual annotations remain unsuitable for clean automated
  quantitation because the annotations alter source luminance.

The permanent Rust regression opens and analyzes every reference TIFF with the
Local contrast starting settings. Its assertions guard decoding, gross
fragmentation, and output generation; pixel-level accuracy still requires human
ground-truth masks.

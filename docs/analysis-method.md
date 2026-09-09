# Analysis method

MorphiQ measures user-defined foreground regions in a two-dimensional image.
Results are **2D image-based apparent dimensions**. They must not automatically
be interpreted as true 3D particle-size distributions or as a replacement for
volumetric particle-sizing instruments.

## Source intensity and calibration

Decoded 8-bit values are expanded to the internal u16 range. True 16-bit
grayscale values are retained without conversion to 8-bit. RGB/RGBA sources are
converted to u16 luminance using Rec. 709 weights:

```text
Y = 0.2126 R + 0.7152 G + 0.0722 B
```

Without a confirmed calibration, lengths and areas are reported as px and px².
With calibration, a single SI `meters_per_pixel` value is converted to the chosen
display unit. Generic TIFF DPI is not scientific scale. Explicit FEI
`Scan.PixelWidth` can be proposed, with its source visible, and requires user
confirmation.

## ROI

The analyzed rectangle is validated against original source dimensions. Pixels
outside it are never foreground. Its perimeter is treated as an image border for
border-object handling. FEI scan-resolution metadata may propose an ROI that
excludes the rendered instrument information strip; the operation is visible and
reversible.

## Preprocessing

- **Smoothing 0–5**: a separable square mean filter whose radius is the displayed
  level in pixels.
- **Background correction / Light**: subtracts a large local mean (radius between
  12 and 48 px, scaled from image size) and recenters normalized intensity at 0.5.

These are intentionally few, interpretable controls. The original view remains
available at all times.

## Threshold

Manual threshold is normalized to 0–100% of source range. Dark foreground keeps
values at or below the cutoff; bright foreground keeps values at or above it.

Otsu uses 256 bins over valid ROI pixels and selects the cutoff that maximizes
between-class variance. The chosen bin's upper edge is used so pixels within the
selected dark-class bin remain included. A normalized applied threshold is shown
in the UI.

**Adaptive** is a Sauvola-style local threshold for images with uneven or
low-contrast backgrounds. For each pixel, a local mean `m` and standard deviation
`s` are computed in a square window constrained to the active ROI:

```text
T = m × [1 + k × (s / R - 1)]
R = 0.5 for normalized intensity
```

The window radius is `2.5%` of the shorter ROI dimension, clamped to `15–64 px`.
The UI sensitivity maps monotonically to `k = 0.30–0.05`: higher sensitivity
retains more locally contrasting pixels. Bright-target processing uses the same
definition on inverted intensity. Adaptive mode disables the separate background
correction control because the threshold itself already estimates local
background. It is based on the classical method described by
[Sauvola and Pietikäinen (2000)](https://doi.org/10.1016/S0031-3203(99)00055-2),
not a learned classifier.

**Local contrast** is an additional local z-score threshold intended for subtle
microscopy contrast that Sauvola may miss. It does not replace Otsu or Adaptive.
For every pixel, MorphiQ computes a local mean `m` and standard deviation `s`
over the same bounded local window, then evaluates the signed contrast `C`:

```text
Dark target:   C = m - pixel
Bright target: C = pixel - m
Selected when C >= max(z × s, 0.75 / 255)
```

Sensitivity maps monotonically to `z = 3.0–0.75`; higher sensitivity lowers the
required local z-score. The absolute floor keeps a uniform or nearly uniform
region from becoming foreground. Because genuine surface texture can also have
strong local contrast, users must inspect object boundaries in Overlay. The pore
starting preset combines Local contrast with one iteration of binary opening;
the threshold method itself does not silently apply morphology.

Analysis target and segmentation are deliberately separate concepts. Particle,
pore, dispersed-phase, and agglomerate choices determine scientific terminology.
An explicitly applied starting preset may update threshold, smoothing, opening,
and closing, but it does not identify material class and never changes the user's
Dark/Bright choice.

## Morphology

Cleanup uses a 3 × 3 square neighborhood and at most three iterations:

- Noise removal: binary opening (erosion, then dilation).
- Gap filling: binary closing (dilation, then erosion).

Outside-ROI pixels are background.

## Connected components and borders

Foreground uses 8-neighbor connectivity. Each component receives a stable scan-
order ID, pixel area, bounding box, pixel-center centroid, perimeter, and border
flag. A component touches a border when any of its pixels touches the active ROI
edge. Optional border exclusion affects statistics but preserves the object in
the inspectable overlay/export with an exclusion reason.

Touching targets remain one component in v0.1. No unreliable watershed is
advertised; distance-transform/marker watershed remains a later engine extension.

## Equivalent circular diameter

For object area `A`:

```text
Deq = 2 × sqrt(A / π)
```

The same formula is applied in pixel or calibrated physical area. A synthetic
radius-50-px disk test verifies the raster result within 1 px diameter.

## Perimeter and circularity

Perimeter is the number of foreground pixel edges exposed to background in the
four cardinal directions (a 4-connected pixel-edge perimeter). With scale `s`,
physical perimeter is `edge_count × s`.

```text
Circularity = 4πA / P²
```

The value is clamped to `[0, 1]` to suppress impossible values caused by discrete
raster edge effects. This perimeter definition is simple and reproducible but is
resolution-dependent; comparisons should use images acquired and calibrated at
appropriate, comparable resolution.

## Bounding box and aspect ratio

Bounding-box width and height include all component pixels. Aspect ratio is the
larger bounding-box side divided by the smaller side, so it is always at least 1
for a non-empty object.

## Filters and manual exclusion

Minimum/maximum filters use equivalent circular diameter in the current display
unit (or px without scale). Shape filters can additionally require a minimum
circularity in `[0, 1]` or a maximum bounding-box aspect ratio (at least `1`).
All enabled filter rules are combined with logical AND: an object must satisfy
every active size and shape limit to remain included.

Circularity filtering uses the same four-connected pixel-edge perimeter defined
above. It is therefore resolution-sensitive, especially for very small connected
regions. The UI recommends setting a scientifically sensible minimum diameter
before using circularity as an exclusion rule. Shape thresholds are user-defined
quality criteria, not automatic material classification.

Manual exclusion is stored separately from algorithmic filters. Exclusion reason
precedence is manual, border, minimum/maximum diameter, minimum circularity, then
maximum aspect ratio. Only included objects enter statistics, distribution, and
area fraction; all candidates remain inspectable and exported with their explicit
exclusion reason.

## Statistics

v0.1 uses a **number-weighted equivalent-diameter distribution**. D10, D50, and
D90 are respectively the 10th, 50th, and 90th percentiles of included object
diameters. Sorted-value interpolation uses position `p × (N - 1)` with linear
interpolation between adjacent ranks. Standard deviation is the population
standard deviation of included diameters.

Histogram Auto bins use Sturges' rule `ceil(log2(N) + 1)`, clamped to 6–50 bins.
Users may select 10, 20, 30, or 50 bins. Histogram count, statistics, and overlay
are derived from the same analysis result.

## Area fraction

```text
Area fraction (%) = included target pixels / valid ROI pixels × 100
```

This is a two-dimensional area fraction. Border-, size-, shape-, and manually
excluded objects do not contribute to the numerator.

## Error and uncertainty notes

Segmentation identifies the user-defined foreground, not material identity.
Topography, charging, shadows, labels, scale bars, and instrument data bars can
produce similar intensity. ROI, Overlay, object inspection, and manual exclusion
exist so the result can be checked rather than treated as automatic truth.
When most detected components are only a few pixels wide and object density is
very high, the UI reports a fragmentation advisory. The warning does not alter
measurements; it directs the user to inspect Adaptive thresholding, opening, and
minimum-diameter filtering.

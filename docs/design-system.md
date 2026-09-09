# MorphiQ interface design system

The production UI is based on the accepted concepts in
`docs/design/workspace-concept.png` and
`docs/design/calibration-object-concept.png`. The generated images are design
references only; all product UI, icons, charts, overlays, and text are implemented
as code-native React/SVG/canvas elements.

## Visual direction

A compact, dark scientific desktop editor: quiet chrome, crisp separators, dense
controls, and a large neutral image stage. It should feel closer to an instrument
workspace or code/image editor than a website dashboard. No cards, gradients,
glows, glass, bento grid, or marketing ornament.

## Layout

- App window: full viewport, minimum usable size 960 × 640.
- Title/toolbar: 48 px, single row, no wrapping.
- Left parameter rail: 268 px default, 232–340 px resizable.
- Center: takes all remaining space; charcoal stage and fitted image.
- Right results rail: 360 px default and 320–420 px resizable on large screens.
- Status bar: 24 px.
- At narrow widths, rails shrink to their minimum before the right rail becomes a
  toggleable inspector; the canvas never receives horizontal page overflow.
- Primary region boundaries use 1 px dividers, not detached surfaces.

## Color lock

The accepted concept is dark neutral, not tinted blue and not off-white.

| Token | Value | Use |
| --- | --- | --- |
| `--bg-app` | `#171b1e` | root chrome |
| `--bg-panel` | `#1d2226` | side rails |
| `--bg-raised` | `#252b30` | controls and selected rows |
| `--bg-canvas` | `#111518` | image stage |
| `--border` | `#3b4349` | primary dividers |
| `--border-soft` | `#30373c` | rows/control borders |
| `--text` | `#edf1f3` | primary text |
| `--text-muted` | `#a9b2b8` | secondary text |
| `--accent` | `#2f86ca` | active controls |
| `--contour` | `#61d4e4` | included-object contour |
| `--selection` | `#e3a33a` | selected object/calibration line |
| `--excluded` | `#d8574d` | excluded object/destructive action |
| `--success` | `#59a96a` | confirmed calibration |

Overlay fill stays below 12% opacity. Image pixels must not receive a color wash.

## Typography

- Family: `Inter`, `Segoe UI`, `SF Pro Text`, system sans-serif fallbacks.
- Toolbar product name: 16 px / 600.
- Section title: 11 px / 650 / 0.06 em tracking / uppercase.
- Controls and data rows: 12 px / 400–500 / 18 px line height.
- Captions and status: 11 px / 400.
- Numeric output uses tabular numerals.
- No browser-default control typography; inputs/buttons inherit the UI family.

## Geometry and depth

- Spacing scale: 4, 6, 8, 12, 16, 20 px.
- Control height: 28 px; toolbar control height: 30 px.
- Radius: 3 px for inputs, 4 px for buttons, 5 px maximum.
- Shadows: none in the shell; a very small shadow is permitted only for menus.
- Focus ring: 2 px accent outline with 2 px offset.

## Component families

- `ToolbarButton`: icon + text or compact text-only view action; active view is a
  solid accent rectangle.
- `PanelSection`: bordered rail section with a compact disclosure header; content
  uses aligned fields rather than an inner card.
- `SegmentedControl`: equal-width rectangular options, one accent-selected.
- `FieldRow`: label and compact numeric/select field with explicit units.
- `ImageStage`: shared transform for Original, Mask, and Overlay; SVG interaction
  layer for ROI, calibration line, contours, labels, and hit targets.
- `StatisticsRows`: label/value pairs with tabular numbers.
- `Histogram`: SVG axes and bars using the contour/accent color family.
- `ObjectInspector`: measurement rows plus an outlined excluded-state action.
- `StatusBar`: compact facts separated by 1 px rules.

## Icon inventory

Use one consistent 1.7–1.9 px rounded-outline family (Lucide-compatible): folder
open, save, export, maximize/fit, zoom in/out, hand/pan, chevron, check, moon/sun,
settings, help, rotate/reset, crop/ROI. Icons are 16–18 px with no decorative
containers unless the control itself has a border. The MorphiQ mark is a small
code-native four-lobed outline, not a generated bitmap logo.

## Interaction and motion

- Hover changes surface/border only; active state is unmistakable.
- Panel disclosure is 120 ms ease-out; no large entrance animations.
- Threshold input updates preview after a short debounce and runs full analysis
  on commit.
- Pan/zoom transform is continuous and shared across all viewer modes.
- ROI/calibration endpoints use larger invisible hit areas than their visible
  handles. Selected/excluded objects remain legible at every zoom.
- Respect `prefers-reduced-motion`.

## Visible-copy lock for the primary workspace

The first full workspace may show only user-required/product-functional copy:
Morphiq, Open, Save Session, Export, Fit, 100%, Original, Mask, Overlay, Image,
Calibration, Target, Segmentation, Cleanup, Object Filters, Statistics,
Distribution basis, Number, Pore Size Distribution, object/statistic labels, and
the short 2D-apparent-dimension note. Empty state may show Drop an image here,
Open Image, and TIFF · PNG · JPEG · BMP · WebP. No marketing subtitle, badge,
fake project name, cloud status, or AI label.

## Responsive rules

- 1440+ px: 268 px left rail and a 360 px default right rail, user-resizable from
  320–420 px.
- 1181–1439 px: 268 px left rail and a 300–340 px responsive right rail.
- 981–1180 px: 236 px left rail and a 280–320 px responsive right rail; shorten
  nonessential toolbar labels through accessible compact variants.
- At 980 px and below: 224 px left rail and a fixed 248 px right rail. The image
  stage stays usable at 960 × 640 and the resize handle is hidden.
- Never allow a horizontal page scrollbar; rail contents scroll vertically while
  toolbar and status remain fixed.

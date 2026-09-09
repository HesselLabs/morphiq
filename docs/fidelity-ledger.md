# Visual fidelity ledger

Compared at the native 1440 × 900 QA viewport between
`docs/design/workspace-concept.png` and `docs/screenshots/workspace.png`.

| Area | Concept intent | Implemented result | Status |
| --- | --- | --- | --- |
| Application copy | Morphiq, compact Open/Save/Export actions, scientific labels | Copy is preserved; implementation adds the required metadata-confirmation sentence and uses the selected target in the distribution title | Matched |
| Workspace layout | toolbar + narrow controls + image-first canvas + statistics rail + status bar | Same five-region hierarchy, with a fixed 268 px left rail, a 360 px default resizable analysis rail, and a flexible center canvas | Matched |
| Density and typography | desktop-scale controls, restrained headings, no dashboard cards | 12–13 px technical UI text, compact segmented controls, hairline separators, and no card grid | Matched |
| Palette | neutral charcoal surfaces, one blue accent, cyan contours, orange selection, muted red exclusion | Theme tokens reproduce the palette in dark mode; system/light remain available by design | Matched |
| Image inspection | original stays visible beneath thin, legible contours and identifiers | Overlay uses a transparent contour rendering from Rust; mask/original share the same pan/zoom transform | Matched |
| Responsive behavior | useful at a reduced desktop window without stealing the canvas | At 960 × 640 the document has no horizontal overflow; Fit keeps the full image inside the 488 × 568 center stage | Matched |

## Intentional deviations

- The concept uses one reference SEM frame; the browser QA fixture is a generated
  porous micrograph so no reference asset is copied into product source. Real
  images enter only through the user's selected file.
- Calibration is expanded into Metadata / Manual / Scale line tabs instead of a
  single row because the production workflow must expose confidence and unit
  confirmation.
- The implementation omits concept-only settings/help icons until they have a
  real function; the toolbar stays limited to the required workflow.
- System theme is the default. The dark screenshot is used for direct visual
  comparison with the accepted dark concept.

## QA path

Browser QA exercised Overlay → Mask → Overlay, 20-bin selection, scale-line
drawing and conversion, object selection and exclusion, Undo exclusion, Fit,
and a 960 × 640 compact viewport. The final pass reported no console errors or
warnings.

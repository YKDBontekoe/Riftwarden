# Render stability (flicker, z-fighting, blend order)

What makes surfaces flicker as the camera moves, and the rules that keep it from coming back. Measured with two
browser probes (in the session's scratch scripts, not in the repo): a depth probe (render a view with the near plane
at 0.05 and 0.0525 m: only depth-fighting pixels change) and a motion probe (step the camera 2 cm per frame and flag
pixels whose colour jumps back and forth; ray-pick them to name the meshes). The motion probe also sees ordinary
texture shimmer, so use it to find candidates and the checks below to confirm them.

## Rules

- **No flush faces of different materials** (`visuals/coplanar.ts` [pure], `tests/coplanar.test.ts`). Two boxes whose
  faces share a plane, face the same way and overlap z-fight at any distance. `ArenaBuilder` records every trim box
  (`boxes`); the test builds the classic arena and five procedural sectors headless and allows no cross-material
  overlap above 0.25 m2 (down-facing slivers under railings remain). Fixed: barrier backing (ends and top flush with the
  concrete panels and cap), perimeter cable caps (top flush with the wall), relay collars, run-wall bands, gate-tunnel
  stripes and gate posts, bridge girders over barrier caps, the cryo service-bay trim. Fix by moving the decorative
  piece 5-10 mm proud or short; collision is separate (`collider()`), pick surfaces keep their size.
- **Blended ground sheets have a fixed draw order** (`visuals/groundLayers.ts`). They do not write depth, so the later
  one paints over the earlier; without `alphaIndex` Babylon orders transparents by bounding-sphere distance, and merged
  sheets spanning the arena swapped order as the camera moved. Order: decals 1, path lights 2, joints, paint, cracks,
  spots, stains, grime AO, floor grime, wall grime (3-10). Unindexed transparents (scorch marks, effects, glass) draw
  after all of them. New ground sheets take a layer from the table.
- **Sheets the camera passes through fade near the eye** (`home/hqAtmosphere.ts` `shaftFade`): the HQ window light
  shafts are slanted planes across the deck; each is its own mesh whose `visibility` follows the eye's distance to its
  plane (gone inside 0.25 m, full beyond 1.6 m). Before, crossing one swept a bright band across the screen.
- Depth range: the drone camera is 0.05-400 m (24-bit depth: ~1 cm at 100 m). Decals rely on `zOffset`; the depth
  probe found no other fights from the drone's eye height.

## Tests

- `tests/coplanar.test.ts`: unit cases (flush cap, proud trim, stacked boxes, edge contact, ground plane) and the six
  arenas. Reverting one fix (the perimeter cap) fails all six (83 m2 of concrete/graphite at y = 9 in the classic arena).

## Not done yet

- Texture shimmer on high-contrast surfaces in motion (container liveries, panel seams) remains: mipmaps, trilinear
  and 8x anisotropy are on, FXAA plus 4x MSAA on High; temporal AA is off by design (the FPS camera never rests).
- Scorch marks and other pooled transparents still sort by distance among themselves.
- Not checked on a real GPU (depth precision differs by driver).

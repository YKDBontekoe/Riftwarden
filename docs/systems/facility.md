# Facility: the research complex and the breach

The arena is one courtyard of a dimensional-research complex that failed. Everything around and on the perimeter of
the playable yard tells that story: intact lab wings and lit skybridges on one side, a ruined containment spire
leaking violet breach energy on the other, crystal growth that spreads as the waves escalate. All of it is visual
only (no collision, never on a lane, never pickable except the flat wall cladding), so gameplay, navigation, tower
placement and co-op are unchanged.

## Plan (`rules/world/facilityPlan.ts`, pure)

- `planFacility(layout)` (own stream `seed ^ FACILITY_SEED`, so rubble, props and gameplay rolls never shift) returns
  sectors, exterior structures, wall bays, crystal sites and drifting-debris sites.
- **Sectors**: each perimeter side faces one sector role: `containment` (the breach), `labs`, `industry`,
  `security`. Classic arena: containment north (the landmark tear), labs east, industry west, security south (the
  sealed lockdown gate). Procedural arenas: the side with the most forward rifts is the breach; the rest are shuffled.
- **Damage gradient**: containment is ruined (1), its neighbours scarred (0.5), the far side mostly intact (0.15).
  Wall bays (7.4 m, the buttress pitch, skipping the gate mouths) roll `pristine` / `damaged` / `collapsed` /
  `corrupted` from it; never two collapsed bays in a row.
- **Exterior structures** per sector: containment spire + collapsed lab wing + snapped skybridge; labs: two terraced
  wings + skybridge; industry: two turbine halls; security: two watchtowers + bunker. Conduit pylons stand beyond the
  four corners (conduits land on the corner wall top, `d` = reach). A horizon ring of 14 arcology towers at 170-250 m
  (inside the 300 m sky dome; collapsed ones on the breach side).
- **Crystals**: corrupted bays sprout clusters at the wall foot (inside, `spotBlocked`-checked, < 3 m tall) and on the
  cap; forward rifts get a ring of shards outside the scorched pad; a large field grows around the spire outside.
  `wave` per site: a third show from the start, the rest spread over waves 2-14. `growth(siteWave, wave)` (0 hidden,
  0.35 on its wave, full three waves later) and `breachIntensity(wave)` (0.15 -> 1 over ~20 waves) are pure.
- Props (`propPlan.ts`) pick the wall-foot story clusters from the side's sector first (`SECTOR_VIGNETTES`):
  evacuation gear on the breach side, workstations in labs, maintenance bays in industry, checkpoints and ammo
  stores in security. Same roll count, so the stream keeps its shape.

## Presentation (`game/visuals/facility*.ts`, `riftCorruption.ts`)

- `Facility` (owned by `ArenaBuilder`) builds the plan, hands `ArenaDressing` a facade per wall bay and builds the
  exterior. `ArenaDressing.outside()` (the old refinery: cooling towers, stacks, cranes, pipelines, lattice masts) is
  skipped when a facility is present.
- **Materials** (`facilityMaterials.ts`, fresh, never palette clones): `ceramic` (procedural 4 m tile: 2 m panels,
  recessed seams, fixings, rain streaks under the seams, chipped edges), `panel` (same without painted seams, for the
  wall cladding where every panel is its own box), `farCeramic` (darker, bluer: atmospheric perspective), `frame`
  (ambientCG MetalPlates004 scan), glass, rebar, hazard chevrons, additive window light, sector light strips, the
  amber `emergency` beacon, the violet `breach` energy and the `crystal` (dark glassy violet, emissive gradient
  toward the tips).
- **Lighting language**: cool white-cyan = labs, warm sodium = industry, red-amber = security, violet = the breach,
  flashing amber = damage. Only `breach`, `crystal` and `emergency` animate, and only their emissive colour (no
  shader recompiles, no real lights).
- **Kit** (`facilityKit.ts`): pieces in a local frame batched per (material, group) into world-space vertex data;
  groups are the four sides, `walls:<side>` and `horizon`, so each side culls on its own. Box-projected UVs per
  group (walls 3 m, megastructures 10 m, horizon 24 m: a 4 m tile on a 60 m tower read as bathroom tiles).
- **Wall facades** (`facilityWalls.ts`): 2 x 3 cladding panels per bay over a dark frame (alternating 6 mm depth so
  neighbours never share a plane), sector light strip and ID plate. Damaged: missing panels exposing conduits, one
  hanging or fallen, emergency beacon. Collapsed: cladding gone, a jagged rebar grid, bars bent out, torn cable.
  Corrupted: panels torn off and held in the air, glowing fracture seams, crystals at the foot. Flat panels go through
  the arena's `box` (merged, pickable `wall`, covered by the coplanar test); loose pieces go through the kit.
- **Exterior** (`facilityExterior.ts`): research wing (terraced tiers, slab bands, recessed glazing, lit room
  stretches, fins, roof plant; collapsed = sheared floors with rebar, missing top tier, debris field), containment
  spire (octagonal plinth, buttress legs, four containment rings failing from the bottom up, split core with violet
  seams, shattered upper column, crystal eruption, lockdown beacons), turbine hall (sawtooth roof, drum turbines,
  exchanger stacks, bay doors), watchtower, bunker, conduit pylon, skybridge (snapped and hanging when collapsed),
  horizon towers.
- **Breach** (`riftCorruption.ts`): three thin-instanced meshes. Crystals (hexagonal tapered shard, flat shaded,
  UV v root -> tip) are re-posed only when the wave changes (`setWave`: height grows first, girth follows). Drifting
  slabs and panels bob and turn (one matrix buffer per frame, ~50 instances; frozen with reduced motion). Beacons
  double-flash every 1.6 s. The breach pulse quickens and brightens with `breachIntensity`.
- **Wave evolution**: `Game.updateArenaVisuals` passes `waves.number` (also set on co-op replicas from the snapshot),
  so every client shows the same growth. Nothing that grows has collision.
- Headless (`NullEngine`: co-op server, tests) builds the wall facades (the coplanar test checks them) and skips the
  exterior, crystals and textures.

## Tests

- `tests/facility-plan.test.ts`: determinism, one role per side and the breach on the side with the most rifts,
  every exterior footprint corner outside the walls (+2 m), inside crystals pass `spotBlocked` and stay < 3 m,
  growth over the run, monotonic growth/intensity, bays off the gate mouths and most damage on the breach side.
- `tests/coplanar.test.ts` covers the wall cladding (it goes through `ArenaBuilder.box`).
- `scripts/facility-shots.cjs`: matched wide captures (spawn view, both walls, skyline, elevated overview, late wave
  with enemies, south, the low preset) on the classic arena and a procedural seed; spirals out of solids on generated
  maps. Run against a checkout before and after a change.

## Not done yet

- The exterior is not baked into a lightmap; it relies on the sun, IBL and fog.
- No real-time decals for corruption on the floor; fracture glow is only on wall bays and the spire.
- Breach growth is visual only by design; a future gameplay hook (hazard zones on grown crystals) would need a rule in
  `packages/rules` and a wire field.

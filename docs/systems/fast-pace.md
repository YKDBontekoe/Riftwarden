# Fast-pace pass (after M8)

> Moved verbatim from the old root `CLAUDE.md` (2026-11). Quoted section names (e.g. "Loot depth", "Run map") refer to other files in this folder (index: [README.md](README.md)). Test counts are the numbers recorded when the work landed, not current totals.

Goal: high-tempo play (think VOIDBREAKER): fast enemies, little dead time, momentum movement, punchy kills. Measured with
`scripts/playtest.cjs` (bot, tier I, towers): waves 1-8 clear in 20-35 s each with first contact ~2.5-4 s after the call-in
(before: 24-43 s for fewer enemies, 18-30 s prep in between).

- **Tempo** (`waves/pace.ts`): prep 20 s (wave 1) / 12 s, clear celebration 1.6 s, every spawn time x0.72 (hand waves and
  the planner). Calling a wave early (G) pays `2 cores` per whole skipped second (`earlyCallBonus`, alert "EARLY CALL"),
  on top of Rapid Deployment. The upgrade picker keeps the pointer lock: 1/2/3 picks and play resumes at once (Esc frees
  the cursor; clicking a card re-locks inside the gesture).
- **Enemies** ~1.6x faster (`ENEMIES[*].speed`: walker 5.8, rusher 14, bulwark 4.5, ...). Walkers/Bulwarks shoot the drone
  more often (2.0 / 1.8 s, 0.48 s telegraph, bolts 28 / 31 m/s); reactor attack cadence is unchanged. `WalkerMotion`
  shortens the swing and lengthens the stride with ground speed so feet stay planted.
- **Movement** (`Player.MOVE`): run 16.5, sprint 24, dash 50 -> carry 31, gravity 30. Momentum: above the run/sprint
  target and pushing roughly along the velocity, speed bleeds at `overspeedDecel` (26 m/s^2 ground) / `airDrag` (6 m/s^2)
  while steering toward the input, so dash -> jump -> boost chains keep ~30 m/s; releasing the keys still stops in ~0.1 s.
  A grounded dash drops the eye (`slideDip`; landings and slides move the eye through springs, `player/eyeMotion.ts`:
  a landing kicks the spring's velocity on the frame the collision stops the fall, so the eye keeps sinking ~0.09 s and
  settles instead of snapping the old dip in one frame; peaks are unchanged, pinned by `tests/eye-motion.test.ts`), carried overspeed widens the FOV (`speedFov`) and adds aberration +
  vignette (`PostFx.speed`, `Game.motionFx`, both off with reduced motion); a dash start kicks the lens. Server
  `MAX_SPEED` = `MOVE.dashSpeed + 4`.
- **Straggler marks** (`rules/waves/stragglers.ts`, `apps/client/src/ui/hud/Stragglers.tsx`): once a wave has held at
  3 or fewer machines left (alive + queued; `Game.waveLeft`, replicas read the server count) for 2 s, each living one
  gets a threat-red chevron with its distance, or an edge arrow toward it when off screen (an ellipse inset 90 / 120 px,
  clear of the compass and the bottom panels). The playtest bot spent ~60% of combat time with enemies alive but out of
  sight, mostly the last walkers of a wave on the lanes. Browser check: e2e-combat M4.
- **Kill-chain frenzy** (`rules/combat/frenzy.ts`, `PlayerCombat.kill` -> host `frenzy` -> `applyFrenzy`): every 5th
  kill in a chain pays out. At 5: vent 50% of the weapon's heat, +6% ultimate, half a dash; from 10 (every 5th): vent all
  heat (also ends an overheat lockout via `Weapon.vent`), +12% ultimate, a full dash. Cue `frenzy` (the ability sample
  at 1.25x). The chain HUD tiers follow the payouts (FRENZY from 5, OVERDRIVE from 10; was RAMPAGE 6 / OVERDRIVE 12) and
  show the payout line. Co-op: the server charges the avatar's ultimate (`ServerGame.frenzy`); the replica vents its own
  weapon and refunds its dash when its personal `chain` event arrives (heat and dashes are client-side, like the kill
  dash refund). Tests: `tests/crossfire-frenzy.test.ts`, e2e-combat M6.
- **Kill feel** (`rules/combat/killFeel.ts` decides, `PlayerCombat.killFeedback` applies; called from `Director.deal`
  via `Game.killFeedback` for every kill with the source kind). Drone weapon kills (`source.kind === 'weapon'`): hitstop
  dilates *hostile* time only, 0.07 s x0.08 (heavy = elite/boss/HVT/def hp >= 150: 0.14 s x0.03), crits +0.02 s and a
  crit stinger, camera trauma 0.08 (heavy 0.3) + 0.02 per chain step from the third kill (cap +0.1), kill flash 0.5
  (heavy 0.8) and kill light 3 (heavy 5.5); caps 0.18 s / 0.4 trauma. Tower and effect kills (arc jumps, hazards,
  statuses): no hitstop or shake, a 0.3 flash, 1.6 light and a 0.45-volume kill cue, only within 30 m of the drone.
  Heavy kills layer a low blast (`boom`, cue `heavyKill`: the explosion sample at 0.7x rate) under the kill cue, full
  volume for drone kills and 0.6 for tower / effect kills within 30 m.
  Setting **Kill impact** (`settings.killFeel` 0-1, Settings > Accessibility next to Camera shake) scales hitstop and
  trauma, never the flash. `hitstopEnabled = false` on the co-op server; `ServerGame.killFeedback` passes only weapon
  kills on, so tower kills do not flood clients with flashes. `PlayerCombat.kill` (direct weapon hits) keeps the dash
  refund (`killDashRefund` 0.3, heavy x2; replicas refund on their personal `hit:kill` event), kill chain per Player
  (`chain`/`chainAt`, 2.5 s window) -> personal `chain` UI event -> `KillChain` HUD (x n CHAIN / RAMPAGE 6+ / OVERDRIVE
  12+), mastery and unique-gear kill rewards; the kill sound pitch rises with the chain. Tests: `tests/kill-feel.test.ts`,
  e2e-feel-polish (drone kill stops and shakes, tower kill flashes only, the setting halves the stop).
- **Deaths**: `DEATH_TIME` ~0.4-0.7 s; the kill pops immediately (sparks, debris, small flash) and the wreck is knocked
  away from the last hit's source (`Enemy.hitFromX/Z`, `wreckKnock`, drag 5/s, clamped to the arena). The final burst
  re-reads the wreck position. Ordinary explosions use one star flash at 0.75x size (pairs only from scale >= 1.5) so
  pack fights stay readable.
- **Numbers**: `DamageNumberEvent.target` (enemy id x4096 + spawn gen) merges hits on one target within 0.45 s into one
  rising total that pops per hit and keeps the strongest kind.
- **Heat** (`combat/heat.ts`): heat x0.75, cooling x1.35, cool delay x0.7, full-rate cooling while locked out (was 75%).
  Applied at fire time so existing items get it; `weaponSummary` uses it so terminals show effective heat/cooling.
- **Smoothness**: `Flow.frame` feeds `FrameClock` (steady deltas replace jitter within 20%, debt repaid proportionally,
  1/20 s clamp). Beam endpoint computation is allocation-free.
- **Camera smoothness** (`PROBE=1 ARENA=procedural ARENA_SEED=12345 node scripts/playtest.cjs 4 0`: per-frame
  second difference of the eye offset, viewmodel pose, roll, FOV, and enemy teleports): eye-offset jerk p99
  0.125 -> 0.021-0.032 m, max 0.274 -> 0.064-0.127 m after the eye springs (the bot is random; two runs); absolute camera height p99 now equals the body's own
  (~0.18 m, real physics: jump and landing velocity changes). Viewmodel pose, roll and FOV were already smooth; no
  enemy root moved more than 3x its speed in one frame.
- **Not done yet**: real-GPU feel check (the kill-feel numbers were raised blind; tune them with the Kill impact
  slider); a dedicated slide key (C is taken by tower refits, Ctrl+W closes tabs); hitstop is not replicated to co-op
  clients; balance of faster waves on tiers IV-V is untested.

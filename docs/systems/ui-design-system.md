# UI design system (final design 2026-11, canvas "Riftwarden UI · Final design")

> Moved verbatim from the old root `CLAUDE.md` (2026-11). Quoted section names (e.g. "Loot depth", "Run map") refer to other files in this folder (index: [README.md](README.md)). Test counts are the numbers recorded when the work landed, not current totals.

- **Tokens and parts** live in `apps/client/src/ui/ds.css` (every class prefixed `ds-`, so the older component rules in `style.css` never collide) and `ui/ds.tsx` (Crumb, Cur, Hint, Seg, Bar, RiskTag, Gem/ElementGem, Backdrop, rarity classes + pips). Fonts are bundled (`@fontsource` Barlow Condensed / Inter / JetBrains Mono, latin subsets, imported in `app.css`; versions in the pnpm catalog): no network font loads, the PWA works offline.
- **Colour roles** (one colour, one meaning): ink `#f4f1e8` = text and primary buttons; **ember `#ff8a3d` = what is yours** (selection, focus, your path, active tab), never a button fill; risk yellow + hatch (`ds-risk-tag`) = unsecured / at risk; gain/loss = verdicts (`--ds-up/--ds-down`, swapped to blue/orange by `html[data-cvd]` from the colour-vision setting); threat red = enemies; liberated teal = reactor / war. The old `--cyan` tokens in `style.css` are remapped to ember-soft / ink, so unported panels follow the palette.
- **Frames**: menus are 1280x720 compositions (`.ds-scr`, zoomed down on small viewports in `ds.css`): breadcrumb + currencies top, content, hints + primary action bottom. `ui/FrontEnd.tsx` (main menu with arrow-key rows, pause with "if you leave now"), `ui/RunScreens.tsx` (checkpoint, defeat, run summary), `LoadingScreen` (sector briefing over the biome render), `Roguelite.UpgradePanel` (three cards), `RunMap.StationScreen` (goods as tiles, services list). Every HQ terminal goes through `shell.tsx` `Shell` (full-screen glass work area, crumb `HQ / station / title`, the station's spent currencies from `ShellResources`, purpose + back at the bottom); panels that render `.terminal-screen` themselves (run build, tower panel, cargo) get the same glass frame.
- **Combat HUD** (`ui/hud/Combat.tsx`, `combatHud.css`): frameless corners: objective top left (wave, hostiles, reactor or HUNTED, at-risk loot, node chips), compass top centre (reactor + boss/elite markers, `Compass` reads `game.player.yaw` per frame), phase + cores top right, ability squares + hull/shield bottom left, weapon + heat bottom right. The radar is optional (Settings > Accessibility > Arena minimap, `hud/minimap.ts`, per device). Test hooks kept: `.ab-slot`, `.mv-chip`, `[data-testid=cond-row]`, `.weapon-card .el-tag`, `[data-testid=survival-banner]`, `.bottom-left/.bottom-right`.
- **Every artboard is built** (second pass): inventory tiles + compare (`screens.css`, `inventory/*`), loadout tabs, drone stats, workshop tabs, tower tech board, mastery track, command console tabs, construction, run build (`RunBuild.tsx`), tower panel (`TowerPanel.tsx`), breakthrough (`Breakthrough.tsx`), sector map frame, settings page (`SettingsScreen`, tabs graphics/audio/controls/interface/accessibility/account), co-op lobby slots, account page + offline banner (`SystemStates.tsx`), mobile prompts. `App.tsx` is routing only. Layout rules for these screens live in `ui/screens.css` (imported after `ds.css`). The window debug API moved to `core/debugApi.ts` (Flow.ts stays under the line limit).
- **Firing range** (`packages/game/src/arena/Range.ts`, narrow host; `ui/FiringRange.tsx`): deploy terminal tab FIRING RANGE -> `Flow.enterRange()` builds the classic arena with `ArenaConfig.range` and a dev `RunLedger` that is never journalled (no start/end entry; leaving via pause goes home without a record). Game: hostile time is 0 (`hdt`), the director still ticks statuses with real time, `waves.hold`, `dropChanceMult = 0`. Dummies (walker / bulwark / enforcer / skimmer, bare / armored / barrier, single or pack of 3, 15/25/40 m, any faction via `Director.setFaction`) are x40 hull and refilled before they can die (full refill after 3 s idle). Keys J/K/L/P/O, Backspace resets. `DpsMeter` (`rules/combat/dpsMeter.ts` [pure]) samples `director.dealt.player` per frame (DoT included) and counts weapon hits/crits from the bus: last 5 s, best 3 s burst, sustained, crit rate; the panel also shows the gear-only sheet DPS (`Game.firepower()`). Tests: `tests/dps-meter.test.ts`, `node scripts/e2e-range.cjs` (12).
- **Open-squad browser** (protocol v14): lobby frame `{t:'listed'}` (host only, squads are private by default), `LobbyState.listed`; sim workers send `RoomListing`s (listed, in lobby, not full) with every `SimLoad`; the gateway keeps them per worker (`Directory.listed`, dropped when a worker is lost) and serves `GET /rooms` (`crates/gateway/src/rooms.rs`, rate limited, fullest first, 40 rows; Vite proxies `/rooms`). `ui/SquadBrowser.tsx` polls `${apiBase()}/rooms` every 5 s (rows above your RL are LOCKED) inside the online co-op panel; the lobby has a LIST SQUAD toggle. Protocol suite section L.
- **Trading** (protocol v14, unlock `trading` at Warden 15 + account 7 days old, checked by the gateway): `rules/economy/trade.ts` [pure] (gate, `tradeLock`: Ascended, `ItemInstance.bound` = pinnacle drops (set by `generateItem` for drop source `pinnacle`), starter uids; `offerProblem`; `tradeEntries`; `applyTrade` validate-then-apply incl. storage room and uid collisions; 10% credit tax). The sim worker's `TradeDesk` (`apps/worker/src/sim/trade.ts`) runs the window between two lobby members (open / offer / lock / unlock / confirm / cancel, 3 min timeout, any offer change unlocks both, dry-run of both sides before committing) and sends `SimTrade`; `sync::apply_trade` locks both profiles in uuid order, replays one trusted `{trade}` entry per side on log device `trade:<id>` (a repeat applies nothing), commits both or neither, then notifies devices + the worker (`SimTradeResult`). `sync.replay` refuses `trade` entries that are not trusted, so devices can never send one. UI: TRADE button per teammate in the lobby -> `ui/Trade.tsx`. Tests: `tests/trade.test.ts` (6), protocol suite section T (9). Not done: listings/async market (trades are live, lobby-only), trade history, a dedicated HQ trading-post station.
- **Mockup QA pass** (every artboard compared side by side with the canvas at 1280x720): terminals are frameless (title in the crumb, sub + offline chip in the top bar); the main action of a terminal is docked bottom right (`.term-primary`, `data-key` chip, `data-enter` = Shell's Enter clicks it; `ConfirmButton` keeps its confirm row docked); HUD: prep countdown centred (`PrepClock`), survival objective (`HuntObjective`: machines hunting you, nearest, threat arrows), boss bar at the top centre (phase · name · encounter, phase ticks, attack + interrupt progress from `BossHud.interrupt`) with the objective moved below it; HQ roam station list; settings with key table + alternates, DEL resets a tab, invert-Y (`settings.invertY`); cargo = tile grids + compare (`.cargo-ds`); hub stations (anomaly/forge/vault) as cards; run map = sector header (badges, threat/clear time/liberation) + side drawer (R) + X extract; squad lobby full screen (`.lobby-screen`); construction top bar = crumb + resources + light/module counts; storage opens the drone bay on its Storage tab. **Deploy terminal, map runs** (`DeployMapPanel`, `dw-*`): planet (`GlobeView`: a lit procedural planet, 768x384 albedo + emissive canvases painted per war update: fbm rock, biome tint, territory wash + border by status, city lights / front fires, foundry lava, rift scar, polar caps; diamond pins + HTML labels projected per frame (`Globe labels`); texel directions follow Babylon's sphere UVs) + region tabs or sector map (M / `dw-view-sector`) on the left; region panel right: kicker, name, liberation, `LiveEvents` (distress / convoy / defense with timers + next corruption step; a row selects its sector), war order, mode, Rift Level picker + loot + pinnacle (`aside` from `DeployTerminal`), sector card, war report/records/codex in details; the classic deploy grid stays for non-map runs. QA tooling lives outside the repo (render mocks, capture, side-by-side pairs).
- Restyled by tokens only (no new layout): seasons, lattice internals, touch overlay.

## Screen motion

Every screen change eases instead of cutting; the live UI underneath is already the next screen and takes input at
once.

- **Exit ghosts** (`ui/screenGhosts.ts`, plans in `ui/screenMotion.ts` [pure]): a `hudStore` listener sees the screen
  change before React commits, clones the outgoing overlay roots (`#ui > .screen, .ds-scr`, never the HUD) into
  `#ui-ghosts` above the UI (inert, aria-hidden, no pointer, test ids and ids stripped) and animates them out with
  WAAPI on opacity / `translate` / `scale` only, so the compositor keeps them moving while a scene build blocks the
  main thread. Running CSS animations continue in the copy (matched by element index + name), finished entrances are
  not replayed, scroll positions, typed values and 2D canvases are copied. `App.tsx` writes the committed screen to
  `#ui[data-screen]`; a screen that changed twice in one tick and never rendered is not ghosted. Kinds: `dive` (title
  -> HQ, 640 ms), `reveal` (loading screen off the new scene, 720 ms arena / 480 ms HQ), `drop` (terminal put back),
  `lift` (an upgrade picked), `fade` (everything else, 180-300 ms). Dive and reveal clear their foreground first (menu
  rows / briefing slide to their edges in the first ~45%), then the artwork, so text never double-exposes over the
  arriving HUD. Pages swapped inside one screen (main menu <-> settings <-> account, pause <-> settings, the next
  upgrade offer) are caught by a `childList` observer on `#ui` (`swapPlan`: 220 ms crossfade, lift for upgrades).
- **Entrances** (`ui/motion.css`): menu frame, menu sheet (keyed by section), dim overlays (top bar drops, blocks rise
  in order, menu rows and upgrade cards deal in inside the 400 ms input guard, defeat lands slower), loading briefing
  (content staggers in, slow push on the art, eased progress bar), terminal frame, settings / account / boot screens.
  Selected menu rows sweep their ember wash in from the bar (on `::after`, so it never fights the row's entrance).
  Tab content in terminals and settings slides in from the side it was picked from (`ui/tabMotion.ts`, a mutation
  observer on the first `.tabs` bar).
- **HUD hand-over**: the HUD fades out under dim / terminal overlays and back in on resume (it used to blink off).
  The HUD intro (corners slide in) plays only in the intro window after the HUD mounts (`hud/useIntro.ts`,
  `data-intro`): `late` (waits 0.28 s) under a reveal or the title dive, `soon` otherwise, e.g. back from the run map.
- **Title -> HQ fly-in** (`home/cameraBlend.ts`): leaving the menu, the camera eases from the orbit pose into the
  warden's view over 1.1 s (position lerp, rotation slerp, FOV); it only post-modifies the pose the player wrote, so
  control is immediate and it always converges.
- **Scene swaps**: `Flow.transition` waits for the loading overlay to be opaque (`TRANSIT_FADE_MS` = 220 ms =
  `.screen.transit` fade) before the synchronous build freezes the page; the load sweep runs on `transform`. The
  loading screen keeps its last briefing when `transit` is cleared a moment before the next screen is set (it used to
  re-render once as the generic recovery screen).
- **Switches**: everything sits behind `html[data-ui-motion='on']` / `Flow.uiMotion`, set at boot; automation
  (`?test`) keeps a still UI and the old timings unless `&motion`. Reduced motion (setting or OS) keeps opacity fades,
  drops travel and scaling (`--ds-travel: 0`), the fly-in and the selection wipe.
- **Checking motion**: SwiftShader renders a few fps, so a screen recording cannot show a 200 ms exit. Trigger the
  change under `?test&motion`, pause `document.getAnimations()`, scrub them to fixed times (fresh animations from their
  start) and screenshot each; advance the simulation between frames for the fly-in.
- Tests: `tests/screen-motion.test.ts` (exit and swap plans, reduced motion, intro timing).
- Not done yet: the run map and station screens have no bespoke choreography (generic dim entrance only); WebGL
  preview canvases inside a closing terminal go blank in its ghost; the loading progress bar animates `width`, which
  pauses during a scene build.

## Settings and convenience features

- **Settings fields** (`core/settings.ts`, optional + sanitized, no version bump): `sensitivityY` (vertical look speed
  0.5..2× of horizontal, applied in `Player` to mouse and touch look), `muted`, `muteInBackground` (default on),
  `showFps`, `autoSprint` (sprint whenever moving forward; the dash key still dashes). Old saves load with the
  defaults.
- **Settings sync** (`core/prefsSync.ts`, rules `progression/prefs.ts`): every settings change is recorded 1.5 s
  later as a `setPrefs` op (skipped when nothing changed), so it syncs with the profile and replays on the server;
  `save.prefs` (optional, sanitized, no version bump) holds a bounded copy stamped with the entry time. A newer copy
  (another device, a first sign-in) is merged over the local settings and sanitized again; device options
  (`DEVICE_FIELDS`: renderer, quality preset, shadows, particles, bloom, render scale, adaptive target, touch mode)
  stay local. The radar toggle, inventory sort and comparison priority travel in `prefs.ui`. A profile without prefs
  takes this device's. Off under `?test` unless `&prefs` (suites count journal entries). Tests:
  `tests/prefs-sync.test.ts`.
- **Settings page**: a slider with a default restores it on double-click (value turns ember while changed); the page
  reopens on the last tab (`riftwarden.settingsTab`, this device); Reset all settings in the footer is two clicks (arms
  for 4 s) and resets to the desktop or mobile defaults; DEL per tab now also resets adaptive quality, mute, vertical
  look and the FPS readout. Key table: changed bindings carry an ember dot (tooltip names the default), reserved keys
  (`RESERVED_KEYS`: Esc, Tab, F3, F4, F10, F11, F12) are refused with a note, a click elsewhere cancels listening.
  Alternate keys (`settings.keys2`, `rebind`): clicking the Alternate cell binds a second key per action (Backspace
  clears it; built-in MMB / RMB / wheel show when none is set). A main key that clashes swaps with the other action
  and takes the key from any alternate; an alternate refuses another action's main key with a note and moves off
  another alternate; sanitize drops alternates that clash with main keys, each other or reserved keys. Binding a key
  with a fixed arena use (`FIXED_KEYS`: C / V / N / M tower parts, U, Y) shows a note that the fixed shortcut stops
  working (keys are remapped before the game reads them).
  `keyLabel` names every key (R-CTRL, L-ALT, arrows as ↑←↓→, NUM 7, punctuation) instead of printing raw codes.
- **Window** (`core/windowState.ts`): the tab title follows the run (`Paused · Wave 7 · RL 3 · Riftwarden`, checkpoint,
  preparing, reactor lost; plain outside a run). Audio fades out while the tab is hidden or the window loses focus
  (`Sfx.setBackground`) and Mute silences the master bus (`Sfx.setMuted`) without touching the mix. Only a real blur
  counts as unfocused, so headless suites keep their audio state.
- **FPS readout** (`ui/FpsReadout.tsx`): Settings > Interface > Frame rate shows a small top-left counter (2 Hz,
  coloured by 55/30 fps); F3 is still the full overlay.
- **Inventory** (`inventory/InventoryView.tsx`): the sort order persists (`riftwarden.invSort`); `/` focuses search,
  Esc in the box clears it then leaves it, Enter/↓ hand the keys back to the list; PageUp/PageDown jump 8 rows,
  Home/End go to the ends (`navIndex`); in storage, L locks or unlocks the selected item (`actions.toggleLock`). The
  keys live in `useInventoryKeys`.
- **Pause menu**: "If you leave now" shows the time deployed and kills. `fmtTime` prints h:mm:ss from an hour and 0:00
  for bad input.
- **Reticle and HUD readability**: reticle colour (`RETICLE_COLORS`, CSS `--reticle-color`) and opacity
  (`--reticle-opacity`); HUD backing (`data-hud-backing`, glass behind the corner readouts); Reduce flashing
  (`data-flash='reduced'`, Accessibility tab) stops the blinking warnings and hides the hit and kill full-screen
  flashes (selector list in `combatHud.css`, extend it when adding a blinking warning). The prep countdown turns ember
  and pulses in its last five seconds (`.hud-prep.urgent`).
- **Choices that open mid-fight** (upgrade cards, checkpoint): number row or numpad (`pickIndex`); input in the first
  400 ms after they appear is ignored (a click or a `1` weapon-draw already on its way), except under automation
  (`forceCapture`).
- **Wording**: `plural()` (`format.ts`) for counts ("1 kill", "2 bosses"); currencies and kill/damage counts use
  thousands separators; cost chips say how much is left after a purchase or how far short you are (`spendNote`). An
  armed confirm button disarms after 10 s. The loot feed merges a repeat of its newest row into one row with ×N
  (`pushFeed`).
- **Terminals** (`shell.tsx`): Q / R cycle any terminal's tab bar (hint in the footer; a bar marked
  `data-tabkeys="own"` keeps its own handling: Command, Loadout); arrow keys move through a terminal's item grid
  (`gridStep`: ←/→ one tile, ↑/↓ a row measured from the layout), except lists with their own keys
  (`data-listkeys="own"`, the inventory view) and multi-select lists; Esc in a text box leaves the box before closing
  the terminal.
- **Remembered views** (`remembered.ts`, `useRemembered`): Command, Workshop and the merchants reopen on the tab used
  last this session (memory only; a value that is no longer valid, such as a locked tab, falls back; off under
  `?test`).
- **Bound keys in text**: loading tips use `{action}` tokens (`fillKeys`), and the Loadout weapon note, cargo
  hint and run-map station prompt show the player's own keys instead of fixed letters.
- **Menus** (`menuKey`): ↑/↓ or W/S (no key repeat, so a held movement key does not scroll), Home/End; on the main
  menu the digits run the numbered item.
- **First start** (`withOsPreferences`, `boot.tsx`): the OS reduced-motion preference turns on Reduce motion with no
  camera shake, and "more contrast" turns on the HUD backing; saved settings always win.
- **Sound captions** (`hud/Captions.tsx`, Settings > Accessibility, off by default): `Sfx.onCaption` sees every
  requested sound before the mute checks, so captions show even when muted; a curated list (`CAPTION_TEXT`: reactor
  hit, alarm, boss roar, waves, overheat, ability / shield ready, damage, explosions, mortar, charge, slam, rare loot,
  banking, tactical time) shows as `[text]` at the bottom centre with ◀ / ▶ from the stereo pan; a repeat within
  1.5 s refreshes its line, at most four lines, each for 2.8 s. Tests: `tests/sound-captions.test.ts`.
- **Low-hull tone** (`hud/hullCue.ts`): one alarm tone on entering the critical band (< 25%), re-armed above 40%.
- **Co-op join box**: a pasted invite link becomes its room code (`codeFromPaste`); Enter joins.
- **Deploy heads-up** (`storageWarning`, rules): within five bays of storage capacity the deploy terminal warns that
  banked finds may fill it (over capacity stays the deploy blocker).
- **Node modifiers**: HUD and run-map node chips show modifier and curse names with their effect as a tooltip; more
  than two HUD modifiers collapse into a `+N` chip.
- **HQ station list**: each station shows a screen-relative arrow (`bearingArrow`) beside its distance.
- **Tests**: `tests/settings-options.test.ts`, `key-bindings.test.ts`, `window-state.test.ts`, `ui-format.test.ts`,
  `inventory-nav.test.ts`, `loot-feed.test.ts`, `upgrade-pick.test.ts`,
  `terminal-keys.test.ts`, `hq-bearing.test.ts`, `remembered.test.ts`, `loading-tips.test.ts`,
  `menu-keys.test.ts`, `hull-cue.test.ts`, `coop-code.test.ts`, `haptics.test.ts`,
  `storage-warning.test.ts`.

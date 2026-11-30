import { unlockAllForTests } from './core/unlockWatch';
import '@riftwarden/game/babylonSideEffects';
import HavokPhysics from '@babylonjs/havok';
import { startAccountSync } from './account/sync';
import { startPrefsSync } from './core/prefsSync';
import { refreshAccount } from './account/store';
import havokWasmUrl from '@babylonjs/havok/lib/esm/HavokPhysics.wasm?url';
import { createEngine } from './core/engine';
import { preloadShaders } from './core/shaderPreload';
import { createRoot } from 'react-dom/client';
import { Flow } from './core/Flow';
import { installUiSounds } from './ui/uiSounds';
import { installEventCues } from '@riftwarden/game/audio/eventCues';
import { debugApi } from './core/debugApi';
import { DEFAULT_SETTINGS, loadSettings, mobileDefaults, withOsPreferences } from '@riftwarden/game/core/settings';
import { immersiveStats, initTouch, isTouchDevice } from './touch/touchMode';
import { simulatePwa } from './pwa';
import { createAppRouter, Root } from './ui/router';
import { loadSurfaceSources } from '@riftwarden/game/visuals/surfaceSources';
import { nativeMouseCapture } from './desktop/mouseCapture';
import { startScreenGhosts } from './ui/screenGhosts';

// The game: Babylon, Havok, the simulation and the React app. Loaded by main.tsx right after the shell.
export async function boot(): Promise<void> {
  // Closing screens ease out as ghosts; suites count and query screens, so automation opts in with &motion. Set before
  // the first render so the boot screen gets its entrance too. Entrances (ui/motion.css) and tab slides follow it.
  const query = new URLSearchParams(location.search);
  const motion = !query.has('test') || query.has('motion');
  startScreenGhosts({ enabled: () => motion });
  if (motion) document.documentElement.dataset.uiMotion = 'on';
  const root = createRoot(document.getElementById('ui')!);
  let flow: Flow | null = null;
  root.render(<Root router={createAppRouter(() => flow)} />);

  const canvas = document.getElementById('game') as HTMLCanvasElement;
  // First start on a phone or tablet: the performance preset; reduced motion / more contrast follow the OS. Stored
  // settings always win.
  const media = (q: string) => typeof matchMedia === 'function' && matchMedia(q).matches;
  const firstStart = withOsPreferences(isTouchDevice() ? mobileDefaults() : structuredClone(DEFAULT_SETTINGS), { reducedMotion: media('(prefers-reduced-motion: reduce)'), moreContrast: media('(prefers-contrast: more)') });
  const settings = loadSettings(firstStart);
  const { engine, backend } = await createEngine(canvas, settings.renderer);
  preloadShaders(backend);
  const [havok] = await Promise.all([
    HavokPhysics({ locateFile: () => havokWasmUrl }),
    Promise.race([loadSurfaceSources(), new Promise((resolve) => setTimeout(resolve, 1800))]),
  ]);
  // In-world screens and signs are drawn to canvases: make sure the UI fonts are ready (bounded wait).
  await Promise.race([document.fonts?.ready ?? Promise.resolve(), new Promise((r) => setTimeout(r, 2500))]);
  flow = new Flow(engine, canvas, havok, settings);
  installEventCues();
  installUiSounds();
  if ((globalThis as typeof globalThis & { __riftNativeMouse?: boolean }).__riftNativeMouse) flow.input.nativeMouse = nativeMouseCapture();
  flow.backend = backend;

  const params = new URLSearchParams(location.search);
  // Touch controls (auto on touch screens; ?touch forces them, automation never enters real fullscreen).
  initTouch(flow, { force: params.has('touch'), simulate: params.has('test') });
  flow.devTools = params.has('dev') || params.has('test');
  // Accounts: sync the profile while signed in; restore the session at boot (automation opts in with &account).
  startAccountSync(flow);
  // Settings ride along with the profile (automation opts in with &prefs: suites count journal entries).
  if (!params.has('test') || params.has('prefs')) flow.prefsPush = startPrefsSync(flow);
  if (!params.has('test') || params.has('account')) void refreshAccount();
  flow.uiMotion = motion;
  if (params.has('classic')) flow.arenaMode = 'classic';
  if (params.has('endless')) flow.mapMode = false;
  if (params.has('test')) {
    // Automation mode: no real pointer lock required.
    flow.input.forceCapture = true;
    // Legacy acceptance suites measure the hand-built arena; ?procedural opts into generated sectors.
    flow.arenaMode = params.has('procedural') ? 'procedural' : 'classic';
    // ...and the classic endless checkpoint flow; ?map opts into the branching run map.
    flow.mapMode = params.has('map');
    // ...and a local Rift War (no network) unless ?war asks for the shared one.
    if (!params.has('war')) flow.war.base = null;
    // ...and every staged unlock open (fresh test profiles exercise late systems); ?locks keeps the real track, and so
    // does ?account: the server replays every entry on the real track (a run without its loot locks is refused).
    // ?account&unlocked pairs with a test stack started with RIFT_UNLOCK_ALL=1 (both sides open).
    if (!params.has('locks') && (!params.has('account') || params.has('unlocked'))) unlockAllForTests(flow.profile);
    (window as unknown as { __rift: unknown }).__rift = debugApi(flow);
    (window as unknown as { __touch: unknown }).__touch = { immersiveStats, simulatePwa };
  }

  flow.boot();
  // The only render loop for the whole session; worlds are swapped underneath it.
  engine.runRenderLoop(() => flow!.frame());
  window.addEventListener('resize', () => flow?.resize());
}

import type { CondHudRow } from '@riftwarden/rules/combat/conditions';
import type { AbilityHudRow } from '@riftwarden/rules/abilities/defs';
import type { MoveHud } from '../arena/Movement';
import type { ArenaLayout } from '@riftwarden/rules/world/layout';
import { DEFAULT_SETTINGS, type Settings } from '../core/settings';
import type { RunResult } from '@riftwarden/rules/progression/run';

/**
 * Screens. HQ: menu (title), home (walking), terminal (station UI open), summary (run
 * report after returning). Arena: playing, checkpoint (bank/continue/return choice),
 * defeat. Shared: loading, transit (scene swap), paused.
 */
export type Screen = 'loading' | 'menu' | 'home' | 'terminal' | 'summary' | 'transit' | 'playing' | 'paused' | 'checkpoint' | 'defeat' | 'inventory' | 'upgrade' | 'build' | 'towers' | 'dev' | 'construct' | 'runmap' | 'station' | 'unlock';
export type Location = 'home' | 'arena';
import type { TerminalId } from '@riftwarden/rules/home/terminals';
export type { TerminalId };

export interface PromptInfo {
  key: string;
  title: string;
  action: string;
  /** What the station is for (station info table). */
  purpose?: string;
  /** Staged unlocks: why the station cannot be used yet. */
  locked?: string;
}

export interface RunHud {
  tier: number;
  salvageUnsecured: number;
  /** Warden XP earned this run: at risk (until the next checkpoint) and banked. */
  xpUnsecured?: number;
  xpSecured?: number;
  salvageSecured: number;
  creditsUnsecured: number;
  creditsSecured: number;
  componentsUnsecured: number;
  componentsSecured: number;
  nextCheckpoint: number;
  /** Return-home option open (checkpoint preparation phase). */
  checkpointOpen: boolean;
  lastBankedWave: number;
  kills: number;
  duration: number;
}
export type WavePhase = 'prep' | 'combat' | 'cleared';

export interface TowerCard {
  id: number;
  name: string;
  base: string;
  level: number;
  maxLevel: number;
  levelCost: number;
  slots: { slot: 'weapon' | 'core' | 'modifier'; id: string; name: string; next: string | null; nextCost: number }[];
  st: { damage: number; fireRate: number; range: number; dps: number; chain: number; targets: number; element: string; archetype: string };
  empowered: boolean;
  kills: number;
  damage: number;
}

/** Loading screen (scene swap) content. */
export interface TransitInfo {
  title: string;
  sub: string;
  /** What is loading: drives the loading-screen art. */
  kind?: 'arena' | 'hq' | 'visit';
  /** Current loading stage (0 = charting, 1 = building, 2 = compiling, 3 = ready). */
  stage?: number;
  /** Procedural sector being deployed to (map preview + stats). */
  sector?: { name: string; code: string; layout: ArenaLayout; tier: string; tierName: string; players?: number; node?: import('@riftwarden/rules/runmap/brief').NodeBrief } | null;
}

export interface InspectInfo {
  name: string;
  kills: number;
  damage: number;
  refund: number;
  recycle: number; // 0..1 hold progress
  card?: TowerCard;
  /** Why tower edits are unavailable right now (null = allowed). */
  edit?: string | null;
  /** Durability on mazing arenas (null on the classic arena). */
  hp?: { hp: number; max: number; wrecked: boolean; repair: number } | null;
}

export interface M5Hud {
  upgrades: number;
  buffs: { name: string; t: number; stacks: number }[];
  network: number;
  grid: number;
  empowered: number;
  towers: number;
  note: string;
  template: string;
  templateCost: number;
}

/** M6 boss health bar. */
export interface BossHud {
  name: string;
  title: string;
  hp: number;
  max: number;
  phase: number;
  /** Phase thresholds as HP fractions (bar ticks). */
  ticks: number[];
  /** Short state line ("SHIELDED BY 3 EMITTERS", "CORE EXPOSED"...). */
  state: string;
  immune: boolean;
  /** Current telegraphed attack name (empty when idle). */
  attack: string;
  encounter: number;
  /** An interruptible charge in progress: share of the required damage dealt (0..1), seconds left, what it takes. */
  interrupt?: { progress: number; left: number; need: string };
}

/** M6 survival director state for the HUD. */
export interface SurvivalHud {
  theme: string;
  event: { id: string; name: string; blurb: string } | null;
  /** Prep: what the coming wave holds (boss / event). */
  upcoming: string;
  evolved: string[];
  boss: BossHud | null;
  hvt: { hp: number; shield: number; escapeIn: number; signal: string } | null;
  elites: number;
}

/** The pickup currently targeted in the arena (interaction prompt). */
export interface LootTargetInfo {
  /** Landed pickups within reach (holding use collects them all). */
  nearby?: number;
  uid: string;
  name: string;
  rarity: string;
  level: number;
  category: string;
  uniqueId?: string;
  /** Base id (prompt thumbnail). */
  defId?: string;
  expiresAfterWave: number;
  expiring: boolean;
  cargoFull: boolean;
  /** Item currently in the slot this would go to (quick comparison). */
  equippedName: string | null;
  equippedLevel: number;
  equippedRarity: string | null;
  /** Beats every owned item of its kind (weapons: per family). */
  newBest?: boolean;
  /** Build-aware swap verdict against the slot it would fill. */
  verdict?: string | null;
  /** Item levels above (+) or below (-) what this wave usually drops on this Rift Level. */
  levelDelta?: number;
  /** Set name and the pieces worn if this were equipped (set gear only). */
  set?: string;
  setPieces?: number;
}

/** M7 co-op HUD state (teammates, votes, offers, link quality). */
export interface CoopHud {
  team: import('../net/ClientGame').TeamMember[];
  voteOpen: boolean;
  voteLeft: number;
  /** Name of the teammate choosing the upgrade (null = you choose / none). */
  offerChooser: string | null;
  offerLeft: number;
  rtt: number;
}

export interface HudState {
  bindings: Settings['keys'];
  combatUi: Pick<Settings, 'reticle' | 'reticleSize' | 'aimFeedback' | 'damageNumbers' | 'reduceMotion'> & { showFps?: boolean };
  /** M7 onboarding card. */
  tutorial?: (import('@riftwarden/rules/progression/tutorial').TutorialStep & { index: number; total: number }) | null;
  coop?: CoopHud | null;
  /** M7 HQ construction mode. */
  construct?: import('../home/build/BuildMode').BuildHud | null;
  screen: Screen;
  location: Location;
  terminal: TerminalId | null;
  prompt: PromptInfo | null;
  area: string;
  transit: TransitInfo | null;
  run: RunHud | null;
  /** Result of the run that just ended (summary / defeat screens). */
  lastRun: RunResult | null;
  /** Staged unlocks that opened recently (HQ toast; newest last). */
  unlocks?: { id: string; label: string; blurb: string; at: number }[];
  /** Staged unlocks waiting for the pausing NEW SYSTEM ONLINE card (HQ walk or arena checkpoint; oldest first). */
  unlockCard?: { id: string; label: string; blurb: string; kind: string }[];
  wave: number;
  phase: WavePhase;
  phaseTimer: number;
  enemiesLeft: number;
  reactorHp: number;
  reactorMax: number;
  reactorUnderAttack: boolean;
  playerHp: number;
  playerMax: number;
  playerShield: number;
  playerShieldMax: number;
  respawnIn: number; // 0 when alive
  lootTarget: LootTargetInfo | null;
  cargo: number;
  cargoMax: number;
  /** Equipment changes allowed right now (arena: preparation phase). */
  equipAllowed: boolean;
  inventoryVersion: number;
  cores: number;
  weaponName: string;
  /** The holstered weapon (null without a secondary): Z swaps to it. */
  holster: { name: string; heat: number; overheated: boolean; secondary: boolean; element: string; aff: -1 | 0 | 1 } | null;
  /** Element of the weapon in hand and its sector hint (+1 the faction is weak to it, -1 resists it). */
  weaponElement: string;
  weaponAff: -1 | 0 | 1;
  /** Ability I/II cooldowns and the ultimate charge (arena). */
  abilities: AbilityHudRow[];
  /** Movement kit: current state, grapple / pound cooldowns (seconds). */
  moves: MoveHud;
  /** Conditions the loadout's conditional affixes need, and whether each holds (empty without conditional gear). */
  conds: CondHudRow[];
  heat: number; // 0..1
  overheated: boolean;
  /** Rail charge / cycle progress 0..1 (0 for other mechanisms): reticle charge arc. */
  charge: number;
  dashCharges: number;
  dashMax: number;
  dashRecharge: number; // 0..1 progress of next charge
  tactical: number; // 0..1
  tacticalActive: boolean;
  tacticalMin: number; // 0..1 activation threshold
  buildMode: boolean;
  buildValid: boolean;
  buildMessage: string;
  buildCost: number;
  inspect: InspectInfo | null;
  hint: string;
  spread: number; // crosshair gap in px
  aimTarget: 'body' | 'weak' | 'shield' | null;
  stats: { kills: number; time: number; wave: number; coresEarned: number; turretsBuilt: number };
  perf: { fps: number; low1?: number; low01?: number; p99?: number; load?: number; enemies: number; draws: number; particles: number; towers?: number; projectiles?: number; pending?: number; statuses?: number; triggers?: number; dpsPlayer?: number; dpsTower?: number; effects?: number; dropped?: number; frameMs?: number; aiMs?: number; telegraphs?: number; ordnance?: number; wave?: number; tier?: number; event?: string; boss?: string; budget?: number; hpMult?: number; dmgMult?: number; spawnQueue?: number; elites?: number; dev?: boolean } | null;
  m5: M5Hud | null;
  m6: SurvivalHud | null;
  /** Run map: current node chip (arena) and the map screen view. */
  node?: import('@riftwarden/rules/runmap/view').NodeHud | null;
  runMap?: import('@riftwarden/rules/runmap/view').RunMapView | null;
  /** Game mode of the current run (survival hides the reactor and shows the one-life state). */
  mode?: 'defense' | 'survival';
}

export const initialHud: HudState = {
  bindings: DEFAULT_SETTINGS.keys,
  combatUi: { reticle: 'dynamic', reticleSize: 1, aimFeedback: true, damageNumbers: 'all', reduceMotion: false },
  screen: 'loading',
  location: 'home',
  terminal: null,
  prompt: null,
  area: '',
  transit: null,
  run: null,
  lastRun: null,
  wave: 1,
  phase: 'prep',
  phaseTimer: 0,
  enemiesLeft: 0,
  reactorHp: 1,
  reactorMax: 1,
  reactorUnderAttack: false,
  playerHp: 100,
  playerMax: 100,
  playerShield: 0,
  playerShieldMax: 0,
  respawnIn: 0,
  lootTarget: null,
  cargo: 0,
  cargoMax: 0,
  equipAllowed: false,
  inventoryVersion: 0,
  cores: 0,
  weaponName: '',
  holster: null,
  weaponElement: 'kinetic',
  weaponAff: 0,
  abilities: [],
  moves: { state: '', grapple: 0, grappleMax: 1, pound: 0, poundMax: 1 },
  conds: [],
  heat: 0,
  overheated: false,
  charge: 0,
  aimTarget: null,
  dashCharges: 2,
  dashMax: 2,
  dashRecharge: 1,
  tactical: 1,
  tacticalActive: false,
  tacticalMin: 0.25,
  buildMode: false,
  buildValid: false,
  buildMessage: '',
  buildCost: 0,
  inspect: null,
  hint: '',
  spread: 0,
  stats: { kills: 0, time: 0, wave: 0, coresEarned: 0, turretsBuilt: 0 },
  perf: null,
  m5: null,
  m6: null,
};

type Listener = () => void;

/** Deep equality for plain JSON-like data (objects with Object/null prototype, arrays, primitives), bounded depth. */
function samePlain(a: unknown, b: unknown, depth: number): boolean {
  if (Object.is(a, b)) return true;
  if (depth > 6 || typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return false;
  if (Array.isArray(a)) {
    if (!Array.isArray(b) || a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) if (!samePlain(a[i], b[i], depth + 1)) return false;
    return true;
  }
  const pa = Object.getPrototypeOf(a);
  if ((pa !== Object.prototype && pa !== null) || Object.getPrototypeOf(b) !== pa || Array.isArray(b)) return false;
  const ka = Object.keys(a);
  if (ka.length !== Object.keys(b).length) return false;
  for (const k of ka) {
    if (!Object.prototype.hasOwnProperty.call(b, k)) return false;
    if (!samePlain((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k], depth + 1)) return false;
  }
  return true;
}

/** Minimal external store: the game pushes snapshots, React components subscribe. */
export class Store<T extends object> {
  private listeners = new Set<Listener>();
  constructor(private state: T) {}
  get = (): T => this.state;
  set(patch: Partial<T>): void {
    let next: T | null = null;
    for (const k in patch) {
      const cur = this.state[k];
      const v = patch[k] as T[typeof k];
      // Structural sharing: the game rebuilds nested HUD objects every publish (20 Hz); an equal value keeps the
      // previous reference so components selecting it do not re-render.
      if (Object.is(v, cur) || samePlain(v, cur, 0)) continue;
      next ??= { ...this.state };
      next[k] = v;
    }
    if (!next) return;
    this.state = next;
    this.listeners.forEach((l) => l());
  }
  get listenerCount(): number {
    return this.listeners.size;
  }
  subscribe = (l: Listener): (() => void) => {
    this.listeners.add(l);
    return () => this.listeners.delete(l);
  };
}

export const hudStore = new Store<HudState>(initialHud);

// ---- Instant feedback events (hitmarkers, damage numbers, banners) ----

export type HitKind = 'hit' | 'crit' | 'shield' | 'kill';

export interface DamageNumberEvent {
  x: number;
  y: number;
  z: number;
  amount: number;
  kind: HitKind;
  player: boolean;
  /** Target key (enemy id + spawn generation): rapid hits on the same target merge into one rising number. */
  target?: number;
  /** Damage element of the hit (number tint) and the target's affinity: +1 weak, -1 resisted. */
  el?: string;
  aff?: -1 | 0 | 1;
  /** Crossfire hit (drone + tower on the same machine): the number gets the crossfire mark. */
  cross?: boolean;
}

export interface BannerEvent {
  title: string;
  sub?: string;
  tone: 'cyan' | 'orange' | 'red' | 'white';
}

type EventMap = {
  hit: HitKind;
  damageNumber: DamageNumberEvent;
  banner: BannerEvent;
  /** Weapon-family mastery XP earned by a kill (HUD float). */
  mastery: { family: string; xp: number };
  /** Bearing in world space (radians from +Z), null when there is no horizontal direction. */
  hurt: { severity: number; bearing: number | null; shield: boolean };
  coresGained: number;
  /** Salvage collected (unsecured) during a run. */
  salvageGained: number;
  creditsGained: number;
  componentsGained: number;
  /** HQ: a committed economy transaction (station feedback + resource deltas). */
  econ: { station: string; kind: string; delta: Partial<Record<'credits' | 'salvage' | 'components' | 'shards', number>> };
  /** Loot feed: drops landing, pickups, full cargo, expiry. */
  loot: LootEvent;
  /** M6: short tactical warning line (events, bosses, evolutions, milestones). */
  alert: { text: string; tone: 'red' | 'orange' | 'blue' | 'white' };
  /** Same as `alert`, but personal: co-op only sends it to the warden it concerns (ULTIMATE READY, ...). */
  notice: { text: string; tone: 'red' | 'orange' | 'blue' | 'white' };
  /** Kill chain length (2+), personal. */
  chain: number;
  /** The player's hit knocked a part off a walker frame (cannon / arm / head), personal. */
  limb: 'cannon' | 'arm' | 'head' | 'leg';
};

export interface LootEvent {
  kind: 'drop' | 'pickup' | 'full' | 'expired';
  name: string;
  rarity: string;
  level: number;
  category: string;
  count: number;
}

export class Emitter {
  private map = new Map<keyof EventMap, Set<(v: never) => void>>();
  on<K extends keyof EventMap>(k: K, fn: (v: EventMap[K]) => void): () => void {
    if (!this.map.has(k)) this.map.set(k, new Set());
    this.map.get(k)!.add(fn as (v: never) => void);
    return () => this.map.get(k)!.delete(fn as (v: never) => void);
  }
  /** Listener count (leak checks across scene transitions). */
  listenerCount(): number {
    let n = 0;
    this.map.forEach((s) => (n += s.size));
    return n;
  }
  emit<K extends keyof EventMap>(k: K, v: EventMap[K]): void {
    this.map.get(k)?.forEach((fn) => (fn as (v: EventMap[K]) => void)(v));
  }
}

export const uiEvents = new Emitter();

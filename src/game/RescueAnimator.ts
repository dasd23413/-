import * as THREE from 'three';

/**
 * v9 P3 — character animation state machine.
 * Reads the REAL gameplay state (RescueSimulation.characterState / footSpeed / hookProgress)
 * and maps it onto skeletal animation clips authored in tools/blender/characters.py:
 *   Idle / Walk / Run / Crouch / AttachHook / Repair / Treat / CarryWalk / Board / Alight / Wave / Shiver / SitGround
 * No fake playback: clip selection + playback rate are driven by the simulation quantities every frame.
 */
export type CharacterState =
  | 'driving'
  | 'exited'
  | 'walking'
  | 'interacting'
  | 'treating'
  | 'carrying'
  | 'boarding'
  | 'alighting'
  // v11 P1 — new rescue-flow states. Their dedicated clips are authored later (see FUTURE_CLIP_FALLBACK);
  // until the GLB carries them, pickWorkerClip maps the state onto the closest existing clip.
  | 'checking'
  | 'shoveling'
  | 'prying'
  | 'carrying_person'
  | 'stretcher_carry'
  | 'radio_talk'
  | 'pushing'
  | 'kneeling';

/** v11: the 6 clips still to author; missing clip → fallback to an existing authored clip (never a T-pose). */
export const FUTURE_CLIP_FALLBACK: Record<string, string> = {
  Shovel: 'Crouch',
  Pry: 'Crouch',
  BackCarry: 'CarryWalk',
  StretcherCarry: 'CarryWalk',
  RadioTalk: 'Idle',
  PushVehicle: 'Repair',
};

/** Resolve a clip name against what the rig really contains, applying the v11 fallback table. */
export function resolveClip(name: string, has: (n: string) => boolean): string | null {
  if (has(name)) return name;
  const fb = FUTURE_CLIP_FALLBACK[name];
  if (fb && has(fb)) return fb;
  return null;
}

export type InteractSub = 'attach' | 'repair' | 'cargo' | 'crouch' | 'none';

export type StrandedVisualState = 'waiting_mild' | 'waiting_severe' | 'following' | 'carried' | 'rescued';

export const REQUIRED_CLIPS = [
  'Idle', 'Walk', 'Run', 'Crouch', 'AttachHook', 'Repair', 'Treat',
  'CarryWalk', 'Board', 'Alight', 'Wave', 'Shiver', 'SitGround',
] as const;

/** Ground distance (m) covered by one full loop of a locomotion clip (for foot-speed sync). */
const CYCLE_STRIDE: Record<string, number> = {
  Walk: 1.45,
  Run: 2.6,
  CarryWalk: 1.1,
};

const ONE_SHOT = new Set(['AttachHook', 'Board', 'Alight']);
const HIDDEN: Record<string, boolean> = { driving: true };

/** Pure mapping used by tests and runtime: gameplay character state → clip name (`null` = hide the rig). */
export function pickWorkerClip(
  state: CharacterState,
  ctx: { speed?: number; sub?: InteractSub } = {}
): string | null {
  if (HIDDEN[state]) return null;
  switch (state) {
    case 'exited': return 'Idle';
    case 'walking': return (ctx.speed ?? 0) >= 3.2 ? 'Run' : 'Walk';
    case 'interacting':
      if (ctx.sub === 'attach') return 'AttachHook';
      if (ctx.sub === 'repair') return 'Repair';
      if (ctx.sub === 'cargo') return 'Crouch'; // v9 P6: lift / set down a crate (hold timer drives the state)
      return 'Crouch';
    case 'treating': return 'Treat';
    case 'carrying': return 'CarryWalk';
    case 'boarding': return 'Board';
    case 'alighting': return 'Alight';
    // v11 P1 rescue-flow states (fallback clips until dedicated clips exist in the GLB)
    case 'checking': return 'Treat';
    case 'shoveling': return 'Crouch';
    case 'prying': return 'Repair';
    case 'carrying_person': return 'CarryWalk';
    case 'stretcher_carry': return 'CarryWalk';
    case 'radio_talk': return 'Idle';
    case 'pushing': return 'Repair';
    case 'kneeling': return 'Crouch';
    default: return 'Idle';
  }
}

/** Pure mapping for stranded people (mild waits & waves, severe sits collapsed; shiver overlay picks Shiver). */
export function pickStrandedClip(state: StrandedVisualState, opts: { shiver?: boolean } = {}): string | null {
  switch (state) {
    case 'waiting_mild': return opts.shiver ? 'Shiver' : 'Wave';
    case 'waiting_severe': return 'SitGround';
    case 'following': return 'Walk';
    case 'carried': return 'Idle';
    case 'rescued': return null;
    default: return 'Idle';
  }
}

export class RescueAnimator {
  public readonly root: THREE.Object3D;
  public readonly mixer: THREE.AnimationMixer;
  private readonly actions = new Map<string, THREE.AnimationAction>();
  private readonly clipDur = new Map<string, number>();
  private currentName: string | null = null;
  private currentAction: THREE.AnimationAction | null = null;
  private fade = 0.18;
  public readonly available: string[] = [];

  constructor(root: THREE.Object3D, clips: THREE.AnimationClip[]) {
    this.root = root;
    this.mixer = new THREE.AnimationMixer(root);
    for (const clip of clips) {
      const action = this.mixer.clipAction(clip);
      const oneShot = ONE_SHOT.has(clip.name);
      action.loop = oneShot ? THREE.LoopOnce : THREE.LoopRepeat;
      action.clampWhenFinished = oneShot;
      this.actions.set(clip.name, action);
      this.clipDur.set(clip.name, clip.duration || 1);
      this.available.push(clip.name);
    }
  }

  public has(clip: string): boolean {
    return this.actions.has(clip);
  }

  public get current(): string | null {
    return this.currentName;
  }

  /** Cross-fade to a clip (no-op when already playing it). `null` hides the rig (driving state). */
  public play(name: string | null, fade = 0.18): void {
    this.fade = fade;
    this.root.visible = name !== null;
    if (name === null || name === this.currentName) return;
    const next = this.actions.get(name);
    if (!next) { this.currentName = null; this.currentAction = null; return; }
    next.reset();
    next.enabled = true;
    next.setEffectiveWeight(1);
    next.setEffectiveTimeScale(1);
    next.play();
    if (this.currentAction && this.currentAction !== next) {
      next.crossFadeFrom(this.currentAction, fade, false);
    }
    this.currentName = name;
    this.currentAction = next;
  }

  /** Jump the active one-shot clip to a normalised progress (0..1) — used to sync AttachHook with the 1.2 s hold timer. */
  public seekProgress(p: number): void {
    const a = this.currentAction;
    const name = this.currentName;
    if (!a || !name || !ONE_SHOT.has(name)) return;
    const dur = this.clipDur.get(name) ?? 1;
    a.time = THREE.MathUtils.clamp(p, 0, 1) * dur;
  }

  /** Sync locomotion playback rate with the character's real ground speed (m/s). */
  public syncLocomotion(speed: number): void {
    const name = this.currentName;
    const a = this.currentAction;
    if (!name || !a) return;
    const stride = CYCLE_STRIDE[name];
    if (!stride) { a.setEffectiveTimeScale(1); return; }
    const dur = this.clipDur.get(name) ?? 1;
    const natural = stride / dur; // m/s at timeScale 1
    a.setEffectiveTimeScale(THREE.MathUtils.clamp(Math.abs(speed) / Math.max(0.1, natural), 0.45, 2.0));
  }

  public update(dt: number): void {
    this.mixer.update(dt);
  }
}
// Moteur de son de l'ouverture du paquet (phase 3.7, étape 4 ; docs/phases/demande-phase3-7.md §5).
//
// • UN seul contexte Web Audio pour toute l'appli, créé et débloqué au premier toucher du
//   paquet (obligatoire sur iPhone : unlock() doit être appelé dans le gestionnaire du toucher).
// • Les 8 fichiers sont téléchargés dès l'affichage du paquet (preload), puis décodés au déblocage :
//   tous, quel que soit le contenu du paquet (rien ne trahit le résultat).
// • Gain général (coupure / remise avec un fondu court), gain de musique (volume bas, baisse
//   pendant les sons forts puis retour), un gain par bruitage.
// • Son activé par défaut ; le choix du joueur est mémorisé sur l'appareil (localStorage).
// • Un son qui ne se charge pas est ignoré, sans message. stopAll() coupe tout (« Passer »,
//   sortie de l'écran) ; onglet caché : le contexte est suspendu, puis repris au retour.
// iPhone en mode silencieux : pas de son (comportement normal, rien n'est forcé).
// Réglages : src/lib/opening/config.ts (AUDIO).
import { AUDIO } from "./config.ts";

export type SoundName = Exclude<keyof typeof AUDIO.files, "music">;

type Engine = {
  ctx: AudioContext;
  master: GainNode;
  music: GainNode;
  buffers: Map<string, AudioBuffer>;
  effects: Set<AudioBufferSourceNode>;
  musicSource: AudioBufferSourceNode | null;
};

let engine: Engine | null = null;
let raw: Map<string, Promise<ArrayBuffer | null>> | null = null;
let decoding: Promise<void> | null = null;
let musicAllowed = true;
let musicWanted = false;
let muted: boolean | null = null;
const listeners = new Set<() => void>();

const isBrowser = () => typeof window !== "undefined";

// ----------------------------------------------------------------------------- coupure mémorisée
function readMuted(): boolean {
  if (muted !== null) return muted;
  muted = false;
  try {
    muted = window.localStorage.getItem(AUDIO.storageKey) === "off";
  } catch {
    // stockage indisponible (navigation privée…) : son activé
  }
  return muted;
}

export function isMuted(): boolean {
  return isBrowser() ? readMuted() : false;
}

export function subscribeMuted(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function setMuted(value: boolean) {
  muted = value;
  try {
    window.localStorage.setItem(AUDIO.storageKey, value ? "off" : "on");
  } catch {
    // tant pis : le choix vaut pour cette visite seulement
  }
  if (engine) {
    const t = engine.ctx.currentTime;
    engine.master.gain.cancelScheduledValues(t);
    engine.master.gain.setValueAtTime(engine.master.gain.value, t);
    engine.master.gain.linearRampToValueAtTime(value ? 0 : 1, t + AUDIO.muteFadeMs / 1000);
  }
  listeners.forEach((fn) => fn());
}

// ----------------------------------------------------------------------------- chargement
/** Télécharge les sons (une seule fois). `music` : la musique est-elle permise ici ? */
export function preload(music: boolean) {
  if (!isBrowser()) return;
  musicAllowed = music;
  if (raw) return;
  raw = new Map();
  for (const [name, url] of Object.entries(AUDIO.files)) {
    if (name === "music" && !music) continue;
    raw.set(
      name,
      fetch(url)
        .then((r) => (r.ok ? r.arrayBuffer() : null))
        .catch(() => null),
    );
  }
}

/** À appeler DANS le gestionnaire du toucher : crée ou reprend le contexte, puis décode les sons. */
export function unlock() {
  if (!isBrowser()) return;
  if (!engine) {
    const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return;
    let ctx: AudioContext;
    try {
      ctx = new Ctor();
    } catch {
      return;
    }
    const master = ctx.createGain();
    master.gain.value = readMuted() ? 0 : 1;
    master.connect(ctx.destination);
    const music = ctx.createGain();
    music.gain.value = 0;
    music.connect(master);
    engine = { ctx, master, music, buffers: new Map(), effects: new Set(), musicSource: null };
    document.addEventListener("visibilitychange", onVisibility);
  }
  if (engine.ctx.state !== "running") void engine.ctx.resume().catch(() => {});
  if (!raw) preload(musicAllowed);
  if (!decoding) decoding = decodeAll();
}

async function decodeAll() {
  const e = engine;
  if (!e || !raw) return;
  await Promise.all(
    [...raw.entries()].map(async ([name, p]) => {
      const data = await p;
      if (!data) return;
      try {
        // Copie : un même ArrayBuffer ne peut être décodé qu'une fois.
        e.buffers.set(name, await e.ctx.decodeAudioData(data.slice(0)));
      } catch {
        // fichier illisible : ignoré
      }
    }),
  );
  // La musique a été demandée avant la fin du décodage : on la lance maintenant.
  if (musicWanted && !e.musicSource) startMusic();
}

function onVisibility() {
  if (!engine) return;
  if (document.hidden) void engine.ctx.suspend().catch(() => {});
  else void engine.ctx.resume().catch(() => {});
}

// ----------------------------------------------------------------------------- lecture
export function play(name: SoundName) {
  const e = engine;
  const buffer = e?.buffers.get(name);
  if (!e || !buffer) return;
  const src = e.ctx.createBufferSource();
  src.buffer = buffer;
  const gain = e.ctx.createGain();
  gain.gain.value = AUDIO.volumes[name];
  src.connect(gain).connect(e.master);
  e.effects.add(src);
  src.onended = () => e.effects.delete(src);
  src.start();
}

/** Musique en boucle, avec un fondu d'entrée (si elle est permise et chargée). */
export function startMusic() {
  musicWanted = true;
  const e = engine;
  if (!e || !musicAllowed || e.musicSource) return;
  const buffer = e.buffers.get("music");
  if (!buffer) return; // pas encore décodée : decodeAll() la lancera
  const src = e.ctx.createBufferSource();
  src.buffer = buffer;
  src.loop = true;
  src.connect(e.music);
  const t = e.ctx.currentTime;
  e.music.gain.cancelScheduledValues(t);
  e.music.gain.setValueAtTime(0, t);
  e.music.gain.setTargetAtTime(AUDIO.musicVolume, t, AUDIO.musicFadeInS / 3);
  src.start();
  e.musicSource = src;
}

/** Baisse la musique pendant `seconds`, puis la remet à son volume. */
export function duck(seconds: number) {
  const e = engine;
  if (!e || !e.musicSource || seconds <= 0) return;
  const t = e.ctx.currentTime;
  e.music.gain.cancelScheduledValues(t);
  e.music.gain.setTargetAtTime(AUDIO.musicDuckVolume, t, AUDIO.duckDownS);
  e.music.gain.setTargetAtTime(AUDIO.musicVolume, t + seconds, AUDIO.duckUpS);
}

/** Arrête tout : bruitages en cours, et musique avec un fondu de sortie. */
export function stopAll() {
  musicWanted = false;
  const e = engine;
  if (!e) return;
  e.effects.forEach((s) => {
    try {
      s.stop();
    } catch {
      // déjà arrêté
    }
  });
  e.effects.clear();
  const src = e.musicSource;
  if (src) {
    const t = e.ctx.currentTime;
    e.music.gain.cancelScheduledValues(t);
    e.music.gain.setValueAtTime(e.music.gain.value, t);
    e.music.gain.linearRampToValueAtTime(0, t + AUDIO.musicFadeOutS);
    try {
      src.stop(t + AUDIO.musicFadeOutS + 0.05);
    } catch {
      // déjà arrêtée
    }
    e.musicSource = null;
  }
}

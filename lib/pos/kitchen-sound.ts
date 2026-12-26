const KITCHEN_SOUND_STORAGE_KEY = "paypos:kitchen-sound-on";
const listeners = new Set<() => void>();

type AudioContextConstructor = new (
  contextOptions?: AudioContextOptions,
) => AudioContext;

/** Reads the saved kitchen sound preference. */
export function getKitchenSoundEnabled(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return window.localStorage.getItem(KITCHEN_SOUND_STORAGE_KEY) === "on";
  } catch {
    return false;
  }
}

/** Saves the kitchen sound preference and notifies subscribers. */
export function setKitchenSoundEnabled(enabled: boolean): void {
  try {
    window.localStorage.setItem(
      KITCHEN_SOUND_STORAGE_KEY,
      enabled ? "on" : "off",
    );
  } catch {
    // Storage can be blocked; still notify this tab.
  }
  for (const listener of listeners) listener();
}

/** Subscribes to sound preference changes in this tab and other tabs. */
export function subscribeKitchenSound(callback: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  listeners.add(callback);
  window.addEventListener("storage", callback);
  return () => {
    listeners.delete(callback);
    window.removeEventListener("storage", callback);
  };
}

/** Returns the existing audio context or creates one. Returns null on unsupported browsers. */
export function getKitchenAudioContext(
  current: AudioContext | null,
): AudioContext | null {
  if (typeof window === "undefined") return null;
  if (current && current.state !== "closed") return current;

  const extendedWindow = window as typeof window & {
    webkitAudioContext?: AudioContextConstructor;
  };
  const Constructor = window.AudioContext ?? extendedWindow.webkitAudioContext;
  if (!Constructor) return null;

  try {
    return new Constructor();
  } catch {
    return null;
  }
}

/** Plays a short chime. The browser must already allow audio on the context. */
export function playNewOrderChime(context: AudioContext) {
  if (context.state !== "running") return;

  const now = context.currentTime;
  const notes = [
    { frequency: 783.99, start: 0 },
    { frequency: 1046.5, start: 0.16 },
    { frequency: 1318.51, start: 0.32 },
  ];

  for (const note of notes) {
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    oscillator.type = "sine";
    oscillator.frequency.value = note.frequency;

    const start = now + note.start;
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(0.18, start + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.38);

    oscillator.connect(gain);
    gain.connect(context.destination);
    oscillator.start(start);
    oscillator.stop(start + 0.4);
  }
}

import type { BeatType, ScreenplayDocument } from "./types";

const BEAT_TYPE_ALIASES: Record<string, BeatType> = {
  action: "action",
  actions: "action",
  description: "action",
  scene_description: "action",
  narration: "action",
  narrator: "voiceover",
  dialogue: "dialogue",
  dialog: "dialogue",
  line: "dialogue",
  speech: "dialogue",
  monologue: "dialogue",
  voiceover: "voiceover",
  voice_over: "voiceover",
  inner_voice: "voiceover",
  aside: "voiceover",
  transition: "transition",
  cut: "transition",
  fade: "transition",
  dissolve: "transition"
};

function normalizeBeatType(value: unknown): BeatType {
  if (typeof value !== "string") {
    return "action";
  }

  const normalized = value.trim().toLowerCase().replace(/[\s-]+/g, "_");
  return BEAT_TYPE_ALIASES[normalized] ?? "action";
}

export function normalizeScreenplayDocument(value: unknown) {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return value;
  }

  const document = structuredClone(value) as ScreenplayDocument;

  document.screenplay?.acts?.forEach((act) => {
    act.scenes?.forEach((scene) => {
      scene.beats?.forEach((beat) => {
        beat.type = normalizeBeatType(beat.type);
      });
    });
  });

  return document;
}

import type {
  BeatType,
  HeadingTime,
  ScreenplayDocument,
  ScreenplayScene
} from "./types";

export type ValidationResult =
  | { ok: true; data: ScreenplayDocument }
  | { ok: false; errors: string[] };

const BEAT_TYPES: BeatType[] = ["action", "dialogue", "voiceover", "transition"];
const HEADING_TIMES: HeadingTime[] = ["DAY", "NIGHT", "DAWN", "DUSK", "UNKNOWN"];

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function requireString(value: Record<string, unknown>, key: string, errors: string[], path = key) {
  if (typeof value[key] !== "string" || String(value[key]).trim() === "") {
    errors.push(`${path} 必须是非空字符串。`);
  }
}

function requireUnique(ids: string[], label: string, errors: string[]) {
  const seen = new Set<string>();

  ids.forEach((id) => {
    if (seen.has(id)) {
      errors.push(`${label} 存在重复 id：${id}`);
    }
    seen.add(id);
  });
}

function validateScene(
  scene: unknown,
  index: number,
  chapterIds: Set<string>,
  characterIds: Set<string>,
  sceneIds: string[],
  errors: string[]
) {
  if (!isRecord(scene)) {
    errors.push(`screenplay.acts[].scenes[${index}] 必须是对象。`);
    return;
  }

  requireString(scene, "id", errors, "scene.id");
  if (typeof scene.id === "string") {
    sceneIds.push(scene.id);
  }

  if (!Array.isArray(scene.source_chapter_ids) || scene.source_chapter_ids.length === 0) {
    errors.push(`${scene.id ?? "scene"} 必须引用至少一个 source_chapter_ids。`);
  } else {
    scene.source_chapter_ids.forEach((chapterId) => {
      if (typeof chapterId !== "string" || !chapterIds.has(chapterId)) {
        errors.push(`${scene.id ?? "scene"} 引用了不存在的章节：${String(chapterId)}`);
      }
    });
  }

  if (!isRecord(scene.heading)) {
    errors.push(`${scene.id ?? "scene"} 缺少 heading。`);
  } else {
    requireString(scene.heading, "location", errors, "scene.heading.location");
    if (!HEADING_TIMES.includes(scene.heading.time as HeadingTime)) {
      errors.push(`${scene.id ?? "scene"} 的 heading.time 不合法。`);
    }
    if (typeof scene.heading.interior !== "boolean") {
      errors.push(`${scene.id ?? "scene"} 的 heading.interior 必须是布尔值。`);
    }
  }

  requireString(scene, "summary", errors, "scene.summary");

  if (!Array.isArray(scene.characters)) {
    errors.push(`${scene.id ?? "scene"} 的 characters 必须是数组。`);
  } else {
    scene.characters.forEach((characterId) => {
      if (typeof characterId !== "string" || !characterIds.has(characterId)) {
        errors.push(`${scene.id ?? "scene"} 引用了不存在的人物：${String(characterId)}`);
      }
    });
  }

  if (!Array.isArray(scene.beats) || scene.beats.length === 0) {
    errors.push(`${scene.id ?? "scene"} 必须包含至少一个 beat。`);
  } else {
    scene.beats.forEach((beat, beatIndex) => {
      if (!isRecord(beat)) {
        errors.push(`${scene.id ?? "scene"} 的第 ${beatIndex + 1} 个 beat 必须是对象。`);
        return;
      }

      if (!BEAT_TYPES.includes(beat.type as BeatType)) {
        errors.push(`${scene.id ?? "scene"} 的第 ${beatIndex + 1} 个 beat.type 不合法。`);
      }

      requireString(beat, "text", errors, "beat.text");

      if ((beat.type === "dialogue" || beat.type === "voiceover") && typeof beat.character !== "string") {
        errors.push(`${scene.id ?? "scene"} 的 ${String(beat.type)} beat 必须包含 character。`);
      }

      if (typeof beat.character === "string" && !characterIds.has(beat.character)) {
        errors.push(`${scene.id ?? "scene"} 的 beat 引用了不存在的人物：${beat.character}`);
      }
    });
  }
}

export function validateScreenplayDocument(value: unknown): ValidationResult {
  const errors: string[] = [];

  if (!isRecord(value)) {
    return { ok: false, errors: ["YAML 顶层必须是对象。"] };
  }

  if (value.schema_version !== "1.0") {
    errors.push('schema_version 必须是 "1.0"。');
  }

  requireString(value, "title", errors);
  requireString(value, "logline", errors);

  if (!isRecord(value.source)) {
    errors.push("source 必须是对象。");
  } else {
    if (value.source.type !== "novel") {
      errors.push('source.type 必须是 "novel"。');
    }
    if (typeof value.source.chapter_count !== "number" || value.source.chapter_count < 1) {
      errors.push("source.chapter_count 必须大于等于 1。");
    }
    if (!Array.isArray(value.source.chapters) || value.source.chapters.length < 1) {
      errors.push("source.chapters 必须包含至少 1 个章节。");
    }
  }

  const sourceChapters = isRecord(value.source) && Array.isArray(value.source.chapters) ? value.source.chapters : [];
  const chapterIds = new Set<string>();
  sourceChapters.forEach((chapter, index) => {
    if (!isRecord(chapter)) {
      errors.push(`source.chapters[${index}] 必须是对象。`);
      return;
    }

    requireString(chapter, "id", errors, `source.chapters[${index}].id`);
    requireString(chapter, "title", errors, `source.chapters[${index}].title`);
    if (typeof chapter.id === "string") {
      chapterIds.add(chapter.id);
    }
  });
  requireUnique([...chapterIds], "章节", errors);

  const characters = Array.isArray(value.characters) ? value.characters : [];
  if (characters.length === 0) {
    errors.push("characters 必须包含至少一个人物。");
  }

  const characterIds = new Set<string>();
  characters.forEach((character, index) => {
    if (!isRecord(character)) {
      errors.push(`characters[${index}] 必须是对象。`);
      return;
    }

    requireString(character, "id", errors, `characters[${index}].id`);
    requireString(character, "name", errors, `characters[${index}].name`);
    requireString(character, "role", errors, `characters[${index}].role`);
    requireString(character, "description", errors, `characters[${index}].description`);
    if (typeof character.id === "string") {
      characterIds.add(character.id);
    }
  });
  requireUnique([...characterIds], "人物", errors);

  if (!isRecord(value.screenplay) || !Array.isArray(value.screenplay.acts) || value.screenplay.acts.length === 0) {
    errors.push("screenplay.acts 必须包含至少一幕。");
  }

  const actIds: string[] = [];
  const sceneIds: string[] = [];
  const acts = isRecord(value.screenplay) && Array.isArray(value.screenplay.acts) ? value.screenplay.acts : [];

  acts.forEach((act, actIndex) => {
    if (!isRecord(act)) {
      errors.push(`screenplay.acts[${actIndex}] 必须是对象。`);
      return;
    }

    requireString(act, "id", errors, `screenplay.acts[${actIndex}].id`);
    requireString(act, "title", errors, `screenplay.acts[${actIndex}].title`);
    requireString(act, "purpose", errors, `screenplay.acts[${actIndex}].purpose`);
    if (typeof act.id === "string") {
      actIds.push(act.id);
    }

    if (!Array.isArray(act.scenes) || act.scenes.length === 0) {
      errors.push(`${act.id ?? `screenplay.acts[${actIndex}]`} 必须包含至少一个场景。`);
      return;
    }

    act.scenes.forEach((scene, sceneIndex) => {
      validateScene(scene, sceneIndex, chapterIds, characterIds, sceneIds, errors);
    });
  });

  requireUnique(actIds, "幕", errors);
  requireUnique(sceneIds, "场景", errors);

  if (!isRecord(value.notes)) {
    errors.push("notes 必须是对象。");
  } else {
    requireString(value.notes, "adaptation_strategy", errors, "notes.adaptation_strategy");
    if (!Array.isArray(value.notes.unresolved_items)) {
      errors.push("notes.unresolved_items 必须是数组。");
    }
  }

  if (errors.length > 0) {
    return { ok: false, errors };
  }

  return { ok: true, data: value as ScreenplayDocument };
}

export function flattenScenes(document: ScreenplayDocument): ScreenplayScene[] {
  return document.screenplay.acts.flatMap((act) => act.scenes);
}

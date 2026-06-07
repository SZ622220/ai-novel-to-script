import { describe, expect, it } from "vitest";
import { validateScreenplayDocument } from "@/lib/screenplaySchema";
import { parseScreenplayYaml } from "@/lib/yaml";
import type { ScreenplayDocument } from "@/lib/types";

const validDocument: ScreenplayDocument = {
  schema_version: "1.0",
  title: "雨夜来信",
  source: {
    type: "novel",
    chapter_count: 3,
    chapters: [
      { id: "chapter-1", title: "第一章" },
      { id: "chapter-2", title: "第二章" },
      { id: "chapter-3", title: "第三章" }
    ]
  },
  logline: "旧书店老板收到神秘来信，被卷入一场手稿争夺。",
  characters: [
    {
      id: "char-001",
      name: "林澈",
      role: "protagonist",
      description: "谨慎但执着的旧书店老板"
    }
  ],
  screenplay: {
    acts: [
      {
        id: "act-1",
        title: "第一幕",
        purpose: "建立悬念",
        scenes: [
          {
            id: "scene-001",
            source_chapter_ids: ["chapter-1"],
            heading: {
              location: "旧书店",
              time: "NIGHT",
              interior: true
            },
            summary: "林澈收到神秘来信。",
            characters: ["char-001"],
            beats: [
              {
                type: "action",
                text: "雨水拍打玻璃。"
              },
              {
                type: "dialogue",
                character: "char-001",
                text: "这是谁寄来的？"
              }
            ]
          }
        ]
      }
    ]
  },
  notes: {
    adaptation_strategy: "保留悬疑主线，强化场景冲突。",
    unresolved_items: ["反派动机需要继续补足。"]
  }
};

describe("validateScreenplayDocument", () => {
  it("accepts a valid screenplay document", () => {
    expect(validateScreenplayDocument(validDocument).ok).toBe(true);
  });

  it("accepts a single chapter screenplay draft", () => {
    const singleChapter = structuredClone(validDocument);
    singleChapter.source.chapter_count = 1;
    singleChapter.source.chapters = [{ id: "chapter-1", title: "第一章" }];

    expect(validateScreenplayDocument(singleChapter).ok).toBe(true);
  });

  it("rejects invalid beat types", () => {
    const invalid = structuredClone(validDocument);
    invalid.screenplay.acts[0].scenes[0].beats[0].type = "monologue" as never;

    const result = validateScreenplayDocument(invalid);

    expect(result.ok).toBe(false);
    if (result.ok) {
      throw new Error("Expected invalid beat type to fail validation.");
    }
    expect(result.errors.join("\n")).toContain("beat.type");
  });

  it("normalizes common AI beat type aliases before YAML validation", () => {
    const yaml = `schema_version: "1.0"
title: "测试"
source:
  type: "novel"
  chapter_count: 1
  chapters:
    - id: "chapter-1"
      title: "第一章"
logline: "测试故事"
characters:
  - id: "char-001"
    name: "林澈"
    role: "protagonist"
    description: "主角"
screenplay:
  acts:
    - id: "act-1"
      title: "第一幕"
      purpose: "建立冲突"
      scenes:
        - id: "scene-001"
          source_chapter_ids: ["chapter-1"]
          heading:
            location: "山门"
            time: "DAY"
            interior: false
          summary: "主角抵达山门"
          characters: ["char-001"]
          beats:
            - type: "description"
              text: "山风吹过石阶。"
            - type: "monologue"
              character: "char-001"
              text: "我不能退。"
notes:
  adaptation_strategy: "保留主线"
  unresolved_items: []
`;

    const result = parseScreenplayYaml(yaml);

    expect(result.ok).toBe(true);
    if (!result.ok) {
      throw new Error(result.errors.join("\n"));
    }
    expect(result.data.screenplay.acts[0].scenes[0].beats[0].type).toBe("action");
    expect(result.data.screenplay.acts[0].scenes[0].beats[1].type).toBe("dialogue");
  });

  it("rejects invalid chapter references", () => {
    const invalid = structuredClone(validDocument);
    invalid.screenplay.acts[0].scenes[0].source_chapter_ids = ["chapter-9"];

    const result = validateScreenplayDocument(invalid);

    expect(result.ok).toBe(false);
    if (result.ok) {
      throw new Error("Expected invalid chapter reference to fail validation.");
    }
    expect(result.errors.join("\n")).toContain("不存在的章节");
  });
});

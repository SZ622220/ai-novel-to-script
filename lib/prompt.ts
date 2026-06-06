import type { Chapter } from "./chapters";

const MAX_CHAPTER_CHARS = 4500;

type ConversionContext = {
  previousSummary?: string;
  knownCharacters?: string;
};

function clipChapterContent(content: string) {
  if (content.length <= MAX_CHAPTER_CHARS) {
    return content;
  }

  return `${content.slice(0, MAX_CHAPTER_CHARS)}\n...[本章内容较长，已截断用于生成剧本初稿]`;
}

function buildContextSection(context?: ConversionContext) {
  if (!context?.previousSummary && !context?.knownCharacters) {
    return "";
  }

  return `\n连续改编上下文：\n${
    context.previousSummary ? `- 前情提要：${context.previousSummary}\n` : ""
  }${context.knownCharacters ? `- 已有人物：${context.knownCharacters}\n` : ""}`;
}

export function buildConversionPrompt(chapters: Chapter[], context?: ConversionContext) {
  const chapterText = chapters
    .map((chapter) => `## ${chapter.id} ${chapter.title}\n${clipChapterContent(chapter.content)}`)
    .join("\n\n");

  return `你是一名中文影视编剧和剧本统筹。请把输入的小说章节改编为可继续打磨的剧本初稿，并且只输出合法 YAML，不要输出 Markdown 代码块，不要输出解释文字。

必须使用以下结构：

schema_version: "1.0"
title: "作品标题"
source:
  type: "novel"
  chapter_count: ${chapters.length}
  chapters:
    - id: "chapter-1"
      title: "章节标题"
logline: "一句话故事梗概"
characters:
  - id: "char-001"
    name: "人物名"
    role: "protagonist/supporting/antagonist/other"
    description: "人物简介"
screenplay:
  acts:
    - id: "act-1"
      title: "第一幕"
      purpose: "本幕戏剧功能"
      scenes:
        - id: "scene-001"
          source_chapter_ids: ["chapter-1"]
          heading:
            location: "地点"
            time: "DAY"
            interior: true
          summary: "本场摘要"
          characters: ["char-001"]
          beats:
            - type: "action"
              text: "动作描写"
            - type: "dialogue"
              character: "char-001"
              text: "对白"
notes:
  adaptation_strategy: "改编策略说明"
  unresolved_items:
    - "需要作者后续确认或打磨的问题"

硬性要求：
- source.chapter_count 必须等于 ${chapters.length}。
- source.chapters 必须逐一列出输入章节 id 和标题。
- scene.source_chapter_ids 只能引用输入章节 id。
- characters[].id、acts[].id、scenes[].id 必须保持唯一。
- beats[].type 只能是 action、dialogue、voiceover、transition。
- dialogue 和 voiceover 必须包含 character 字段。
- heading.time 只能是 DAY、NIGHT、DAWN、DUSK、UNKNOWN。
- heading.interior 必须是 true 或 false。
- 输出必须是 YAML。
${buildContextSection(context)}

输入小说章节：

${chapterText}`;
}

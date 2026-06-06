export type Chapter = {
  id: string;
  title: string;
  content: string;
};

const CHAPTER_HEADING =
  /^(?:\s*)(第\s*[一二三四五六七八九十百千万零〇两\d]+\s*[章节回幕卷部集].*|Chapter\s+\d+.*|\d+[.、]\s*.+)$/i;

function fallbackTitle(index: number) {
  return `第 ${index + 1} 章`;
}

export function splitNovelIntoChapters(text: string): Chapter[] {
  const normalized = text.replace(/\r\n/g, "\n").replace(/\r/g, "\n").trim();

  if (!normalized) {
    return [];
  }

  const lines = normalized.split("\n");
  const headings: Array<{ lineIndex: number; title: string }> = [];

  lines.forEach((line, lineIndex) => {
    const trimmed = line.trim();
    if (CHAPTER_HEADING.test(trimmed)) {
      headings.push({ lineIndex, title: trimmed });
    }
  });

  if (headings.length === 0) {
    return [
      {
        id: "chapter-1",
        title: "全文",
        content: normalized
      }
    ];
  }

  return headings
    .map((heading, index) => {
      const nextHeading = headings[index + 1];
      const content = lines
        .slice(heading.lineIndex + 1, nextHeading ? nextHeading.lineIndex : lines.length)
        .join("\n")
        .trim();

      return {
        id: `chapter-${index + 1}`,
        title: heading.title || fallbackTitle(index),
        content
      };
    })
    .filter((chapter) => chapter.content.length > 0);
}

export function getChapterValidationMessage(chapters: Chapter[]) {
  if (chapters.length < 1) {
    return "请输入至少 1 个章节的小说文本。章节标题可使用“第一章”“第1章”“Chapter 1”或“1. 标题”等格式；没有章节标题时会按全文处理。";
  }

  return "";
}

import { describe, expect, it } from "vitest";
import { getChapterValidationMessage, splitNovelIntoChapters } from "@/lib/chapters";

describe("splitNovelIntoChapters", () => {
  it("splits Chinese chapter headings", () => {
    const chapters = splitNovelIntoChapters(`第一章 开始
内容一
第二章 发展
内容二
第三章 结尾
内容三`);

    expect(chapters).toHaveLength(3);
    expect(chapters[0].id).toBe("chapter-1");
    expect(chapters[1].title).toBe("第二章 发展");
  });

  it("splits numeric chapter headings", () => {
    const chapters = splitNovelIntoChapters(`1. 开端
内容一
2. 冲突
内容二
3. 选择
内容三`);

    expect(chapters).toHaveLength(3);
  });

  it("rejects fewer than three chapters", () => {
    const chapters = splitNovelIntoChapters(`第一章 开始
内容一
第二章 发展
内容二`);

    expect(getChapterValidationMessage(chapters)).toContain("至少 3 个章节");
  });
});

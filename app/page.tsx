"use client";

import { useMemo, useState } from "react";
import { getChapterValidationMessage, splitNovelIntoChapters } from "@/lib/chapters";

const SAMPLE_TEXT = `第一章 雨夜来信
雨点敲在旧书店的玻璃上。林澈在关门前收到一封没有署名的信，信里只有一句话：明晚九点，去老码头。

第二章 老码头
老码头的雾很重。林澈看见多年未见的许眠站在仓库门口，她说父亲留下的手稿被人盯上了。

第三章 手稿
两人回到书店密室，发现手稿缺了一页。门外响起脚步声，林澈意识到这场重逢并不是偶然。`;

export default function Home() {
  const [text, setText] = useState(SAMPLE_TEXT);
  const [fileError, setFileError] = useState("");
  const chapters = useMemo(() => splitNovelIntoChapters(text), [text]);
  const validationMessage = getChapterValidationMessage(chapters);

  async function handleFile(file: File | null) {
    if (!file) {
      return;
    }

    if (!file.name.toLowerCase().endsWith(".txt")) {
      setFileError("目前仅支持上传 .txt 文件。");
      return;
    }

    setText(await file.text());
    setFileError("");
  }

  return (
    <main className="shell">
      <section className="hero">
        <div>
          <p className="eyebrow">Novel to Screenplay</p>
          <h1>AI 小说转剧本工具</h1>
          <p className="intro">
            面向小说作者的剧本改编辅助工具，目标是把 3 个章节以上的小说文本转换为可编辑的 YAML 剧本初稿。
          </p>
        </div>
      </section>

      <section className="workspace" aria-label="剧本创作工作区">
        <div className="panel">
          <div className="panel-title">
            <h2>小说输入</h2>
            <span className={validationMessage ? "status warn" : "status ok"}>
              {validationMessage ? "章节不足" : "可进入转换"}
            </span>
          </div>

          <div className="input-actions">
            <label className="file-button">
              上传 TXT
              <input
                accept=".txt,text/plain"
                type="file"
                onChange={(event) => handleFile(event.target.files?.[0] ?? null)}
              />
            </label>
            <button className="secondary-button" type="button" onClick={() => setText(SAMPLE_TEXT)}>
              使用示例
            </button>
          </div>

          <textarea
            aria-label="小说文本"
            value={text}
            onChange={(event) => setText(event.target.value)}
            placeholder="请粘贴小说文本。章节标题可使用：第一章、第1章、Chapter 1、1. 标题"
            rows={15}
          />

          <div className="metrics" aria-label="章节统计">
            <div>
              <strong>{chapters.length}</strong>
              <span>识别章节</span>
            </div>
            <div>
              <strong>{text.length}</strong>
              <span>文本字符</span>
            </div>
            <div>
              <strong>{chapters.reduce((sum, chapter) => sum + chapter.content.length, 0)}</strong>
              <span>正文字符</span>
            </div>
          </div>

          {fileError ? <p className="message error">{fileError}</p> : null}
          {validationMessage ? <p className="message error">{validationMessage}</p> : null}
        </div>

        <div className="panel">
          <h2>章节预览</h2>
          {chapters.length > 0 ? (
            <div className="chapter-list">
              {chapters.map((chapter) => (
                <article className="chapter-card" key={chapter.id}>
                  <div>
                    <strong>{chapter.title}</strong>
                    <span>{chapter.content.length} 字符</span>
                  </div>
                  <p>{chapter.content.slice(0, 110)}</p>
                </article>
              ))}
            </div>
          ) : (
            <div className="placeholder">
              <strong>等待小说文本</strong>
              <span>输入文本后，这里会显示自动识别出的章节。</span>
            </div>
          )}
        </div>
      </section>
    </main>
  );
}

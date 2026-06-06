"use client";

import { useMemo, useState } from "react";
import { getChapterValidationMessage, splitNovelIntoChapters } from "@/lib/chapters";
import type { ScreenplayDocument } from "@/lib/types";
import { parseScreenplayYaml } from "@/lib/yaml";

const SAMPLE_TEXT = `第一章 雨夜来信
雨点敲在旧书店的玻璃上。林澈在关门前收到一封没有署名的信，信里只有一句话：明晚九点，去老码头。

第二章 老码头
老码头的雾很重。林澈看见多年未见的许眠站在仓库门口，她说父亲留下的手稿被人盯上了。

第三章 手稿
两人回到书店密室，发现手稿缺了一页。门外响起脚步声，林澈意识到这场重逢并不是偶然。`;

type ConvertResponse = {
  yaml?: string;
  document?: ScreenplayDocument;
  error?: string;
  detail?: string;
  validationErrors?: string[];
  retryable?: boolean;
};

function beatLabel(type: string) {
  return {
    action: "动作",
    dialogue: "对白",
    voiceover: "旁白",
    transition: "转场"
  }[type] ?? type;
}

function parseConvertResponse(text: string): ConvertResponse {
  if (!text.trim()) {
    return {
      error: "服务端没有返回内容，可能是请求超时或连接中断，请重试。"
    };
  }

  try {
    return JSON.parse(text) as ConvertResponse;
  } catch {
    return {
      error: "服务端返回了无法解析的内容，请重试。",
      detail: text
    };
  }
}

function ScreenplayPreview({ document }: { document: ScreenplayDocument | null }) {
  if (!document) {
    return (
      <div className="placeholder">
        <strong>等待 YAML</strong>
        <span>生成或粘贴合法 YAML 后，这里会显示分场预览。</span>
      </div>
    );
  }

  const characterNameById = new Map(document.characters.map((character) => [character.id, character.name]));

  return (
    <div className="screenplay-preview">
      <h3>{document.title}</h3>
      <p className="logline">{document.logline}</p>
      {document.screenplay.acts.map((act) => (
        <section className="act" key={act.id}>
          <div className="act-title">
            <strong>{act.title}</strong>
            <span>{act.purpose}</span>
          </div>
          {act.scenes.map((scene) => (
            <article className="scene-card" key={scene.id}>
              <div className="scene-heading">
                <strong>{scene.heading.interior ? "内景" : "外景"} · {scene.heading.location}</strong>
                <span>{scene.heading.time}</span>
              </div>
              <p>{scene.summary}</p>
              <div className="scene-meta">来源章节：{scene.source_chapter_ids.join(", ")}</div>
              <div className="beat-list">
                {scene.beats.map((beat, index) => (
                  <div className="beat" key={`${scene.id}-${index}`}>
                    <small>
                      {beatLabel(beat.type)}
                      {beat.character ? ` · ${characterNameById.get(beat.character) ?? beat.character}` : ""}
                    </small>
                    <span>{beat.text}</span>
                  </div>
                ))}
              </div>
            </article>
          ))}
        </section>
      ))}
    </div>
  );
}

export default function Home() {
  const [text, setText] = useState(SAMPLE_TEXT);
  const [fileError, setFileError] = useState("");
  const [yamlText, setYamlText] = useState("");
  const [convertError, setConvertError] = useState("");
  const [isConverting, setIsConverting] = useState(false);
  const [copyLabel, setCopyLabel] = useState("复制 YAML");

  const chapters = useMemo(() => splitNovelIntoChapters(text), [text]);
  const validationMessage = getChapterValidationMessage(chapters);
  const parsedYaml = useMemo(() => (yamlText.trim() ? parseScreenplayYaml(yamlText) : null), [yamlText]);
  const previewDocument = parsedYaml?.ok ? parsedYaml.data : null;
  const yamlErrors = parsedYaml && !parsedYaml.ok ? parsedYaml.errors : [];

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

  async function convertToYaml() {
    setIsConverting(true);
    setConvertError("");
    setCopyLabel("复制 YAML");

    try {
      const response = await fetch("/api/convert", {
        method: "POST",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify({ text })
      });
      const data = parseConvertResponse(await response.text());

      if (!response.ok) {
        const details = data.validationErrors?.length ? `\n${data.validationErrors.join("\n")}` : "";
        const retryHint = data.retryable ? "\n可以重试，或缩短输入文本后再生成。" : "";
        const detailText = data.detail ? `\n${data.detail}` : "";
        setConvertError(`${data.error ?? "转换失败。"}${retryHint}${details}${detailText}`);
        if (data.yaml) {
          setYamlText(data.yaml);
        }
        return;
      }

      setYamlText(data.yaml ?? "");
    } catch (error) {
      setConvertError(error instanceof Error ? error.message : "转换请求失败。");
    } finally {
      setIsConverting(false);
    }
  }

  async function copyYaml() {
    await navigator.clipboard.writeText(yamlText);
    setCopyLabel("已复制");
    window.setTimeout(() => setCopyLabel("复制 YAML"), 1600);
  }

  function downloadYaml() {
    const blob = new Blob([yamlText], { type: "text/yaml;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "screenplay.yaml";
    link.click();
    URL.revokeObjectURL(url);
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

      <section className="workspace wide" aria-label="剧本创作工作区">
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
            <button className="primary-button" type="button" onClick={convertToYaml} disabled={Boolean(validationMessage) || isConverting}>
              {isConverting ? "生成中..." : "生成剧本 YAML"}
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
          {convertError ? <p className="message error whitespace">{convertError}</p> : null}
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

        <div className="panel output-panel">
          <div className="panel-title">
            <h2>YAML 编辑器</h2>
            <div className="input-actions compact">
              <button className="secondary-button" type="button" onClick={copyYaml} disabled={!yamlText}>
                {copyLabel}
              </button>
              <button className="secondary-button" type="button" onClick={downloadYaml} disabled={!yamlText}>
                下载 YAML
              </button>
            </div>
          </div>
          <textarea
            aria-label="剧本 YAML"
            className="yaml-editor"
            value={yamlText}
            onChange={(event) => setYamlText(event.target.value)}
            placeholder="生成后的 YAML 会出现在这里，也可以手动粘贴符合 Schema 的 YAML 进行预览。"
            rows={20}
          />
          {yamlErrors.length > 0 ? <p className="message error whitespace">{yamlErrors.join("\n")}</p> : null}
        </div>

        <div className="panel output-panel">
          <h2>分场预览</h2>
          <ScreenplayPreview document={previewDocument} />
        </div>
      </section>
    </main>
  );
}

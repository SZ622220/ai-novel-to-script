"use client";

import { type DragEvent, useMemo, useRef, useState } from "react";
import { getChapterValidationMessage, splitNovelIntoChapters } from "@/lib/chapters";
import type { HeadingTime, ScreenplayDocument } from "@/lib/types";
import { parseScreenplayYaml, stringifyScreenplayYaml } from "@/lib/yaml";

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

type RefinementTask = "polish_dialogue" | "expand_action" | "tighten_summary";

type RefinementResponse = {
  text?: string;
  error?: string;
  detail?: string;
};

type ChapterBatch = {
  index: number;
  chapters: ReturnType<typeof splitNovelIntoChapters>;
};

const MAX_BATCH_CHAPTERS = 3;
const MAX_BATCH_CHARS = 8500;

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

function parseRefinementResponse(text: string): RefinementResponse {
  if (!text.trim()) {
    return {
      error: "服务端没有返回润色内容，请重试。"
    };
  }

  try {
    return JSON.parse(text) as RefinementResponse;
  } catch {
    return {
      error: "服务端返回了无法解析的润色响应，请重试。",
      detail: text
    };
  }
}

function isAbortError(error: unknown) {
  return error instanceof DOMException && error.name === "AbortError";
}

async function readStreamedYaml(response: Response, onUpdate: (text: string) => void) {
  const reader = response.body?.getReader();
  if (!reader) {
    throw new Error("服务端没有返回可读取的流式内容。");
  }

  const decoder = new TextDecoder();
  let fullText = "";

  while (true) {
    const { done, value } = await reader.read();
    if (done) {
      break;
    }

    fullText += decoder.decode(value, { stream: true });
    onUpdate(fullText);
  }

  const tail = decoder.decode();
  if (tail) {
    fullText += tail;
    onUpdate(fullText);
  }

  return fullText;
}

function getChapterLength(chapter: ReturnType<typeof splitNovelIntoChapters>[number]) {
  return chapter.title.length + chapter.content.length;
}

function createChapterBatches(
  chapters: ReturnType<typeof splitNovelIntoChapters>,
  batchSize = MAX_BATCH_CHAPTERS,
  maxBatchChars = MAX_BATCH_CHARS
): ChapterBatch[] {
  const batches: ChapterBatch[] = [];
  let currentBatch: ReturnType<typeof splitNovelIntoChapters> = [];
  let currentLength = 0;

  chapters.forEach((chapter) => {
    const chapterLength = getChapterLength(chapter);
    const wouldExceedCount = currentBatch.length >= batchSize;
    const wouldExceedChars = currentBatch.length > 0 && currentLength + chapterLength > maxBatchChars;

    if (wouldExceedCount || wouldExceedChars) {
      batches.push({
        index: batches.length + 1,
        chapters: currentBatch
      });
      currentBatch = [];
      currentLength = 0;
    }

    currentBatch.push(chapter);
    currentLength += chapterLength;
  });

  if (currentBatch.length > 0) {
    batches.push({
      index: batches.length + 1,
      chapters: currentBatch
    });
  }

  return batches.map((batch, index) => ({ ...batch, index: index + 1 }));
}

function formatBatchText(chapters: ReturnType<typeof splitNovelIntoChapters>) {
  return chapters.map((chapter) => `${chapter.title}\n${chapter.content}`).join("\n\n");
}

function buildContextFromDocument(document: ScreenplayDocument) {
  return {
    previousSummary: `${document.logline} ${document.notes.adaptation_strategy}`,
    knownCharacters: document.characters
      .map((character) => `${character.id}:${character.name}(${character.role})-${character.description}`)
      .join("; ")
  };
}

function remapDocumentChapterIds(
  document: ScreenplayDocument,
  chapters: ReturnType<typeof splitNovelIntoChapters>
) {
  const nextDocument = structuredClone(document);
  const idMap = new Map<string, string>();

  nextDocument.source.chapter_count = chapters.length;
  nextDocument.source.chapters = nextDocument.source.chapters.map((sourceChapter, index) => {
    const originalChapter = chapters[index];
    if (!originalChapter) {
      return sourceChapter;
    }

    idMap.set(sourceChapter.id, originalChapter.id);
    return {
      id: originalChapter.id,
      title: originalChapter.title
    };
  });

  nextDocument.screenplay.acts.forEach((act) => {
    act.scenes.forEach((scene) => {
      scene.source_chapter_ids = scene.source_chapter_ids.map((id) => idMap.get(id) ?? id);
    });
  });

  return nextDocument;
}

function getCoveredChapterIds(document: ScreenplayDocument | null) {
  if (!document) {
    return new Set<string>();
  }

  return new Set(document.screenplay.acts.flatMap((act) => act.scenes.flatMap((scene) => scene.source_chapter_ids)));
}

function getCoveredChapterIdsFromYaml(text: string) {
  const coveredIds = new Set<string>();
  const docs = text
    .split(/\n---\n/g)
    .map((item) => item.trim())
    .filter(Boolean);

  docs.forEach((docText) => {
    const parsed = parseScreenplayYaml(docText);
    if (!parsed.ok) {
      return;
    }

    getCoveredChapterIds(parsed.data).forEach((id) => coveredIds.add(id));
  });

  return coveredIds;
}

function getPreviewYaml(text: string) {
  const docs = getYamlDocuments(text);

  return docs[docs.length - 1] ?? "";
}

function getYamlDocuments(text: string) {
  return text
    .split(/\n---\n/g)
    .map((item) => item.trim())
    .filter(Boolean);
}

function replacePreviewYaml(text: string, nextYaml: string, documentIndex?: number) {
  const docs = getYamlDocuments(text);

  if (docs.length === 0) {
    return nextYaml;
  }

  const targetIndex = documentIndex ?? docs.length - 1;
  docs[targetIndex] = nextYaml.trim();
  return docs.join("\n---\n");
}

function ScreenplayPreview({
  document,
  onDocumentChange,
  onRefineText,
  refiningKey
}: {
  document: ScreenplayDocument | null;
  onDocumentChange: (document: ScreenplayDocument) => void;
  onRefineText: (input: {
    key: string;
    task: RefinementTask;
    text: string;
    sceneSummary?: string;
    characterName?: string;
    apply: (text: string) => void;
  }) => Promise<void>;
  refiningKey: string;
}) {
  if (!document) {
    return (
      <div className="placeholder">
        <strong>等待 YAML</strong>
        <span>生成或粘贴合法 YAML 后，这里会显示分场预览。</span>
      </div>
    );
  }

  const currentDocument = document;
  const characterNameById = new Map(currentDocument.characters.map((character) => [character.id, character.name]));
  const timeOptions: HeadingTime[] = ["DAY", "NIGHT", "DAWN", "DUSK", "UNKNOWN"];

  function updateScene(actId: string, sceneId: string, update: (scene: ScreenplayDocument["screenplay"]["acts"][number]["scenes"][number]) => void) {
    const nextDocument = structuredClone(currentDocument);
    const act = nextDocument.screenplay.acts.find((item) => item.id === actId);
    const scene = act?.scenes.find((item) => item.id === sceneId);

    if (!scene) {
      return;
    }

    update(scene);
    onDocumentChange(nextDocument);
  }

  return (
    <div className="screenplay-preview">
      <h3>{currentDocument.title}</h3>
      <p className="logline">{currentDocument.logline}</p>
      {currentDocument.screenplay.acts.map((act) => (
        <section className="act" key={act.id}>
          <div className="act-title">
            <strong>{act.title}</strong>
            <span>{act.purpose}</span>
          </div>
          {act.scenes.map((scene) => (
            <article className="scene-card" key={scene.id}>
              <div className="scene-form-grid">
                <label>
                  <span>地点</span>
                  <input
                    value={scene.heading.location}
                    onChange={(event) =>
                      updateScene(act.id, scene.id, (draftScene) => {
                        draftScene.heading.location = event.target.value;
                      })
                    }
                  />
                </label>
                <label>
                  <span>时间</span>
                  <select
                    value={scene.heading.time}
                    onChange={(event) =>
                      updateScene(act.id, scene.id, (draftScene) => {
                        draftScene.heading.time = event.target.value as HeadingTime;
                      })
                    }
                  >
                    {timeOptions.map((time) => (
                      <option key={time} value={time}>
                        {time}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="checkbox-field">
                  <input
                    checked={scene.heading.interior}
                    type="checkbox"
                    onChange={(event) =>
                      updateScene(act.id, scene.id, (draftScene) => {
                        draftScene.heading.interior = event.target.checked;
                      })
                    }
                  />
                  <span>内景</span>
                </label>
              </div>
              <label className="wide-field">
                <span className="field-heading">
                  本场摘要
                  <button
                    className="mini-button"
                    type="button"
                    disabled={refiningKey === `${scene.id}:summary`}
                    onClick={() =>
                      onRefineText({
                        key: `${scene.id}:summary`,
                        task: "tighten_summary",
                        text: scene.summary,
                        apply: (nextText) =>
                          updateScene(act.id, scene.id, (draftScene) => {
                            draftScene.summary = nextText;
                          })
                      })
                    }
                  >
                    {refiningKey === `${scene.id}:summary` ? "优化中..." : "AI优化摘要"}
                  </button>
                </span>
                <textarea
                  value={scene.summary}
                  onChange={(event) =>
                    updateScene(act.id, scene.id, (draftScene) => {
                      draftScene.summary = event.target.value;
                    })
                  }
                  rows={3}
                />
              </label>
              <div className="scene-meta">来源章节：{scene.source_chapter_ids.join(", ")}</div>
              <div className="beat-list">
                {scene.beats.map((beat, index) => (
                  <div className="beat" key={`${scene.id}-${index}`}>
                    <small>
                      {beatLabel(beat.type)}
                      {beat.character ? ` · ${characterNameById.get(beat.character) ?? beat.character}` : ""}
                      <button
                        className="mini-button"
                        type="button"
                        disabled={refiningKey === `${scene.id}:beat:${index}`}
                        onClick={() =>
                          onRefineText({
                            key: `${scene.id}:beat:${index}`,
                            task: beat.type === "dialogue" ? "polish_dialogue" : "expand_action",
                            text: beat.text,
                            sceneSummary: scene.summary,
                            characterName: beat.character ? characterNameById.get(beat.character) ?? beat.character : undefined,
                            apply: (nextText) =>
                              updateScene(act.id, scene.id, (draftScene) => {
                                draftScene.beats[index].text = nextText;
                              })
                          })
                        }
                      >
                        {refiningKey === `${scene.id}:beat:${index}` ? "处理中..." : beat.type === "dialogue" ? "AI润色对白" : "AI扩写追加"}
                      </button>
                    </small>
                    <textarea
                      value={beat.text}
                      onChange={(event) =>
                        updateScene(act.id, scene.id, (draftScene) => {
                          draftScene.beats[index].text = event.target.value;
                        })
                      }
                      rows={beat.type === "dialogue" ? 2 : 3}
                    />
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
  const activeRequestRef = useRef<AbortController | null>(null);
  const [text, setText] = useState(SAMPLE_TEXT);
  const [fileError, setFileError] = useState("");
  const [isDraggingTextFile, setIsDraggingTextFile] = useState(false);
  const [yamlText, setYamlText] = useState("");
  const [convertError, setConvertError] = useState("");
  const [isConverting, setIsConverting] = useState(false);
  const [refiningKey, setRefiningKey] = useState("");
  const [refinementError, setRefinementError] = useState("");
  const [refinementStatus, setRefinementStatus] = useState("");
  const [editableDocument, setEditableDocument] = useState<ScreenplayDocument | null>(null);
  const [previewDocumentIndex, setPreviewDocumentIndex] = useState(0);
  const [batchStatus, setBatchStatus] = useState("");
  const [copyLabel, setCopyLabel] = useState("复制 YAML");

  const chapters = useMemo(() => splitNovelIntoChapters(text), [text]);
  const validationMessage = getChapterValidationMessage(chapters);
  const oversizedChapters = chapters.filter((chapter) => getChapterLength(chapter) > MAX_BATCH_CHARS);
  const yamlDocuments = useMemo(() => getYamlDocuments(yamlText), [yamlText]);
  const previewYaml = yamlDocuments[previewDocumentIndex] ?? getPreviewYaml(yamlText);
  const parsedYaml = useMemo(() => (previewYaml.trim() ? parseScreenplayYaml(previewYaml) : null), [previewYaml]);
  const previewDocument = parsedYaml?.ok ? parsedYaml.data : null;
  const visibleDocument = previewDocument ?? editableDocument;
  const yamlErrors = parsedYaml && !parsedYaml.ok && !editableDocument ? parsedYaml.errors : [];

  function startGenerationRequest() {
    activeRequestRef.current?.abort();
    const controller = new AbortController();
    activeRequestRef.current = controller;
    return controller;
  }

  function finishGenerationRequest(controller: AbortController) {
    if (activeRequestRef.current === controller) {
      activeRequestRef.current = null;
    }
  }

  function stopGeneration() {
    activeRequestRef.current?.abort();
    activeRequestRef.current = null;
    setIsConverting(false);
    setBatchStatus("已停止生成。已生成的 YAML 会保留在编辑器中。");
  }

  async function handleFile(file: File | null, mode: "replace" | "append" = "replace") {
    if (!file) {
      return;
    }

    if (!file.name.toLowerCase().endsWith(".txt")) {
      setFileError("目前仅支持上传 .txt 文件。");
      return;
    }

    const fileText = await file.text();
    setText((currentText) => {
      if (mode === "append" && currentText.trim()) {
        return `${currentText.trimEnd()}\n\n${fileText.trimStart()}`;
      }

      return fileText;
    });
    setFileError("");
    setIsDraggingTextFile(false);
  }

  function getDroppedFile(event: DragEvent<HTMLElement>) {
    return event.dataTransfer.files.item(0);
  }

  async function handleTextDrop(event: DragEvent<HTMLElement>) {
    event.preventDefault();
    setIsDraggingTextFile(false);
    await handleFile(getDroppedFile(event), "append");
  }

  async function convertToYaml() {
    setIsConverting(true);
    setConvertError("");
    setBatchStatus("");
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
      setPreviewDocumentIndex(0);
      setEditableDocument(data.document ?? null);
    } catch (error) {
      setConvertError(error instanceof Error ? error.message : "转换请求失败。");
    } finally {
      setIsConverting(false);
  }
}

  async function convertToYamlStreaming() {
    const controller = startGenerationRequest();
    setIsConverting(true);
    setConvertError("");
    setBatchStatus("正在生成剧本 YAML，模型输出会实时写入编辑器。");
    setYamlText("");
    setCopyLabel("复制 YAML");

    try {
      const response = await fetch("/api/convert/stream", {
        method: "POST",
        headers: {
          "Content-Type": "application/json"
        },
        signal: controller.signal,
        body: JSON.stringify({ text })
      });

      if (!response.ok) {
        const data = parseConvertResponse(await response.text());
        const detailText = data.detail ? `\n${data.detail}` : "";
        setConvertError(`${data.error ?? "流式转换失败。"}${detailText}`);
        return;
      }

      const streamedYaml = await readStreamedYaml(response, (nextText) => {
        setEditableDocument(null);
        setPreviewDocumentIndex(0);
        setYamlText(nextText);
      });
      if (!streamedYaml.trim()) {
        setConvertError("模型没有返回可用 YAML 文本，请重试。");
        return;
      }

      setBatchStatus("生成完成，可继续编辑 YAML 或查看分场预览。");
    } catch (error) {
      if (isAbortError(error)) {
        setBatchStatus("已停止生成。已生成的 YAML 会保留在编辑器中。");
        return;
      }
      setConvertError(error instanceof Error ? error.message : "流式转换请求失败。");
    } finally {
      finishGenerationRequest(controller);
      setIsConverting(false);
    }
  }

  async function convertBatchToYaml() {
    const batches = createChapterBatches(chapters);

    if (batches.length <= 1) {
      await convertToYamlStreaming();
      return;
    }

    const controller = startGenerationRequest();
    setIsConverting(true);
    setConvertError("");
    setYamlText("");
    setCopyLabel("复制 YAML");

    const yamlParts: string[] = [];
    let context: ReturnType<typeof buildContextFromDocument> | undefined;

    try {
      for (const batch of batches) {
        setBatchStatus(`正在分批生成第 ${batch.index}/${batches.length} 批：${batch.chapters.map((chapter) => chapter.title).join("、")}。适合章节很多、一次生成容易超时的文本。`);

        const response = await fetch("/api/convert/stream", {
          method: "POST",
          headers: {
            "Content-Type": "application/json"
          },
          signal: controller.signal,
          body: JSON.stringify({
            text: formatBatchText(batch.chapters),
            previousSummary: context?.previousSummary,
            knownCharacters: context?.knownCharacters
          })
        });

        if (!response.ok) {
          const data = parseConvertResponse(await response.text());
          const detailText = data.detail ? `\n${data.detail}` : "";
          setConvertError(`第 ${batch.index} 批生成失败：${data.error ?? "转换失败。"}${detailText}`);
          return;
        }

        const completedYaml = yamlParts.join("\n---\n");
        const streamedBatchYaml = await readStreamedYaml(response, (nextText) => {
          setEditableDocument(null);
          setYamlText(completedYaml ? `${completedYaml}\n---\n${nextText}` : nextText);
        });
        const validation = parseScreenplayYaml(streamedBatchYaml);

        if (!validation.ok) {
          setConvertError(`第 ${batch.index} 批生成的 YAML 未通过校验：\n${validation.errors.join("\n")}`);
          return;
        }

        const batchDocument = remapDocumentChapterIds(validation.data, batch.chapters);
        const batchYaml = stringifyScreenplayYaml(batchDocument);

        yamlParts.push(batchYaml);
        setYamlText(yamlParts.join("\n---\n"));
        setPreviewDocumentIndex(yamlParts.length - 1);
        setEditableDocument(batchDocument);
        context = buildContextFromDocument(batchDocument);
      }

      setBatchStatus(`已完成 ${batches.length} 个批次。分场预览显示最后一批，YAML 编辑器保留全部批次。`);
    } catch (error) {
      if (isAbortError(error)) {
        setYamlText(yamlParts.join("\n---\n"));
        setBatchStatus("已停止分批生成。已完成的批次会保留，当前未完成批次会丢弃；如已有完整批次，可点击继续生成新增章节接着处理剩余章节。");
        return;
      }
      setConvertError(error instanceof Error ? error.message : "分批转换请求失败。");
    } finally {
      finishGenerationRequest(controller);
      setIsConverting(false);
    }
  }

  async function copyYaml() {
    await navigator.clipboard.writeText(yamlText);
    setCopyLabel("已复制");
    window.setTimeout(() => setCopyLabel("复制 YAML"), 1600);
  }

  async function continueFromExistingYaml() {
    const baseDocument = previewDocument ?? editableDocument;
    const coveredChapterIds = getCoveredChapterIdsFromYaml(yamlText);
    const remainingChapters = chapters.filter((chapter) => !coveredChapterIds.has(chapter.id));

    if (!baseDocument || !yamlText.trim()) {
      setConvertError("请先生成或粘贴已有 YAML，再继续生成新增章节。");
      return;
    }

    if (remainingChapters.length === 0) {
      setBatchStatus("当前 YAML 已覆盖识别到的章节，没有发现新增章节。");
      return;
    }

    const controller = startGenerationRequest();
    setIsConverting(true);
    setConvertError("");
    setBatchStatus(`正在继续生成 ${remainingChapters.length} 个新增章节，并保留已有 YAML。`);

    try {
      const response = await fetch("/api/convert/stream", {
        method: "POST",
        headers: {
          "Content-Type": "application/json"
        },
        signal: controller.signal,
        body: JSON.stringify({
          text: formatBatchText(remainingChapters),
          ...buildContextFromDocument(baseDocument)
        })
      });

      if (!response.ok) {
        const data = parseConvertResponse(await response.text());
        const detailText = data.detail ? `\n${data.detail}` : "";
        setConvertError(`${data.error ?? "继续生成失败。"}${detailText}`);
        return;
      }

      const baseYaml = yamlText.trim();
      const nextYaml = await readStreamedYaml(response, (nextText) => {
        setEditableDocument(null);
        setYamlText(`${baseYaml}\n---\n${nextText}`);
      });
      const validation = parseScreenplayYaml(nextYaml);

      if (!validation.ok) {
        setConvertError(`新增章节生成的 YAML 未通过校验：\n${validation.errors.join("\n")}`);
        return;
      }

      const nextDocument = remapDocumentChapterIds(validation.data, remainingChapters);
      const nextDocumentYaml = stringifyScreenplayYaml(nextDocument);

      setYamlText(`${baseYaml}\n---\n${nextDocumentYaml.trim()}`);
      setPreviewDocumentIndex(getYamlDocuments(`${baseYaml}\n---\n${nextDocumentYaml.trim()}`).length - 1);
      setEditableDocument(nextDocument);
      setBatchStatus("新增章节已追加到 YAML 编辑器末尾。分场预览显示最新追加部分。");
    } catch (error) {
      if (isAbortError(error)) {
        setYamlText(yamlText);
        setBatchStatus("已停止继续生成。已有 YAML 会保留，当前未完成的新增章节结果会丢弃。");
        return;
      }
      setConvertError(error instanceof Error ? error.message : "继续生成请求失败。");
    } finally {
      finishGenerationRequest(controller);
      setIsConverting(false);
    }
  }

  function updateYamlFromPreview(document: ScreenplayDocument) {
    setEditableDocument(document);
    setYamlText((currentYaml) => replacePreviewYaml(currentYaml, stringifyScreenplayYaml(document), previewDocumentIndex));
  }

  async function refineText(input: {
    key: string;
    task: RefinementTask;
    text: string;
    sceneSummary?: string;
    characterName?: string;
    apply: (text: string) => void;
  }) {
    setRefiningKey(input.key);
    setRefinementError("");
    setRefinementStatus(
      input.task === "tighten_summary" ? "正在优化摘要..." : input.task === "polish_dialogue" ? "正在润色对白..." : "正在扩写细节..."
    );

    try {
      const response = await fetch("/api/refine", {
        method: "POST",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          task: input.task,
          text: input.text,
          sceneSummary: input.sceneSummary,
          characterName: input.characterName
        })
      });
      const data = parseRefinementResponse(await response.text());

      if (!response.ok || !data.text) {
        const detailText = data.detail ? `\n${data.detail}` : "";
        setRefinementError(`${data.error ?? "AI 润色失败。"}${detailText}`);
        setRefinementStatus("");
        return;
      }

      const nextText = input.task === "expand_action" ? `${input.text.trim()}\n${data.text.trim()}` : data.text;
      input.apply(nextText);
      setRefinementStatus(
        data.text.trim() === input.text.trim()
          ? "AI 返回内容与原文接近，已保留当前文本。"
          : input.task === "tighten_summary"
            ? "摘要已优化，并同步到 YAML。"
            : input.task === "polish_dialogue"
              ? "对白已润色，并同步到 YAML。"
              : "扩写内容已追加，并同步到 YAML。"
      );
    } catch (error) {
      setRefinementError(error instanceof Error ? error.message : "AI 润色请求失败。");
      setRefinementStatus("");
    } finally {
      setRefiningKey("");
    }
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
            面向小说作者的剧本改编辅助工具，支持单章草稿、3 章以上完整文本和后续新增章节转换为可编辑的 YAML 剧本初稿。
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
              上传并替换
              <input
                accept=".txt,text/plain"
                type="file"
                onChange={(event) => {
                  void handleFile(event.target.files?.[0] ?? null, "replace");
                  event.currentTarget.value = "";
                }}
              />
            </label>
            <label className="secondary-file-button">
              上传并追加
              <input
                accept=".txt,text/plain"
                type="file"
                onChange={(event) => {
                  void handleFile(event.target.files?.[0] ?? null, "append");
                  event.currentTarget.value = "";
                }}
              />
            </label>
            <button className="secondary-button" type="button" onClick={() => setText(SAMPLE_TEXT)}>
              使用示例
            </button>
            <button className="primary-button" type="button" onClick={convertToYamlStreaming} disabled={Boolean(validationMessage) || isConverting}>
              {isConverting ? "生成中..." : "生成剧本 YAML"}
            </button>
            {isConverting ? (
              <button className="danger-button" type="button" onClick={stopGeneration}>
                停止生成
              </button>
            ) : null}
            <button
              className="secondary-button"
              type="button"
              onClick={convertBatchToYaml}
              disabled={Boolean(validationMessage) || isConverting}
            >
              长文本分批生成
            </button>
            <button className="secondary-button" type="button" onClick={continueFromExistingYaml} disabled={isConverting || !yamlText}>
              继续生成新增章节
            </button>
          </div>
          <p className="helper-text">
            1 章也可以直接生成剧本 YAML；章节很多时使用“长文本分批生成”。如果单章超过约 {MAX_BATCH_CHARS.toLocaleString()} 字，建议先拆成小节再生成。
          </p>

          <div
            className={isDraggingTextFile ? "drop-zone active" : "drop-zone"}
            onDragEnter={(event) => {
              event.preventDefault();
              setIsDraggingTextFile(true);
            }}
            onDragLeave={(event) => {
              event.preventDefault();
              setIsDraggingTextFile(false);
            }}
            onDragOver={(event) => event.preventDefault()}
            onDrop={handleTextDrop}
          >
            <textarea
              aria-label="小说文本"
              value={text}
              onChange={(event) => setText(event.target.value)}
              placeholder="请粘贴小说文本，也可以把 .txt 文件拖到这里追加。章节标题可使用：第一章、第1章、Chapter 1、1. 标题"
              rows={15}
            />
            {isDraggingTextFile ? <div className="drop-hint">松开以追加 TXT 小说文本</div> : null}
          </div>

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
          {oversizedChapters.length > 0 ? (
            <p className="message warning">
              检测到单章超过约 {MAX_BATCH_CHARS.toLocaleString()} 字：{oversizedChapters.map((chapter) => chapter.title).join("、")}。长文本分批只能按章节切分，建议先把这些章节拆成更小的小节。
            </p>
          ) : null}
          {batchStatus ? <p className="message info">{batchStatus}</p> : null}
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
            onChange={(event) => {
              setEditableDocument(null);
              setYamlText(event.target.value);
            }}
            placeholder="生成后的 YAML 会出现在这里，也可以手动粘贴符合 Schema 的 YAML 进行预览。"
            rows={20}
          />
          {!isConverting && yamlErrors.length > 0 ? <p className="message error whitespace">{yamlErrors.join("\n")}</p> : null}
        </div>

        <div className="panel output-panel">
          <h2>分场预览</h2>
          <p className="helper-text">
            “AI优化摘要”和“AI润色对白”会替换当前字段；“AI扩写追加”会保留原文，并把扩写内容追加在后面。
          </p>
          {refinementStatus ? <p className="message info">{refinementStatus}</p> : null}
          {yamlDocuments.length > 1 ? (
            <div className="preview-switcher" aria-label="选择预览批次">
              {yamlDocuments.map((_, index) => (
                <button
                  className={index === previewDocumentIndex ? "secondary-button active" : "secondary-button"}
                  key={`preview-doc-${index}`}
                  type="button"
                  onClick={() => {
                    setEditableDocument(null);
                    setPreviewDocumentIndex(index);
                  }}
                >
                  第 {index + 1} 批
                </button>
              ))}
            </div>
          ) : null}
          {refinementError ? <p className="message error whitespace">{refinementError}</p> : null}
          <ScreenplayPreview
            document={visibleDocument}
            onDocumentChange={updateYamlFromPreview}
            onRefineText={refineText}
            refiningKey={refiningKey}
          />
        </div>
      </section>
    </main>
  );
}

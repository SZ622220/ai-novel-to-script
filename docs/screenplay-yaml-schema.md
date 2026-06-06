# 剧本 YAML Schema 说明

本文档定义 AI 小说转剧本工具输出的 YAML Schema。该 Schema 面向“可编辑的剧本初稿”，重点是让作者快速获得结构清晰、可验证、可继续打磨的改编基础。

## 顶层结构

```yaml
schema_version: "1.0"
title: "作品标题"
source:
  type: "novel"
  chapter_count: 3
  chapters:
    - id: "chapter-1"
      title: "第一章"
logline: "一句话故事梗概"
characters:
  - id: "char-001"
    name: "人物名"
    role: "protagonist"
    description: "人物简介"
screenplay:
  acts:
    - id: "act-1"
      title: "第一幕"
      purpose: "建立人物与冲突"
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
            - type: "voiceover"
              character: "char-001"
              text: "旁白"
notes:
  adaptation_strategy: "改编策略说明"
  unresolved_items:
    - "需要作者后续打磨的问题"
```

## 字段定义

- `schema_version`：Schema 版本，当前固定为 `"1.0"`，方便未来升级。
- `title`：剧本标题，可来自小说标题，也可由 AI 根据文本概括。
- `source`：原小说来源信息。
- `source.type`：当前固定为 `"novel"`。
- `source.chapter_count`：输入章节数量，必须大于等于 1。作品验收可使用 3 章以上样例，实际创作也支持单章草稿和新增章节续写。
- `source.chapters`：输入章节列表，保留 `id` 和标题，方便追踪场景来源。
- `logline`：一句话故事梗概，用于快速判断改编方向。
- `characters`：人物表，使用稳定 `id` 供场景和对白引用。
- `screenplay.acts`：幕结构，每一幕包含戏剧功能说明与若干场景。
- `scenes`：分场列表，是作者后续编辑的主要单元。
- `scene.source_chapter_ids`：该场景改编自哪些原小说章节。
- `heading`：场景头信息，包含地点、时间和内外景。
- `beats`：场景内的动作、对白、旁白和转场节拍。
- `notes`：AI 对改编策略和未决问题的说明。

## 校验规则

- `source.chapter_count` 必须大于等于 1。
- `characters[].id`、`acts[].id`、`scenes[].id` 必须唯一。
- `scene.source_chapter_ids` 必须引用 `source.chapters[].id`。
- `beats[].type` 仅允许 `action`、`dialogue`、`voiceover`、`transition`。
- `dialogue` 和 `voiceover` 类型必须包含 `character`。
- `heading.time` 仅允许 `DAY`、`NIGHT`、`DAWN`、`DUSK`、`UNKNOWN`。
- `heading.interior` 必须是布尔值。

## 设计原因

### 使用 YAML

YAML 对中文长文本更友好，可读性高，作者可以直接编辑。相比纯 JSON，YAML 在对白、动作和说明文本较多时更接近创作工具的阅读方式。

### 保留来源章节

小说改编常常需要反复回看原文。`source_chapter_ids` 让每个场景都能追踪到原章节，方便作者判断是否删减过度、是否遗漏关键情节，也方便后续加入“按章节回溯”的功能。

### 使用稳定 ID

人物、幕和场景都使用稳定 ID，而不是只靠名称。这样能避免人物改名或场景标题调整后引用失效，也方便未来扩展导出、批注、版本比较等功能。

### 将场景拆成 beats

剧本初稿需要能被继续打磨。将场景拆成 `action`、`dialogue`、`voiceover`、`transition`，可以让作者快速定位“动作太少”“对白太长”“旁白需要删减”等问题。

### 限制枚举字段

`heading.time` 和 `beats[].type` 使用有限枚举，能降低 AI 输出漂移，让前端预览、校验和未来导出格式更稳定。`heading.interior` 使用布尔值，是为了避免“内景”“室内”“INT”等自由文本混用。

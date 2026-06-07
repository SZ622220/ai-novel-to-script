# AI 小说转剧本工具

这是一个面向小说作者的 AI 辅助剧本创作工具。项目目标是将 3 个章节以上的小说文本转换为结构化 YAML 剧本初稿，让作者可以快速获得可编辑、可继续打磨的剧本基础。

## Demo 视频

演示视频：[Bilibili - AI 小说转剧本工具 Demo](https://www.bilibili.com/video/BV1KnEt6MEyv/?share_source=copy_web&vd_source=1bedc4c6d85bded807162cbe1dc922d0)

## 当前功能

- 支持粘贴小说文本。
- 支持上传 `.txt` 文件并读取内容。
- 自动识别章节标题并展示章节预览。
- 支持 1 章以上小说文本生成剧本；3 章以上样例用于满足作品验收和完整演示。
- 提供剧本 YAML Schema 文档和 TypeScript 类型定义。
- 提供 `/api/convert` 服务端接口。
- 支持通过 OpenAI 或 DeepSeek API 生成 YAML 剧本初稿。
- 解析模型返回的 YAML，并按剧本 Schema 校验结构。
- 校验失败时返回错误原因、原始 YAML 和可重试提示。
- 支持在页面中编辑生成后的 YAML。
- 根据 YAML 内容同步展示分场预览，并支持在预览中表单化编辑场景和台词。
- 支持对单个场景摘要或台词进行 AI 局部润色，避免重新生成整份剧本。
- 支持在已有 YAML 基础上继续生成新增章节，减少追加章节时从头生成的成本。
- 在界面中说明普通生成、长文本分批生成和新增章节续写的使用场景。
- 支持复制 YAML 和下载 `screenplay.yaml`。
- 支持将长篇小说按章节分批生成，降低超上下文和超时风险。
- 长文本分批会同时参考章节数量和单批字符量，避免单个批次过长。
- 分批生成后的分场预览支持切换批次，方便回到前面批次继续润色。
- 如果单章本身过长，界面会提示先拆成更小章节；长文本分批不承诺自动处理超长单章。
- 长文本分批同样使用流式输出，避免慢模型必须等完整 JSON 响应才显示结果。
- 生成过程中支持停止生成，已生成的 YAML 会保留在编辑器中。
- 默认生成 YAML 时使用流式输出，模型内容会实时写入编辑器，减少长时间等待的不确定感。
- 提供单元测试和 3 章节小说演示样例。

## 第三方依赖与框架

本项目使用的第三方库、框架和工具包括：

- Next.js：用于全栈 Web 应用、页面路由和服务端 API。
- React：用于构建前端交互界面。
- TypeScript：用于类型约束和开发维护。
- YAML：用于解析模型返回的 YAML 剧本内容。
- Vitest：用于章节拆分和 Schema 校验单元测试。
- Node.js / npm：用于本地运行、依赖安装和脚本执行。
- OpenAI Responses API：用于可选的剧本生成模型调用。
- DeepSeek Chat Completions API：用于可选的剧本生成模型调用。

依赖版本以 `package.json` 和 `package-lock.json` 为准。

## 原创功能部分

本项目原创实现包括：

- 项目页面的信息架构设计。
- 小说输入、TXT 上传和章节预览的交互界面。
- 中文章节标题、英文 Chapter 标题和数字标题的拆分逻辑。
- 1 章以上输入校验与错误提示。
- 剧本 YAML Schema 的字段设计、校验规则和设计原因说明。
- 剧本、幕、场景、人物和节拍的 TypeScript 类型定义。
- AI 供应商配置读取、OpenAI / DeepSeek 调用封装。
- 面向小说转剧本任务的中文提示词模板。
- `/api/convert` 请求解析、章节校验和 AI 调用流程。
- YAML 解析、剧本 Schema 校验和可重试错误响应。
- YAML 编辑器、复制、下载和分场预览交互。
- 分场预览的可视化编辑，以及编辑结果反向同步到 YAML。
- 局部 AI 润色流程，用于优化场景摘要、对白和动作细节。
- 编辑容错、AI 扩写追加原文，以及新增章节续写流程。
- 面向作者的按钮使用说明，提示什么时候使用长文本分批生成。
- 长文本分批生成流程，以及批次间前情提要和人物上下文传递。
- 生成请求取消控制，以及更清晰的上游 API 非 JSON 响应错误提示。
- 分批生成使用流式接口，并只把完整通过校验的批次作为可继续上下文。
- 多批次 YAML 的预览切换与指定批次反向同步编辑。
- AI 流式响应路由，并作为默认生成体验写入 YAML 编辑器。
- 章节拆分和 Schema 校验测试用例。
- 3 章节小说演示样例。

本项目没有复用历史项目代码片段。

## YAML Schema

剧本 YAML Schema 文档见 [docs/screenplay-yaml-schema.md](docs/screenplay-yaml-schema.md)。

## 本地运行

安装依赖：

```bash
npm install
```

创建 `.env.local`。

使用 OpenAI：

```env
AI_PROVIDER=openai
OPENAI_API_KEY=your_openai_api_key_here
OPENAI_MODEL=gpt-4.1-mini
```

使用 DeepSeek：

```env
AI_PROVIDER=deepseek
DEEPSEEK_API_KEY=your_deepseek_api_key_here
DEEPSEEK_MODEL=deepseek-chat
```

如果使用响应较慢的模型，可以增加 AI 请求超时时间，单位为毫秒：

```env
AI_TIMEOUT_MS=180000
```

启动开发服务器：

```bash
npm run dev
```

浏览器打开：

```text
http://localhost:3000
```

## 演示样例

示例小说文件：

```text
samples/novel-three-chapters.txt
```

可以将该文件内容粘贴到页面中，或上传该 TXT 文件进行演示。

## 测试与构建

类型检查：

```bash
npm run lint
```

单元测试：

```bash
npm run test
```

生产构建：

```bash
npm run build
```

依赖安全检查：

```bash
npm audit
```

## 验收方式

- 打开页面后可看到小说输入区、章节预览、YAML 编辑器和分场预览。
- 上传或粘贴 `samples/novel-three-chapters.txt` 后，页面应识别出 3 个章节。
- 配置 OpenAI 或 DeepSeek API Key 后，点击“生成剧本 YAML”可以请求 `/api/convert`。
- 输入较多章节时，可以点击“长文本分批生成”，系统会按章节批次逐步调用 AI。
- 生成中点击“停止生成”可以取消当前请求，保留已经写入的 YAML。
- 分批生成中停止时，会保留已完成批次；当前未完成的半截 YAML 不会作为可续写上下文。
- 分批生成后可在分场预览中切换“第 1 批”“第 2 批”等批次，并分别编辑或 AI 润色。
- 点击“生成剧本 YAML”时，YAML 编辑器会随着模型输出逐步更新。
- 模型返回合法 YAML 时，页面会显示可编辑 YAML 和分场预览。
- 在分场预览中修改地点、时间、摘要或台词后，YAML 编辑器内容会同步更新。
- 在分场预览中点击“AI优化摘要”“AI润色对白”或“AI扩写追加”，返回内容会写回当前字段并同步 YAML。
- AI 扩写细节会追加在原文后方，避免覆盖作者已有内容。
- 已有 YAML 后继续粘贴新增章节时，可以点击“继续生成新增章节”追加新的 YAML 文档。
- 模型返回非法 YAML 时，接口会返回校验错误和可重试提示。

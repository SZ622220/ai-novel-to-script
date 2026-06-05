# AI 小说转剧本工具

这是一个面向小说作者的 AI 辅助剧本创作工具。项目目标是将 3 个章节以上的小说文本转换为结构化 YAML 剧本初稿，让作者可以快速获得可编辑、可继续打磨的剧本基础。

当前已完成项目初始化、基础页面布局、小说输入、TXT 上传、章节拆分、3 章校验、剧本 YAML Schema 文档、TypeScript 类型定义、AI 转换接口、提示词模板、YAML 解析校验、可重试错误提示、YAML 编辑器、分场预览、复制和下载功能。后续会继续补充测试和演示样例。

## 当前功能

- 初始化 Next.js + TypeScript 项目。
- 搭建基础页面布局。
- 支持粘贴小说文本。
- 支持上传 `.txt` 文件并读取内容。
- 自动识别章节标题并展示章节预览。
- 校验小说文本至少包含 3 个有效章节。
- 新增剧本 YAML Schema 文档。
- 新增剧本结构 TypeScript 类型定义。
- 新增 `/api/convert` 服务端接口。
- 支持通过 OpenAI 或 DeepSeek API 生成 YAML 剧本初稿。
- 新增小说转剧本中文提示词模板。
- 解析模型返回的 YAML，并按剧本 Schema 校验结构。
- 校验失败时返回错误原因、原始 YAML 和可重试提示。
- 支持在页面中编辑生成后的 YAML。
- 根据 YAML 内容同步展示分场预览。
- 支持复制 YAML 和下载 `screenplay.yaml`。
- 补充项目运行说明、第三方依赖和原创功能说明。

## 第三方依赖与框架

本项目当前使用的第三方库、框架和工具包括：

- Next.js：用于全栈 Web 应用、页面路由和后续服务端 API。
- React：用于构建前端交互界面。
- TypeScript：用于类型约束和开发维护。
- Node.js / npm：用于本地运行、依赖安装和脚本执行。
- OpenAI Responses API：用于可选的剧本生成模型调用。
- DeepSeek Chat Completions API：用于可选的剧本生成模型调用。
- YAML：用于解析模型返回的 YAML 剧本内容。

当前还没有接入测试框架；后续会在独立 PR 中加入，并在 README 中继续补充说明。

## 原创功能部分

当前 PR 的原创实现包括：

- 项目页面的信息架构设计。
- 小说输入、TXT 上传和章节预览的交互界面。
- 中文章节标题、英文 Chapter 标题和数字标题的拆分逻辑。
- 3 章以上输入校验与错误提示。
- 面向后续剧本转换流程的页面结构预留。
- 剧本 YAML Schema 的字段设计、校验规则和设计原因说明。
- 剧本、幕、场景、人物和节拍的 TypeScript 类型定义。
- AI 供应商配置读取、OpenAI / DeepSeek 调用封装。
- 面向小说转剧本任务的中文提示词模板。
- `/api/convert` 请求解析、章节校验和 AI 调用流程。
- YAML 解析、剧本 Schema 校验和可重试错误响应。
- YAML 编辑器、复制、下载和分场预览交互。
- README 中的项目说明、运行方式和开发阶段说明。

后续原创功能会继续拆分实现，包括测试补充、演示样例和文档完善。

## YAML Schema

剧本 YAML Schema 文档见 [docs/screenplay-yaml-schema.md](docs/screenplay-yaml-schema.md)。

## 本地运行

安装依赖：

```bash
npm install
```

启动开发服务器：

```bash
npm run dev
```

浏览器打开：

```text
http://localhost:3000
```

配置 AI API：

```env
AI_PROVIDER=openai
OPENAI_API_KEY=your_openai_api_key_here
OPENAI_MODEL=gpt-4.1-mini
```

也可以切换为 DeepSeek：

```env
AI_PROVIDER=deepseek
DEEPSEEK_API_KEY=your_deepseek_api_key_here
DEEPSEEK_MODEL=deepseek-chat
```

类型检查：

```bash
npm run lint
```

生产构建：

```bash
npm run build
```

## 后续开发计划

- PR 7：补充测试、演示样例、README 完整依赖与使用说明。

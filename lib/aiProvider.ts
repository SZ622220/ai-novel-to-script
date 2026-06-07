import type { Chapter } from "./chapters";
import { buildConversionPrompt } from "./prompt";

type ProviderName = "openai" | "deepseek";

type ProviderConfig = {
  name: ProviderName;
  model: string;
  apiKey: string;
};

type OpenAIResponsesPayload = {
  output_text?: string;
  output?: Array<{
    content?: Array<{
      text?: string;
    }>;
  }>;
};

type ChatCompletionPayload = {
  choices?: Array<{
    message?: {
      content?: string;
    };
    delta?: {
      content?: string;
    };
  }>;
};

const DEFAULT_AI_TIMEOUT_MS = 180000;

export type GenerationResult =
  | {
      ok: true;
      provider: ProviderName;
      model: string;
      yaml: string;
    }
  | {
      ok: false;
      status: number;
      error: string;
      detail?: string;
    };

export type GenerationContext = {
  previousSummary?: string;
  knownCharacters?: string;
};

export type StreamGenerationResult =
  | {
      ok: true;
      provider: ProviderName;
      model: string;
      stream: ReadableStream<Uint8Array>;
    }
  | {
      ok: false;
      status: number;
      error: string;
      detail?: string;
    };

export type RefinementResult =
  | {
      ok: true;
      provider: ProviderName;
      model: string;
      text: string;
    }
  | {
      ok: false;
      status: number;
      error: string;
      detail?: string;
    };

function getProviderConfig(): ProviderConfig | { error: string } {
  const provider = (process.env.AI_PROVIDER ?? "openai").toLowerCase();

  if (provider === "deepseek") {
    const apiKey = process.env.DEEPSEEK_API_KEY;
    if (!apiKey) {
      return {
        error: "未配置 DEEPSEEK_API_KEY。请在 .env.local 中添加 DeepSeek 密钥后重启开发服务器。"
      };
    }

    return {
      name: "deepseek",
      apiKey,
      model: process.env.DEEPSEEK_MODEL ?? "deepseek-chat"
    };
  }

  if (provider !== "openai") {
    return {
      error: 'AI_PROVIDER 仅支持 "openai" 或 "deepseek"。'
    };
  }

  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) {
    return {
      error: "未配置 OPENAI_API_KEY。请在 .env.local 中添加 OpenAI 密钥后重启开发服务器。"
    };
  }

  return {
    name: "openai",
    apiKey,
    model: process.env.OPENAI_MODEL ?? "gpt-4.1-mini"
  };
}

function extractOpenAIText(payload: OpenAIResponsesPayload) {
  if (typeof payload.output_text === "string") {
    return payload.output_text;
  }

  return (
    payload.output
      ?.flatMap((item) => item.content ?? [])
      .map((content) => content.text)
      .filter((text): text is string => typeof text === "string")
      .join("\n") ?? ""
  );
}

function extractChatCompletionText(payload: ChatCompletionPayload) {
  return payload.choices?.[0]?.message?.content ?? "";
}

function getAiTimeoutMs() {
  const value = Number(process.env.AI_TIMEOUT_MS);
  return Number.isFinite(value) && value > 0 ? value : DEFAULT_AI_TIMEOUT_MS;
}

async function readResponseText(response: Response) {
  try {
    return await response.text();
  } catch {
    return "";
  }
}

function parseJson<T>(text: string): T | null {
  try {
    return JSON.parse(text) as T;
  } catch {
    return null;
  }
}

function describeInvalidJsonResponse(text: string) {
  const trimmed = text.trim();

  if (!trimmed) {
    return "API 返回内容为空，常见原因是上游连接中断、请求超时或单批文本过长。请使用长文本分批生成，或减少单批章节内容。";
  }

  const preview = trimmed.slice(0, 900);
  const looksLikeHtml = /^<!doctype html|^<html|<\/html>/i.test(trimmed);
  const reason = looksLikeHtml ? "API 返回了 HTML 错误页，而不是 JSON。" : "API 返回内容不是合法 JSON。";

  return `${reason}\n响应片段：${preview}`;
}

async function fetchWithTimeout(url: string, init: RequestInit) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), getAiTimeoutMs());

  try {
    return await fetch(url, {
      ...init,
      signal: controller.signal
    });
  } finally {
    clearTimeout(timeout);
  }
}

function extractStreamText(payload: OpenAIResponsesPayload & ChatCompletionPayload & { delta?: string }) {
  if (typeof payload.delta === "string") {
    return payload.delta;
  }

  const chatDelta = payload.choices?.[0]?.delta?.content;
  if (typeof chatDelta === "string") {
    return chatDelta;
  }

  return extractOpenAIText(payload) || extractChatCompletionText(payload);
}

function buildRefinementPrompt(input: {
  task: "polish_dialogue" | "expand_action" | "tighten_summary";
  text: string;
  sceneSummary?: string;
  characterName?: string;
}) {
  const taskText = {
    polish_dialogue: "润色对白，让语言更自然、有角色感，但不要改变事实信息。",
    expand_action: "扩写动作和场面细节，让画面更适合剧本，但不要加入新的关键情节。",
    tighten_summary: "优化本场摘要，让它更清晰、简洁、适合作为剧本场景说明。"
  }[input.task];

  return `你是中文剧本改编助手。请只返回改写后的纯文本，不要解释，不要使用 Markdown，不要输出 YAML。即使原文已经可用，也请给出不同措辞的改写版本，让作者能明显看到变化。

任务：${taskText}
${input.characterName ? `人物：${input.characterName}\n` : ""}${input.sceneSummary ? `场景摘要：${input.sceneSummary}\n` : ""}
原文：
${input.text}`;
}

function createTextStreamFromSse(response: Response) {
  const encoder = new TextEncoder();
  const decoder = new TextDecoder();
  let pending = "";

  return new ReadableStream<Uint8Array>({
    async start(controller) {
      const reader = response.body?.getReader();

      if (!reader) {
        controller.close();
        return;
      }

      try {
        while (true) {
          const { done, value } = await reader.read();
          if (done) {
            break;
          }

          pending += decoder.decode(value, { stream: true });
          const lines = pending.split(/\r?\n/);
          pending = lines.pop() ?? "";

          for (const line of lines) {
            const trimmed = line.trim();
            if (!trimmed.startsWith("data:")) {
              continue;
            }

            const data = trimmed.slice(5).trim();
            if (!data || data === "[DONE]") {
              continue;
            }

            const payload = parseJson<OpenAIResponsesPayload & ChatCompletionPayload & { delta?: string }>(data);
            const text = payload ? extractStreamText(payload) : "";
            if (text) {
              controller.enqueue(encoder.encode(text));
            }
          }
        }
      } catch (error) {
        controller.error(error);
        return;
      }

      controller.close();
    }
  });
}

export async function generateScreenplayYaml(
  chapters: Chapter[],
  context?: GenerationContext
): Promise<GenerationResult> {
  const config = getProviderConfig();

  if ("error" in config) {
    return {
      ok: false,
      status: 500,
      error: config.error
    };
  }

  const prompt = buildConversionPrompt(chapters, context);

  if (config.name === "deepseek") {
    let response: Response;
    try {
      response = await fetchWithTimeout("https://api.deepseek.com/chat/completions", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${config.apiKey}`,
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          model: config.model,
          messages: [{ role: "user", content: prompt }],
          temperature: 0.4
        })
      });
    } catch (error) {
      return {
        ok: false,
        status: 504,
        error: "DeepSeek API 请求超时或连接中断，请重试或缩短输入文本。",
        detail: error instanceof Error ? error.message : String(error)
      };
    }

    const responseText = await readResponseText(response);

    if (!response.ok) {
      return {
        ok: false,
        status: 502,
        error: "DeepSeek API 调用失败。",
        detail: responseText
      };
    }

    const payload = parseJson<ChatCompletionPayload>(responseText);
    if (!payload) {
      return {
        ok: false,
        status: 502,
        error: "DeepSeek API 返回了无法解析的响应，请重试。",
        detail: describeInvalidJsonResponse(responseText)
      };
    }

    return {
      ok: true,
      provider: config.name,
      model: config.model,
      yaml: extractChatCompletionText(payload).trim()
    };
  }

  let response: Response;
  try {
    response = await fetchWithTimeout("https://api.openai.com/v1/responses", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${config.apiKey}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        model: config.model,
        input: prompt,
        temperature: 0.4
      })
    });
  } catch (error) {
    return {
      ok: false,
      status: 504,
      error: "OpenAI API 请求超时或连接中断，请重试或缩短输入文本。",
      detail: error instanceof Error ? error.message : String(error)
    };
  }

  const responseText = await readResponseText(response);

  if (!response.ok) {
    return {
      ok: false,
      status: 502,
      error: "OpenAI API 调用失败。",
      detail: responseText
    };
  }

  const payload = parseJson<OpenAIResponsesPayload>(responseText);
  if (!payload) {
    return {
      ok: false,
      status: 502,
      error: "OpenAI API 返回了无法解析的响应，请重试。",
      detail: describeInvalidJsonResponse(responseText)
    };
  }

  return {
    ok: true,
    provider: config.name,
    model: config.model,
    yaml: extractOpenAIText(payload).trim()
  };
}

export async function streamScreenplayYaml(
  chapters: Chapter[],
  context?: GenerationContext
): Promise<StreamGenerationResult> {
  const config = getProviderConfig();

  if ("error" in config) {
    return {
      ok: false,
      status: 500,
      error: config.error
    };
  }

  const prompt = buildConversionPrompt(chapters, context);

  if (config.name === "deepseek") {
    let response: Response;
    try {
      response = await fetchWithTimeout("https://api.deepseek.com/chat/completions", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${config.apiKey}`,
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          model: config.model,
          messages: [{ role: "user", content: prompt }],
          temperature: 0.4,
          stream: true
        })
      });
    } catch (error) {
      return {
        ok: false,
        status: 504,
        error: "DeepSeek API 请求超时或连接中断，请重试或缩短输入文本。",
        detail: error instanceof Error ? error.message : String(error)
      };
    }

    if (!response.ok) {
      return {
        ok: false,
        status: 502,
        error: "DeepSeek API 调用失败。",
        detail: await readResponseText(response)
      };
    }

    return {
      ok: true,
      provider: config.name,
      model: config.model,
      stream: createTextStreamFromSse(response)
    };
  }

  let response: Response;
  try {
    response = await fetchWithTimeout("https://api.openai.com/v1/responses", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${config.apiKey}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        model: config.model,
        input: prompt,
        temperature: 0.4,
        stream: true
      })
    });
  } catch (error) {
    return {
      ok: false,
      status: 504,
      error: "OpenAI API 请求超时或连接中断，请重试或缩短输入文本。",
      detail: error instanceof Error ? error.message : String(error)
    };
  }

  if (!response.ok) {
    return {
      ok: false,
      status: 502,
      error: "OpenAI API 调用失败。",
      detail: await readResponseText(response)
    };
  }

  return {
    ok: true,
    provider: config.name,
    model: config.model,
    stream: createTextStreamFromSse(response)
  };
}

export async function refineScreenplayText(input: {
  task: "polish_dialogue" | "expand_action" | "tighten_summary";
  text: string;
  sceneSummary?: string;
  characterName?: string;
}): Promise<RefinementResult> {
  const config = getProviderConfig();

  if ("error" in config) {
    return {
      ok: false,
      status: 500,
      error: config.error
    };
  }

  const prompt = buildRefinementPrompt(input);

  if (config.name === "deepseek") {
    let response: Response;
    try {
      response = await fetchWithTimeout("https://api.deepseek.com/chat/completions", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${config.apiKey}`,
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          model: config.model,
          messages: [{ role: "user", content: prompt }],
          temperature: 0.5
        })
      });
    } catch (error) {
      return {
        ok: false,
        status: 504,
        error: "AI 润色请求超时或连接中断，请重试。",
        detail: error instanceof Error ? error.message : String(error)
      };
    }

    const responseText = await readResponseText(response);
    if (!response.ok) {
      return {
        ok: false,
        status: 502,
        error: "DeepSeek API 润色调用失败。",
        detail: responseText
      };
    }

    const payload = parseJson<ChatCompletionPayload>(responseText);
    if (!payload) {
      return {
        ok: false,
        status: 502,
        error: "DeepSeek API 返回了无法解析的润色响应，请重试。",
        detail: describeInvalidJsonResponse(responseText)
      };
    }

    return {
      ok: true,
      provider: config.name,
      model: config.model,
      text: extractChatCompletionText(payload).trim()
    };
  }

  let response: Response;
  try {
    response = await fetchWithTimeout("https://api.openai.com/v1/responses", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${config.apiKey}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        model: config.model,
        input: prompt,
        temperature: 0.5
      })
    });
  } catch (error) {
    return {
      ok: false,
      status: 504,
      error: "AI 润色请求超时或连接中断，请重试。",
      detail: error instanceof Error ? error.message : String(error)
    };
  }

  const responseText = await readResponseText(response);
  if (!response.ok) {
    return {
      ok: false,
      status: 502,
      error: "OpenAI API 润色调用失败。",
      detail: responseText
    };
  }

  const payload = parseJson<OpenAIResponsesPayload>(responseText);
  if (!payload) {
    return {
      ok: false,
      status: 502,
      error: "OpenAI API 返回了无法解析的润色响应，请重试。",
      detail: describeInvalidJsonResponse(responseText)
    };
  }

  return {
    ok: true,
    provider: config.name,
    model: config.model,
    text: extractOpenAIText(payload).trim()
  };
}

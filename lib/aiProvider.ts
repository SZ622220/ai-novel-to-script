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
  }>;
};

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

export async function generateScreenplayYaml(chapters: Chapter[]): Promise<GenerationResult> {
  const config = getProviderConfig();

  if ("error" in config) {
    return {
      ok: false,
      status: 500,
      error: config.error
    };
  }

  const prompt = buildConversionPrompt(chapters);

  if (config.name === "deepseek") {
    const response = await fetch("https://api.deepseek.com/chat/completions", {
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

    if (!response.ok) {
      return {
        ok: false,
        status: 502,
        error: "DeepSeek API 调用失败。",
        detail: await response.text()
      };
    }

    const payload = (await response.json()) as ChatCompletionPayload;
    return {
      ok: true,
      provider: config.name,
      model: config.model,
      yaml: extractChatCompletionText(payload).trim()
    };
  }

  const response = await fetch("https://api.openai.com/v1/responses", {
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

  if (!response.ok) {
    return {
      ok: false,
      status: 502,
      error: "OpenAI API 调用失败。",
      detail: await response.text()
    };
  }

  const payload = (await response.json()) as OpenAIResponsesPayload;
  return {
    ok: true,
    provider: config.name,
    model: config.model,
    yaml: extractOpenAIText(payload).trim()
  };
}

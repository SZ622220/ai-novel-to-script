import { NextResponse } from "next/server";
import { generateScreenplayYaml } from "@/lib/aiProvider";
import { getChapterValidationMessage, splitNovelIntoChapters } from "@/lib/chapters";
import { parseScreenplayYaml } from "@/lib/yaml";

type ConvertRequest = {
  text?: string;
  previousSummary?: string;
  knownCharacters?: string;
};

export async function POST(request: Request) {
  let body: ConvertRequest;

  try {
    body = (await request.json()) as ConvertRequest;
  } catch {
    return NextResponse.json({ error: "请求体必须是 JSON。" }, { status: 400 });
  }

  const text = body.text?.trim() ?? "";
  const chapters = splitNovelIntoChapters(text);
  const validationMessage = getChapterValidationMessage(chapters);

  if (validationMessage) {
    return NextResponse.json({ error: validationMessage, chapters }, { status: 400 });
  }

  const generation = await generateScreenplayYaml(chapters, {
    previousSummary: body.previousSummary,
    knownCharacters: body.knownCharacters
  });

  if (!generation.ok) {
    return NextResponse.json(
      {
        error: generation.error,
        detail: generation.detail
      },
      { status: generation.status }
    );
  }

  if (!generation.yaml) {
    return NextResponse.json({ error: "模型没有返回可用 YAML 文本，请重试。" }, { status: 502 });
  }

  const validation = parseScreenplayYaml(generation.yaml);
  if (!validation.ok) {
    return NextResponse.json(
      {
        error: "模型返回的 YAML 未通过 Schema 校验，请重试或缩短输入文本。",
        retryable: true,
        validationErrors: validation.errors,
        yaml: generation.yaml
      },
      { status: 422 }
    );
  }

  return NextResponse.json({
    yaml: generation.yaml,
    document: validation.data,
    provider: generation.provider,
    model: generation.model,
    chapters
  });
}

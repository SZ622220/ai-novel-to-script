import { NextResponse } from "next/server";
import { generateScreenplayYaml } from "@/lib/aiProvider";
import { getChapterValidationMessage, splitNovelIntoChapters } from "@/lib/chapters";

type ConvertRequest = {
  text?: string;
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

  const generation = await generateScreenplayYaml(chapters);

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

  return NextResponse.json({
    yaml: generation.yaml,
    provider: generation.provider,
    model: generation.model,
    chapters
  });
}

import { NextResponse } from "next/server";
import { streamScreenplayYaml } from "@/lib/aiProvider";
import { getChapterValidationMessage, splitNovelIntoChapters } from "@/lib/chapters";

type StreamConvertRequest = {
  text?: string;
  previousSummary?: string;
  knownCharacters?: string;
};

export async function POST(request: Request) {
  let body: StreamConvertRequest;

  try {
    body = (await request.json()) as StreamConvertRequest;
  } catch {
    return NextResponse.json({ error: "请求体必须是 JSON。" }, { status: 400 });
  }

  const text = body.text?.trim() ?? "";
  const chapters = splitNovelIntoChapters(text);
  const validationMessage = getChapterValidationMessage(chapters);

  if (validationMessage) {
    return NextResponse.json({ error: validationMessage, chapters }, { status: 400 });
  }

  const generation = await streamScreenplayYaml(chapters, {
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

  return new Response(generation.stream, {
    headers: {
      "Cache-Control": "no-cache, no-transform",
      "Content-Type": "text/yaml; charset=utf-8",
      "X-AI-Provider": generation.provider,
      "X-AI-Model": generation.model
    }
  });
}

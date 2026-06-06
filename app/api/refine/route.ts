import { NextResponse } from "next/server";
import { refineScreenplayText } from "@/lib/aiProvider";

const REFINEMENT_TASKS = ["polish_dialogue", "expand_action", "tighten_summary"] as const;

type RefinementTask = (typeof REFINEMENT_TASKS)[number];

type RefinementRequest = {
  task?: string;
  text?: string;
  sceneSummary?: string;
  characterName?: string;
};

function isRefinementTask(task: string): task is RefinementTask {
  return REFINEMENT_TASKS.includes(task as RefinementTask);
}

export async function POST(request: Request) {
  let body: RefinementRequest;

  try {
    body = (await request.json()) as RefinementRequest;
  } catch {
    return NextResponse.json({ error: "请求体必须是 JSON。" }, { status: 400 });
  }

  const text = body.text?.trim() ?? "";
  const task = body.task ?? "";

  if (!isRefinementTask(task)) {
    return NextResponse.json({ error: "润色任务类型无效。" }, { status: 400 });
  }

  if (!text) {
    return NextResponse.json({ error: "请先选择需要润色的文本。" }, { status: 400 });
  }

  if (text.length > 3000) {
    return NextResponse.json({ error: "单次润色文本不能超过 3000 字，请缩短后重试。" }, { status: 400 });
  }

  const refinement = await refineScreenplayText({
    task,
    text,
    sceneSummary: body.sceneSummary,
    characterName: body.characterName
  });

  if (!refinement.ok) {
    return NextResponse.json(
      {
        error: refinement.error,
        detail: refinement.detail
      },
      { status: refinement.status }
    );
  }

  return NextResponse.json({
    text: refinement.text,
    provider: refinement.provider,
    model: refinement.model
  });
}

import YAML from "yaml";
import type { ScreenplayDocument } from "./types";
import { normalizeScreenplayDocument } from "./normalize";
import { validateScreenplayDocument, type ValidationResult } from "./screenplaySchema";

export function parseScreenplayYaml(text: string): ValidationResult {
  try {
    return validateScreenplayDocument(normalizeScreenplayDocument(YAML.parse(text)));
  } catch (error) {
    return {
      ok: false,
      errors: [`YAML 解析失败：${error instanceof Error ? error.message : String(error)}`]
    };
  }
}

export function stringifyScreenplayYaml(document: ScreenplayDocument) {
  return YAML.stringify(document, {
    indent: 2,
    lineWidth: 0
  });
}

import { appendFileSync, readFileSync } from "node:fs";
import { violationsFile } from "../env.ts";

export function readViolations() {
  return readFileSync(violationsFile, "utf8").split("\n").filter(Boolean);
}

export function addViolation(text: string) {
  appendFileSync(violationsFile, `${text}\n`);
}

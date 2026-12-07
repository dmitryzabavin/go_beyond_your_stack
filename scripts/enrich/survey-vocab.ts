/**
 * Counts every technology and DevType value in the survey, so aliases
 * (stage 1) can be matched against the survey's exact vocabulary.
 * Output: data/curation/so-vocab.json (aggregate counts, ODbL).
 */
import { writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { SURVEY_SOURCE, ensureSurveyDownloaded, readSurvey } from "../lib/survey-csv.ts";

const OUT = fileURLToPath(new URL("../../data/curation/so-vocab.json", import.meta.url));

await ensureSurveyDownloaded();

let respondents = 0;
const devTypes = new Map<string, number>();
const tech = new Map<string, Map<string, number>>();
const bump = (m: Map<string, number>, k: string) => m.set(k, (m.get(k) ?? 0) + 1);

for await (const row of readSurvey()) {
  respondents++;
  row.devTypes.forEach((d) => bump(devTypes, d));
  for (const [col, values] of row.tech) {
    let counts = tech.get(col);
    if (!counts) tech.set(col, (counts = new Map()));
    values.forEach((v) => bump(counts, v));
  }
}

const sorted = (m: Map<string, number>) =>
  Object.fromEntries([...m].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])));

await writeFile(
  OUT,
  `${JSON.stringify(
    {
      source: SURVEY_SOURCE,
      respondents,
      devTypes: sorted(devTypes),
      columns: Object.fromEntries([...tech].map(([col, m]) => [col, sorted(m)])),
    },
    null,
    2,
  )}\n`,
);
console.log(`respondents: ${respondents}`);
for (const [col, m] of tech) console.log(`${col}: ${m.size} values`);
console.log(`DevType: ${devTypes.size} values -> ${OUT}`);

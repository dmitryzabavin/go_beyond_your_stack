/**
 * Streaming reader for the Stack Overflow Developer Survey CSV
 * (https://github.com/StackExchange/Survey, ODbL 1.0).
 */
import { createReadStream } from "node:fs";
import { access } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { parse } from "csv-parse";

export const SURVEY_YEAR = 2025;
export const SURVEY_URL = `https://github.com/StackExchange/Survey/raw/refs/heads/main/packages/archive/${SURVEY_YEAR}/results.csv`;
export const SURVEY_PATH = fileURLToPath(
  new URL(`../../data/raw/so-survey-${SURVEY_YEAR}.csv`, import.meta.url),
);
export const SURVEY_SOURCE = {
  id: `so-survey-${SURVEY_YEAR}`,
  name: `Stack Overflow Developer Survey ${SURVEY_YEAR}`,
  url: "https://survey.stackoverflow.co/",
  license: "ODbL 1.0 (contents: DbCL 1.0)",
} as const;

/** Columns that list technologies a respondent has worked with. */
const TECH_COLUMN = /HaveWorkedWith$/;
/** Tech columns that say nothing about skills (chat apps, office suites, AI model brands). */
const IGNORED_COLUMNS = new Set(["CommPlatformHaveWorkedWith", "AIModelsHaveWorkedWith"]);

export interface SurveyRow {
  devTypes: string[];
  /** column name -> technologies listed in it */
  tech: Map<string, string[]>;
}

const splitMulti = (v: string | undefined): string[] =>
  !v || v === "NA" ? [] : v.split(";").map((s) => s.trim()).filter(Boolean);

export async function ensureSurveyDownloaded(): Promise<void> {
  try {
    await access(SURVEY_PATH);
  } catch {
    throw new Error(
      `Survey CSV not found at ${SURVEY_PATH}.\nDownload it first:\n  curl -L -o data/raw/so-survey-${SURVEY_YEAR}.csv ${SURVEY_URL}`,
    );
  }
}

export async function* readSurvey(path = SURVEY_PATH): AsyncGenerator<SurveyRow> {
  const parser = createReadStream(path).pipe(parse({ columns: true, bom: true, relax_column_count: true }));
  let techColumns: string[] | undefined;
  for await (const record of parser as AsyncIterable<Record<string, string>>) {
    techColumns ??= Object.keys(record).filter((c) => TECH_COLUMN.test(c) && !IGNORED_COLUMNS.has(c));
    const tech = new Map<string, string[]>();
    for (const col of techColumns) tech.set(col, splitMulti(record[col]));
    yield { devTypes: splitMulti(record.DevType), tech };
  }
}

/**
 * Stage 2b: technology profiles of analyst/manager occupations from O*NET 31.0
 * ("Software Skills", only the per-occupation "In Demand" flag).
 * Output (CC BY 4.0, committed): data/curation/roles.onet.json
 */
import { access, readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { z } from "zod";
import { ROLES } from "../lib/roles-config.ts";

const ONET_DIR = fileURLToPath(new URL("../../data/raw/db_31_0_text/", import.meta.url));
const SKILLS_FILE = `${ONET_DIR}Software Skills.txt`;
const OCCUPATIONS_FILE = `${ONET_DIR}Occupation Data.txt`;
const dir = new URL("../../data/curation/", import.meta.url);
const path = (f: string) => fileURLToPath(new URL(f, dir));

export const ONET_SOURCE = {
  id: "onet-31.0",
  name: "O*NET 31.0 Database (Software Skills)",
  url: "https://www.onetcenter.org/database.html",
  license: "CC BY 4.0",
} as const;

const OnetMapSchema = z.object({ map: z.record(z.string(), z.array(z.number().int()).nullable()) });

async function readTsv(file: string): Promise<Record<string, string>[]> {
  try {
    await access(file);
  } catch {
    throw new Error(
      `${file} not found. Download and extract O*NET 31.0:\n` +
        "  curl -L -o data/raw/onet-31.zip https://www.onetcenter.org/dl_files/database/db_31_0_text.zip\n" +
        "  tar -xf data/raw/onet-31.zip -C data/raw   (Windows: tar.exe; Linux/macOS: unzip -d data/raw)",
    );
  }
  const [header, ...lines] = (await readFile(file, "utf8")).split(/\r?\n/).filter(Boolean);
  const cols = header!.split("\t");
  return lines.map((l) => Object.fromEntries(l.split("\t").map((v, i) => [cols[i], v])));
}

const onetMap = OnetMapSchema.parse(JSON.parse(await readFile(path("onet-map.json"), "utf8"))).map;
const skillsRows = await readTsv(SKILLS_FILE);
const titles = new Map((await readTsv(OCCUPATIONS_FILE)).map((r) => [r["O*NET-SOC Code"]!, r.Title!]));

const unmappedCounts = new Map<string, number>();
const roles = ROLES.filter((r) => r.onet?.length).map((role) => {
  const codes = role.onet!;
  for (const c of codes) if (!titles.has(c)) throw new Error(`unknown O*NET code ${c} for ${role.id}`);
  const inDemand = [
    ...new Set(
      skillsRows
        .filter((r) => codes.includes(r["O*NET-SOC Code"]!) && r["In Demand"] === "Y")
        .map((r) => r["Workplace Example"]!),
    ),
  ].sort();

  const skillIds = new Set<number>();
  const unmapped: string[] = [];
  for (const example of inDemand) {
    if (!(example in onetMap)) {
      throw new Error(`O*NET example "${example}" is not in onet-map.json; add it (null if no node fits)`);
    }
    const ids = onetMap[example];
    if (ids) ids.forEach((id) => skillIds.add(id));
    else {
      unmapped.push(example);
      unmappedCounts.set(example, (unmappedCounts.get(example) ?? 0) + 1);
    }
  }
  return {
    id: role.id,
    name: role.name,
    occupations: codes.map((c) => ({ code: c, title: titles.get(c) })),
    inDemand,
    skillIds: [...skillIds].sort((a, b) => a - b),
    unmapped,
  };
});

await writeFile(path("roles.onet.json"), `${JSON.stringify({ source: ONET_SOURCE, roles }, null, 2)}\n`);
for (const r of roles) {
  console.log(`${r.name} (${r.occupations.map((o) => o.title).join(" + ")}): ${r.skillIds.length} skills; unmapped: ${r.unmapped.join(", ") || "—"}`);
}
console.log(`\nunmapped across roles: ${[...unmappedCounts].map(([k, n]) => `${k} ×${n}`).join(", ")}`);

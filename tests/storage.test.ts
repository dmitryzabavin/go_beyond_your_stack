import { mkdtemp, readFile, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { JsonFileProfileRepository } from "../src/storage/profile-repository.ts";
import { profile } from "./domain/fixture.ts";

let dir: string | undefined;
afterEach(async () => {
  if (dir) await rm(dir, { recursive: true, force: true });
});

describe("JsonFileProfileRepository", () => {
  it("persists, reloads and deletes profiles", async () => {
    dir = await mkdtemp(join(tmpdir(), "gbys-"));
    const path = join(dir, "db.json");
    const repo = new JsonFileProfileRepository(path);
    expect(await repo.list()).toEqual([]);

    await repo.save(profile({ id: "a", name: "A" }));
    await repo.save(profile({ id: "b", name: "B" }));
    const reloaded = new JsonFileProfileRepository(path);
    expect((await reloaded.list()).map((p) => p.id).sort()).toEqual(["a", "b"]);

    expect(await reloaded.delete("a")).toBe(true);
    expect(await reloaded.delete("a")).toBe(false);
    expect(JSON.parse(await readFile(path, "utf8")).profiles).toHaveLength(1);
  });

  it("serializes concurrent writes and leaves no temp files", async () => {
    dir = await mkdtemp(join(tmpdir(), "gbys-"));
    const path = join(dir, "db.json");
    const repo = new JsonFileProfileRepository(path);
    await Promise.all(Array.from({ length: 20 }, (_, i) => repo.save(profile({ id: `p${i}`, name: `P${i}` }))));
    expect(JSON.parse(await readFile(path, "utf8")).profiles).toHaveLength(20);
    expect(await readdir(dir)).toEqual(["db.json"]);
  });

  it("returns copies, so callers cannot mutate stored state", async () => {
    dir = await mkdtemp(join(tmpdir(), "gbys-"));
    const repo = new JsonFileProfileRepository(join(dir, "db.json"));
    await repo.save(profile({ id: "a" }));
    const p = (await repo.get("a"))!;
    p.name = "changed";
    expect((await repo.get("a"))!.name).toBe("Test");
  });
});

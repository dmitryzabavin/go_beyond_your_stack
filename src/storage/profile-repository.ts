/**
 * Profile storage (D3): a small interface, a JSON-file implementation for the
 * app and an in-memory one for tests.
 */
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { z } from "zod";
import { ProfileSchema, type Profile } from "../domain/profile.ts";

export interface ProfileRepository {
  list(): Promise<Profile[]>;
  get(id: string): Promise<Profile | null>;
  save(profile: Profile): Promise<void>;
  delete(id: string): Promise<boolean>;
}

export class InMemoryProfileRepository implements ProfileRepository {
  readonly #profiles = new Map<string, Profile>();

  async list(): Promise<Profile[]> {
    return [...this.#profiles.values()].map((p) => structuredClone(p));
  }

  async get(id: string): Promise<Profile | null> {
    const p = this.#profiles.get(id);
    return p ? structuredClone(p) : null;
  }

  async save(profile: Profile): Promise<void> {
    this.#profiles.set(profile.id, structuredClone(profile));
  }

  async delete(id: string): Promise<boolean> {
    return this.#profiles.delete(id);
  }
}

const DatabaseSchema = z.object({ version: z.literal(1), profiles: z.array(ProfileSchema) });

/**
 * Keeps all profiles in memory and persists them to one JSON file.
 * Writes are serialized and atomic (temp file + rename), so a crash never
 * leaves a half-written database. Single process only.
 */
export class JsonFileProfileRepository implements ProfileRepository {
  readonly #path: string;
  readonly #memory = new InMemoryProfileRepository();
  #loaded: Promise<void> | undefined;
  #writes: Promise<void> = Promise.resolve();

  constructor(path: string) {
    this.#path = path;
  }

  async list(): Promise<Profile[]> {
    await this.#load();
    return this.#memory.list();
  }

  async get(id: string): Promise<Profile | null> {
    await this.#load();
    return this.#memory.get(id);
  }

  async save(profile: Profile): Promise<void> {
    await this.#load();
    await this.#memory.save(ProfileSchema.parse(profile));
    await this.#persist();
  }

  async delete(id: string): Promise<boolean> {
    await this.#load();
    const deleted = await this.#memory.delete(id);
    if (deleted) await this.#persist();
    return deleted;
  }

  #load(): Promise<void> {
    this.#loaded ??= (async () => {
      let raw: string;
      try {
        raw = await readFile(this.#path, "utf8");
      } catch (err) {
        if ((err as NodeJS.ErrnoException).code === "ENOENT") return;
        throw err;
      }
      const db = DatabaseSchema.parse(JSON.parse(raw));
      for (const p of db.profiles) await this.#memory.save(p);
    })();
    return this.#loaded;
  }

  #persist(): Promise<void> {
    const write = async () => {
      const db = { version: 1 as const, profiles: await this.#memory.list() };
      const tmp = `${this.#path}.${process.pid}.tmp`;
      await mkdir(dirname(this.#path), { recursive: true });
      await writeFile(tmp, `${JSON.stringify(db, null, 2)}\n`, "utf8");
      await rename(tmp, this.#path);
    };
    // chain after the previous write; a failed write must not block later ones
    this.#writes = this.#writes.catch(() => undefined).then(write);
    return this.#writes;
  }
}

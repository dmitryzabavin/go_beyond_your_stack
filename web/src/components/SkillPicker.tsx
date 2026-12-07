import { useId, useState } from "react";
import { useCatalog } from "../catalog.ts";

/** Type-ahead over skill names and aliases; picks on an exact match or Enter. */
export function SkillPicker({ exclude, onPick, placeholder = "Add a skill…" }: {
  exclude: ReadonlySet<number>;
  onPick: (skillId: number) => void;
  placeholder?: string;
}) {
  const catalog = useCatalog();
  const listId = useId();
  const [text, setText] = useState("");
  const options = [...catalog.skills.values()].filter((s) => !exclude.has(s.id)).sort((a, b) => a.name.localeCompare(b.name));

  const find = (value: string) => {
    const v = value.trim().toLowerCase();
    return options.find((s) => s.name.toLowerCase() === v || s.aliases.some((a) => a.toLowerCase() === v));
  };
  const pick = (value: string) => {
    const hit = find(value);
    if (!hit) return false;
    onPick(hit.id);
    setText("");
    return true;
  };

  return (
    <>
      <input
        className="picker"
        list={listId}
        value={text}
        placeholder={placeholder}
        onChange={(e) => {
          if (!pick(e.target.value)) setText(e.target.value);
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter") pick(text);
        }}
      />
      <datalist id={listId}>
        {options.map((s) => (
          <option key={s.id} value={s.name} />
        ))}
      </datalist>
    </>
  );
}

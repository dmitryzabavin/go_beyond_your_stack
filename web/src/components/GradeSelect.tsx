import type { Grade } from "../api.ts";
import { GRADES } from "../catalog.ts";

export function GradeSelect({ value, onChange, grades = GRADES, label }: {
  value: Grade;
  onChange: (g: Grade) => void;
  grades?: readonly Grade[];
  label: string;
}) {
  return (
    <select aria-label={label} value={value} onChange={(e) => onChange(e.target.value as Grade)}>
      {grades.map((g) => (
        <option key={g} value={g}>
          {g}
        </option>
      ))}
    </select>
  );
}

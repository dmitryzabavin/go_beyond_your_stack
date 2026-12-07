import { z } from "zod";

/** Skill grades, ordered. The index is the grade's rank (0..4). */
export const GRADES = ["none", "junior", "middle", "senior", "expert"] as const;
export const GradeSchema = z.enum(GRADES);
export type Grade = z.infer<typeof GradeSchema>;

export const gradeRank = (grade: Grade): number => GRADES.indexOf(grade);

/** Grade for a rank, clamped to the scale. */
export const gradeAt = (rank: number): Grade => GRADES[Math.min(GRADES.length - 1, Math.max(0, Math.round(rank)))]!;

export const maxGrade = (a: Grade, b: Grade): Grade => (gradeRank(a) >= gradeRank(b) ? a : b);

export const isBelow = (current: Grade, required: Grade): boolean => gradeRank(current) < gradeRank(required);

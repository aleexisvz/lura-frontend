import type { MangaKind } from "@/types/domain";

// Manga is read from right to left; light novels from left to right.
export type ReadingDirection = "rtl" | "ltr";

export function getReadingDirection(kind: MangaKind | undefined): ReadingDirection {
  return kind === "LIGHT_NOVEL" ? "ltr" : "rtl";
}

export function getKindLabel(kind: MangaKind): string {
  return kind === "LIGHT_NOVEL" ? "Light Novel" : "Manga";
}

// The catalog page of each kind. Details and the reader are shared under /manga and /reader.
export function getKindListPath(kind: MangaKind): string {
  return kind === "LIGHT_NOVEL" ? "/light-novels" : "/manga";
}

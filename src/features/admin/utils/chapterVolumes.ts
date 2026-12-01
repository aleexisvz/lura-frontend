import type { VolumePlan } from "@/types/domain";
import { naturalSortFiles, type ParsedChapter, type ParsedVolume } from "./mangadexFolderParser";

function fileExtension(file: File): string {
  const match = file.name.match(/\.[A-Za-z0-9]+$/);
  return match ? match[0].toLowerCase() : "";
}

/**
 * Groups chapter folders into volumes following the plan. The backend sorts the pages of a volume by file
 * name, and every chapter starts again at "001", so the pages are renamed with one running number across
 * the volume. Without that, page 1 of every chapter would come before page 2 of any of them.
 */
export function buildVolumesFromPlan(chapters: ParsedChapter[], plan: VolumePlan): ParsedVolume[] {
  const chaptersByNumber = new Map(chapters.map((chapter) => [chapter.chapterNumber, chapter]));

  return plan.volumes.map((planned) => {
    const pageFiles: File[] = [];
    let sequence = 0;

    for (const { chapter } of planned.chapters) {
      const source = chaptersByNumber.get(chapter);
      if (!source) continue;
      for (const file of naturalSortFiles(source.pageFiles)) {
        sequence += 1;
        pageFiles.push(
          new File([file], `${String(sequence).padStart(5, "0")}${fileExtension(file)}`, {
            type: file.type,
          })
        );
      }
    }

    const numbers = planned.chapters.map((entry) => entry.chapter);
    return {
      folderName: `vol_${planned.number}`,
      volumeNumber: planned.number,
      pageFiles,
      planInfo: {
        status: planned.status,
        chapterCount: planned.chapters.length,
        firstChapter: numbers[0] ?? "",
        lastChapter: numbers[numbers.length - 1] ?? "",
        missingChapters: planned.missingChapters,
        isLastKnown: planned.isLastKnown,
      },
    };
  });
}

/** "1", "2", "3" -> "1–3". Used to label what a volume or a folder holds. */
export function chapterRangeLabel(first: string, last: string): string {
  return first === last ? first : `${first}–${last}`;
}

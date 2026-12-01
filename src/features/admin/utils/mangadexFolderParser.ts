export interface ParsedMangaMetadata {
  title: string;
  titleKanji?: string;
  author?: string;
  description?: string;
  genres: string[];
  status?: string;
}

// What the volume plan says about a volume that was built from chapters.
export interface ParsedVolumePlanInfo {
  status: "complete" | "missing_extras" | "partial" | "estimated";
  chapterCount: number;
  firstChapter: string;
  lastChapter: string;
  missingChapters: string[];
  isLastKnown: boolean;
}

export interface ParsedVolume {
  folderName: string;
  volumeNumber: number;
  volumeTitle?: string;
  coverFile?: File;
  coverPreview?: string;
  pageFiles: File[];
  // Only set for volumes built from chapter folders.
  planInfo?: ParsedVolumePlanInfo;
}

// A folder that holds one chapter ("Capítulo 43.3"). Chapters are grouped into volumes by the volume plan.
export interface ParsedChapter {
  folderName: string;
  // Normalized: "043" -> "43", "43.30" -> "43.3".
  chapterNumber: string;
  pageFiles: File[];
}

export interface ParsedMangaFolder {
  folderName: string;
  metadata: ParsedMangaMetadata;
  mangaCoverFile?: File;
  mangaCoverPreview?: string;
  volumes: ParsedVolume[];
  // Chapter folders found when the download is split by chapters instead of volumes.
  chapters: ParsedChapter[];
  rawFilesCount: number;
}

// "Capítulo 43.3", "Chapter 12", "Cap. 7", "cap_5", "ch-10". Returns the chapter number, or null when the
// folder name is not a chapter folder.
export function parseChapterFolderName(folderName: string): string | null {
  const match = folderName
    .trim()
    .match(/^(?:cap[ií]tulo|chapter|chap|cap|ch)[\s._-]*(\d+(?:\.\d+)?)/i);
  if (!match || !match[1]) return null;
  const value = Number(match[1]);
  return Number.isFinite(value) ? String(value) : null;
}

// Alphanumeric natural sort for filenames
export function naturalSortFiles(files: File[]): File[] {
  return [...files].sort((a, b) =>
    a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: "base" })
  );
}

// Extract all files recursively from Drag and Drop DataTransfer
export async function getAllFilesFromDataTransfer(dataTransfer: DataTransfer): Promise<File[]> {
  const items = dataTransfer.items;
  const files: File[] = [];

  if (!items || items.length === 0) {
    return Array.from(dataTransfer.files || []);
  }

  const entries: { entry: FileSystemEntry; path: string }[] = [];

  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    const entry = item.webkitGetAsEntry ? item.webkitGetAsEntry() : null;
    if (entry) {
      entries.push({ entry, path: entry.name });
    }
  }

  async function traverseEntry(entry: FileSystemEntry, currentPath: string): Promise<void> {
    if (entry.isFile) {
      const fileEntry = entry as FileSystemFileEntry;
      const file = await new Promise<File>((resolve, reject) => {
        fileEntry.file((f) => {
          // Attach relative path
          try {
            Object.defineProperty(f, "webkitRelativePath", {
              value: currentPath,
              configurable: true,
            });
          } catch {
            // ignore if read-only
          }
          resolve(f);
        }, reject);
      });
      files.push(file);
    } else if (entry.isDirectory) {
      const dirEntry = entry as FileSystemDirectoryEntry;
      const dirReader = dirEntry.createReader();

      const readBatch = (): Promise<FileSystemEntry[]> => {
        return new Promise((resolve, reject) => {
          dirReader.readEntries(resolve, reject);
        });
      };

      let batch = await readBatch();
      while (batch.length > 0) {
        for (const childEntry of batch) {
          await traverseEntry(childEntry, `${currentPath}/${childEntry.name}`);
        }
        batch = await readBatch();
      }
    }
  }

  for (const { entry, path } of entries) {
    await traverseEntry(entry, path);
  }

  return files.length > 0 ? files : Array.from(dataTransfer.files || []);
}

// Parse files structured like mangadex-cli output
export async function parseMangadexFolder(files: File[]): Promise<ParsedMangaFolder> {
  if (files.length === 0) {
    throw new Error("No se detectaron archivos en la carpeta seleccionada.");
  }

  let folderName = "Manga Importado";
  let metadata: ParsedMangaMetadata = {
    title: "",
    genres: [],
  };
  let mangaCoverFile: File | undefined;
  const volumesMap = new Map<string, { cover?: File; pages: File[] }>();

  // Determine top folder name if available
  const samplePath = files.find((f) => f.webkitRelativePath)?.webkitRelativePath;
  if (samplePath) {
    const parts = samplePath.split(/[/\\]/);
    if (parts.length > 1) {
      folderName = parts[0];
    }
  }

  // 1. Scan for metadata.json and covers
  for (const file of files) {
    const relPath = file.webkitRelativePath || file.name;
    const parts = relPath.split(/[/\\]/).filter(Boolean);
    const fileName = file.name.toLowerCase();

    // Check for metadata.json
    if (fileName === "metadata.json") {
      try {
        const text = await file.text();
        const json = JSON.parse(text);

        const kanji =
          typeof json.altTitles?.kanji === "string"
            ? json.altTitles.kanji
            : typeof json.altTitles?.ja === "string"
            ? json.altTitles.ja
            : undefined;

        // mangadex-cli writes title/genres; Mangayomi writes name/genre (and a numeric status)
        const rawGenres = Array.isArray(json.genres)
          ? json.genres
          : Array.isArray(json.genre)
          ? json.genre
          : Array.isArray(json.tags)
          ? json.tags
          : [];

        metadata = {
          title: json.title || json.name || folderName,
          titleKanji: kanji || undefined,
          author: json.author || undefined,
          description: json.description || undefined,
          genres: rawGenres.filter((genre: unknown): genre is string => typeof genre === "string"),
          status: typeof json.status === "string" ? json.status : undefined,
        };
      } catch (err) {
        console.warn("No se pudo leer metadata.json correctamente", err);
      }
      continue;
    }

    if (file.size === 0 || file.name.startsWith(".")) continue;

    const isImage = file.type.startsWith("image/") || /\.(jpe?g|png|webp|avif)$/i.test(file.name);
    if (!isImage) continue;

    // Check if it's the root manga cover (e.g. MangaName/cover.png or cover.jpg at top level)
    if (parts.length <= 2 && /^cover\.(jpe?g|png|webp|avif)$/i.test(file.name)) {
      mangaCoverFile = file;
      continue;
    }

    // Check if it belongs to a volume or chapter folder
    // e.g. MangaName/vol_1/001.png or MangaName/vol_29/cover.jpg
    if (parts.length >= 2) {
      const volumeFolder = parts[parts.length - 2]; // Folder name immediately containing the file

      if (!volumesMap.has(volumeFolder)) {
        volumesMap.set(volumeFolder, { pages: [] });
      }
      const volEntry = volumesMap.get(volumeFolder)!;

      if (/^cover\.(jpe?g|png|webp|avif)$/i.test(file.name)) {
        volEntry.cover = file;
      } else {
        volEntry.pages.push(file);
      }
    }
  }

  // Fallback title if metadata.json was absent
  if (!metadata.title) {
    metadata.title = folderName;
  }

  // Parse volume folders. Chapter folders are collected apart: they are grouped into volumes later by the
  // volume plan, not read as volumes themselves.
  const volumes: ParsedVolume[] = [];
  const chaptersByNumber = new Map<string, ParsedChapter>();

  for (const [volFolderName, volData] of volumesMap.entries()) {
    // If the folder is only the root folder containing cover, skip
    if (volFolderName === folderName && volData.pages.length === 0) continue;

    const chapterNumber = parseChapterFolderName(volFolderName);
    if (chapterNumber !== null) {
      if (volData.pages.length === 0) continue;
      // The same chapter in two folders (two uploads): keep the one with more pages.
      const existing = chaptersByNumber.get(chapterNumber);
      if (!existing || volData.pages.length > existing.pageFiles.length) {
        chaptersByNumber.set(chapterNumber, {
          folderName: volFolderName,
          chapterNumber,
          pageFiles: naturalSortFiles(volData.pages),
        });
      }
      continue;
    }

    // Extract volume number
    let volNumber = 1;
    const volNumMatch = volFolderName.match(/(?:vol(?:ume)?|tomo)[_\-\s]*(\d+)/i);
    if (volNumMatch) {
      volNumber = parseInt(volNumMatch[1], 10);
    } else {
      const numOnlyMatch = volFolderName.match(/^(\d+)$/);
      if (numOnlyMatch) {
        volNumber = parseInt(numOnlyMatch[1], 10);
      }
    }

    const sortedPages = naturalSortFiles(volData.pages);

    volumes.push({
      folderName: volFolderName,
      volumeNumber: volNumber,
      coverFile: volData.cover,
      coverPreview: volData.cover ? URL.createObjectURL(volData.cover) : undefined,
      pageFiles: sortedPages,
    });
  }

  // Sort volumes by volume number
  volumes.sort((a, b) => a.volumeNumber - b.volumeNumber);

  return {
    folderName,
    metadata,
    mangaCoverFile,
    mangaCoverPreview: mangaCoverFile ? URL.createObjectURL(mangaCoverFile) : undefined,
    volumes,
    chapters: [...chaptersByNumber.values()].sort(
      (a, b) => Number(a.chapterNumber) - Number(b.chapterNumber)
    ),
    rawFilesCount: files.length,
  };
}

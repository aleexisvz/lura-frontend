import { QueryClient } from "@tanstack/react-query";
import { MangaKind, Tag } from "@/types/domain";
import {
  createManga,
  uploadMangaCover,
  createVolume,
  uploadVolumeCover,
  uploadVolumePages,
} from "@/features/manga/api";
import { createTag, getTags } from "@/features/tags/api";
import { ParsedVolume } from "./mangadexFolderParser";

export interface PublishRequest {
  kind: MangaKind;
  title: string;
  titleKanji: string;
  author: string;
  description: string;
  genres: string[];
  availableTags: Tag[];
  coverFile: File | null;
  volumes: ParsedVolume[];
}

export interface PublishProgress {
  stage?: string;
  progress?: number;
  mangaId?: string;
  volumesDone?: number;
}

interface PublishOptions {
  queryClient: QueryClient;
  // Aborting stops the request in flight and every step after it. Nothing already saved is undone.
  signal: AbortSignal;
  onProgress: (update: PublishProgress) => void;
}

async function resolveTagId(
  genreName: string,
  tagsMap: Map<string, string>,
  signal: AbortSignal
): Promise<string> {
  const normalized = genreName.trim().toLowerCase();
  const known = tagsMap.get(normalized);
  if (known) return known;

  try {
    const created = await createTag({ scope: "MANGA", name: genreName.trim(), signal });
    tagsMap.set(normalized, created.id);
    return created.id;
  } catch {
    signal.throwIfAborted();
    // If tag already existed or conflict, fetch fresh list
    const freshTags = await getTags("MANGA");
    const matched = freshTags.find(
      (t) => t.name.trim().toLowerCase() === normalized || t.slug.toLowerCase() === normalized
    );
    if (matched) {
      tagsMap.set(normalized, matched.id);
      return matched.id;
    }
    throw new Error(`No se pudo crear ni resolver la etiqueta "${genreName}"`);
  }
}

// Creates the manga with its tags, cover and volumes. Returns the new manga id.
export async function publishManga(
  request: PublishRequest,
  { queryClient, signal, onProgress }: PublishOptions
): Promise<string> {
  const title = request.title.trim();

  // 1. Resolve / Create tags
  onProgress({ stage: "1/4: Comprobando y creando etiquetas en base de datos...", progress: 5 });
  const tagsMap = new Map<string, string>();
  request.availableTags.forEach((t) => tagsMap.set(t.name.trim().toLowerCase(), t.id));

  const tagIds: string[] = [];
  for (const genre of request.genres) {
    signal.throwIfAborted();
    const id = await resolveTagId(genre, tagsMap, signal);
    if (id && !tagIds.includes(id)) tagIds.push(id);
  }
  await queryClient.invalidateQueries({ queryKey: ["tags", "MANGA"] });

  // 2. Create Manga
  signal.throwIfAborted();
  onProgress({ stage: `2/4: Registrando "${title}" en la biblioteca...`, progress: 20 });
  const createdManga = (await createManga({
    kind: request.kind,
    title,
    titleKanji: request.titleKanji.trim() || undefined,
    author: request.author.trim() || undefined,
    description: request.description.trim() || undefined,
    tagIds: tagIds.length > 0 ? tagIds : undefined,
    signal,
  })) as { id: string };

  const mangaId = createdManga.id;
  if (!mangaId) throw new Error("No se pudo obtener el ID del manga creado.");
  onProgress({ mangaId, progress: 35 });

  // 3. Upload Manga Cover
  if (request.coverFile) {
    signal.throwIfAborted();
    onProgress({ stage: "3/4: Subiendo portada principal a Cloudflare R2..." });
    await uploadMangaCover({ mangaId, file: request.coverFile, signal });
  }
  onProgress({ progress: 50 });

  // 4. Create Volumes and upload their pages & covers
  const total = request.volumes.length;
  for (const [index, volume] of request.volumes.entries()) {
    signal.throwIfAborted();
    onProgress({
      stage: `4/4: Procesando Volumen ${volume.volumeNumber} (${index + 1} de ${total}) — ${volume.pageFiles.length} páginas...`,
    });

    const createdVolume = (await createVolume({
      mangaId,
      number: volume.volumeNumber,
      title: volume.volumeTitle || undefined,
      signal,
    })) as { id: string } | undefined;
    const volumeId = createdVolume?.id;
    if (!volumeId) throw new Error(`No se pudo crear el volumen ${volume.volumeNumber}.`);

    if (volume.coverFile) {
      signal.throwIfAborted();
      await uploadVolumeCover({ mangaId, volumeId, file: volume.coverFile, signal });
    }

    if (volume.pageFiles.length > 0) {
      signal.throwIfAborted();
      await uploadVolumePages({ mangaId, volumeId, files: volume.pageFiles, signal });
    }

    onProgress({ volumesDone: index + 1, progress: Math.round(50 + ((index + 1) * 50) / total) });
  }

  return mangaId;
}

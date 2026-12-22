import { useMangaUpload } from "../../hooks/useMangaUpload";

const STATUS_ICONS = { success: "✓", error: "!", cancelled: "✕" } as const;

export function MangaUploadBubble() {
  const { job, view, openWizard } = useMangaUpload();

  if (view !== "minimized" || job.status === "idle") return null;

  const label = {
    running: `Publicando "${job.title}": ${job.progress}%`,
    success: `"${job.title}" publicado`,
    error: `Falló la publicación de "${job.title}"`,
    cancelled: `Publicación de "${job.title}" cancelada`,
  }[job.status];

  return (
    <button
      type="button"
      className={`upload-bubble upload-bubble-${job.status}`}
      // The ring around the bubble is painted from this value.
      style={{ ["--upload-progress" as string]: `${job.progress}%` }}
      onClick={openWizard}
      title={label}
      aria-label={`${label}. Abrir`}
    >
      <span className="upload-bubble-core">
        {job.status === "running" ? `${job.progress}%` : STATUS_ICONS[job.status]}
      </span>
    </button>
  );
}

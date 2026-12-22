import { useEffect, useRef, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Manga } from "@/types/domain";
import { deleteManga } from "@/features/manga/api";
import { ErrorBox } from "@/components/ErrorBox";
import { ApiError } from "@/lib/apiClient";
import { useMangaUpload } from "../../hooks/useMangaUpload";
import { formatCompactNumber } from "@/lib/format";

interface DeleteMangaModalProps {
  manga: Manga;
  onClose: () => void;
  // Called once the admin closes the result, so the list can move on to another manga.
  onDeleted: () => void;
}

// Everything that shows the manga, or a total it feeds, has to be fetched again.
const STALE_QUERY_KEYS = [
  "manga-list-admin",
  "manga-list",
  "manga-featured",
  "manga-recent-updates",
  "manga-rankings",
  "reading-stats",
  "recent-series",
  "continue-reading",
  "users-rankings",
  "public-profile",
  "me",
];

export function DeleteMangaModal({ manga, onClose, onDeleted }: DeleteMangaModalProps) {
  const queryClient = useQueryClient();
  const [confirmation, setConfirmation] = useState("");

  const attempts = useRef(0);
  const { job } = useMangaUpload();
  // Deleting a manga that is still receiving files would leave the upload failing halfway.
  const isUploading = job.status === "running" && job.mangaId === manga.id;

  const deleteMutation = useMutation({
    mutationFn: (mangaId: string) => {
      attempts.current += 1;
      return deleteManga(mangaId);
    },
    // A first attempt can be lost to a timeout after the server already deleted the manga. The retry
    // then gets "not found", which means the work is done, so move on instead of showing an error.
    onError: (error) => {
      if (attempts.current > 1 && error instanceof ApiError && error.status === 404) {
        void finish();
      }
    },
  });
  const result = deleteMutation.data;
  const isMatch = confirmation.trim() === manga.title.trim();

  // The list is refreshed only when the result is closed: the manga leaves it, and this
  // modal would unmount with it before the admin could read what was reversed.
  const finish = async () => {
    queryClient.removeQueries({ queryKey: ["manga", manga.id] });
    queryClient.removeQueries({ queryKey: ["manga-volumes", manga.id] });
    queryClient.removeQueries({ queryKey: ["manga-detail", manga.id] });
    await Promise.all(
      STALE_QUERY_KEYS.map((key) => queryClient.invalidateQueries({ queryKey: [key] }))
    );
    onDeleted();
  };

  const close = () => {
    if (deleteMutation.isPending) return;
    if (result) {
      void finish();
      return;
    }
    onClose();
  };

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") close();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  });

  return (
    <div className="modal-backdrop" onClick={close}>
      <div
        className="modal-container delete-manga-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="delete-manga-title"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-header">
          <h3 id="delete-manga-title">
            {result ? "Manga eliminado" : "Eliminar manga"}
          </h3>
          <button
            type="button"
            className="ghost-button btn-xs modal-close-btn"
            aria-label="Cerrar"
            onClick={close}
            disabled={deleteMutation.isPending}
          >
            ✕
          </button>
        </div>

        {result ? (
          <>
            <div className="modal-body delete-manga-body">
              <p>
                <strong>{result.title || manga.title}</strong> se eliminó de la biblioteca.
              </p>
              <ul className="delete-manga-summary">
                <li>
                  Lectores afectados: <strong>{result.usersAffected}</strong>
                </li>
                <li>
                  XP restada: <strong>{formatCompactNumber(result.xpRemoved)}</strong>
                </li>
                <li>
                  Tiempo de lectura restado:{" "}
                  <strong>{Math.floor(result.secondsRemoved / 60)} min</strong>
                </li>
                <li>
                  Sesiones restadas: <strong>{result.sessionsRemoved}</strong>
                </li>
              </ul>
              {!result.storageCleaned && (
                <p className="error-text">
                  Los archivos de este manga no se pudieron borrar del almacenamiento. Quedan sin
                  usar y se pueden limpiar más tarde.
                </p>
              )}
            </div>
            <div className="modal-footer delete-manga-footer">
              <button type="button" className="primary-button" onClick={close}>
                Cerrar
              </button>
            </div>
          </>
        ) : (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (isMatch && !isUploading) deleteMutation.mutate(manga.id);
            }}
          >
            <div className="modal-body delete-manga-body">
              <p>
                Vas a eliminar <strong>{manga.title}</strong> para todos los usuarios. No se puede
                deshacer.
              </p>
              <ul className="delete-manga-summary">
                <li>Se borran sus tomos, páginas y portadas.</li>
                <li>Se borra el progreso y los tomos completados de cada lector.</li>
                <li>
                  Se restan la XP, el tiempo de lectura y las sesiones que generó, así que el nivel
                  de los lectores puede bajar.
                </li>
                <li>Si viene de MangaDex, no se volverá a importar salvo que lo permitas.</li>
              </ul>
              <label className="form-field">
                <span>Escribe el título del manga para confirmar</span>
                <input
                  type="text"
                  value={confirmation}
                  onChange={(e) => setConfirmation(e.target.value)}
                  placeholder={manga.title}
                  autoComplete="off"
                  autoFocus
                  disabled={deleteMutation.isPending}
                />
              </label>
              {isUploading && (
                <p className="error-text">
                  Este manga todavía se está publicando. Espera a que termine o cancela la
                  publicación antes de eliminarlo.
                </p>
              )}
              {deleteMutation.isError && (
                <ErrorBox
                  error={deleteMutation.error}
                  onRetry={isMatch ? () => deleteMutation.mutate(manga.id) : undefined}
                />
              )}
            </div>
            <div className="modal-footer delete-manga-footer">
              <button
                type="button"
                className="ghost-button"
                onClick={close}
                disabled={deleteMutation.isPending}
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="danger-button"
                disabled={!isMatch || isUploading || deleteMutation.isPending}
              >
                {deleteMutation.isPending ? "Eliminando..." : "Eliminar definitivamente"}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}

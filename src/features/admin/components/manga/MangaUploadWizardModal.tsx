import { useState, useRef, ChangeEvent, DragEvent, useEffect, Fragment } from "react";
import { useMutation } from "@tanstack/react-query";
import { MangaKind, Tag, VolumePlan } from "@/types/domain";
import { getVolumePlan } from "@/features/manga/api";
import { ErrorBox } from "@/components/ErrorBox";
import {
  parseMangadexFolder,
  getAllFilesFromDataTransfer,
  ParsedChapter,
  ParsedMangaFolder,
  ParsedVolume,
} from "../../utils/mangadexFolderParser";
import { buildVolumesFromPlan, chapterRangeLabel } from "../../utils/chapterVolumes";
import { useMangaUpload, UploadJob } from "../../hooks/useMangaUpload";
import { UploadCloseConfirm } from "./UploadCloseConfirm";

function describeVolumeStatus(info: NonNullable<ParsedVolume["planInfo"]>): {
  label: string;
  tone: "ok" | "warn" | "bad";
  detail?: string;
} {
  switch (info.status) {
    case "complete":
      return { label: "Completo", tone: "ok" };
    case "missing_extras":
      return {
        label: "Faltan extras",
        tone: "warn",
        detail: `Sin: ${info.missingChapters.join(", ")}`,
      };
    case "partial":
      return {
        label: info.isLastKnown ? "Incompleto (último tomo)" : "Incompleto",
        tone: "bad",
        detail: `Faltan: ${info.missingChapters.join(", ")}`,
      };
    case "estimated":
      return { label: "Estimado", tone: "warn", detail: "Reparto aproximado" };
  }
}

interface MangaUploadWizardModalProps {
  availableTags: Tag[];
}

type WizardStep = 1 | 2;

// What stays behind when a publication stops halfway.
function describeLeftovers(job: UploadJob): string[] {
  if (!job.mangaId) {
    return [
      "El manga todavía no figura como creado. Aun así, revisa el catálogo: la petición en curso pudo llegar al servidor.",
      "Las etiquetas nuevas que ya se crearon se quedan.",
    ];
  }
  return [
    `"${job.title}" ya está creado y visible para los lectores, con ${job.volumesDone} de ${job.volumesTotal} tomos completos.`,
    "El tomo que se estaba subiendo puede quedar vacío o incompleto, y lo ya subido no se borra.",
    "No vuelvas a importar la carpeta: crearía un manga duplicado. Sube lo que falta desde su estudio en Admin, o elimínalo y empieza de nuevo.",
  ];
}

// Same rule the backend applies when it stores a tag, so the chips show the final name.
const normalizeGenre = (value: string) => value.trim().toLowerCase().replace(/\s+/g, " ");

export function MangaUploadWizardModal({ availableTags }: MangaUploadWizardModalProps) {
  const { job, view, focusMangaId, minimizeWizard, closeWizard, startUpload, cancelUpload } =
    useMangaUpload();
  const [isConfirmingClose, setIsConfirmingClose] = useState(false);
  const [currentStep, setCurrentStep] = useState<WizardStep>(1);
  const [isDraggingFolder, setIsDraggingFolder] = useState(false);
  const [isParsingFolder, setIsParsingFolder] = useState(false);

  // Folder parser results
  const [parsedData, setParsedData] = useState<ParsedMangaFolder | null>(null);

  // Editable fields in Step 2
  const [kind, setKind] = useState<MangaKind>("MANGA");
  const [title, setTitle] = useState("");
  const [titleKanji, setTitleKanji] = useState("");
  const [author, setAuthor] = useState("");
  const [description, setDescription] = useState("");
  const [genres, setGenres] = useState<string[]>([]);
  const [newGenreInput, setNewGenreInput] = useState("");
  const [mangaCoverFile, setMangaCoverFile] = useState<File | null>(null);
  const [mangaCoverPreview, setMangaCoverPreview] = useState<string | null>(null);
  const [selectedVolumes, setSelectedVolumes] = useState<ParsedVolume[]>([]);

  // Chapter-based downloads: chapter folders are grouped into volumes by a plan from the backend
  const [chapters, setChapters] = useState<ParsedChapter[]>([]);
  const [mangadexInput, setMangadexInput] = useState("");
  const [volumePlan, setVolumePlan] = useState<VolumePlan | null>(null);
  const planMutation = useMutation({ mutationFn: getVolumePlan });

  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const folderInputRef = useRef<HTMLInputElement>(null);

  // Reset state when closed
  useEffect(() => {
    if (view === "closed") {
      setCurrentStep(1);
      setParsedData(null);
      setKind("MANGA");
      setTitle("");
      setTitleKanji("");
      setAuthor("");
      setDescription("");
      setGenres([]);
      setMangaCoverFile(null);
      setMangaCoverPreview(null);
      setSelectedVolumes([]);
      setChapters([]);
      setMangadexInput("");
      setVolumePlan(null);
      planMutation.reset();
      setErrorMessage(null);
      setIsConfirmingClose(false);
    }
  }, [view]);

  // A publication that ends while the wizard is on screen closes it by itself.
  const closesItself = view === "open" && job.status === "success" && job.mangaId === focusMangaId;
  useEffect(() => {
    if (!closesItself) return;
    const timer = setTimeout(closeWizard, 1800);
    return () => clearTimeout(timer);
  }, [closesItself]);

  // The question about cancelling no longer applies once the publication is over.
  useEffect(() => {
    if (job.status !== "running" && job.status !== "idle") setIsConfirmingClose(false);
  }, [job.status]);

  if (view !== "open") return null;

  const isRunning = job.status === "running";
  const isPublicationStep = job.status !== "idle";

  // Closing throws work away once a folder is loaded or a publication is running, so ask first.
  const requestClose = () => {
    if (isRunning || (!isPublicationStep && currentStep === 2)) {
      setIsConfirmingClose(true);
    } else {
      closeWizard();
    }
  };

  // Asks the backend how the chapters split into volumes, then replaces the volume list with that split.
  // Volumes that are incomplete start unselected: publishing one is the admin's call.
  const runVolumePlan = (
    seriesTitle: string,
    chapterList: ParsedChapter[],
    mangadexValue: string
  ) => {
    setVolumePlan(null);
    planMutation.mutate(
      {
        ...(seriesTitle.trim() ? { title: seriesTitle.trim() } : {}),
        ...(mangadexValue.trim() ? { mangadex: mangadexValue.trim() } : {}),
        chapters: chapterList.map((chapter) => chapter.chapterNumber),
        chapterPages: Object.fromEntries(
          chapterList.map((chapter) => [chapter.chapterNumber, chapter.pageFiles.length])
        ),
      },
      {
        onSuccess: (plan) => {
          const built = buildVolumesFromPlan(chapterList, plan);
          setVolumePlan(plan);
          setParsedData((current) => (current ? { ...current, volumes: built } : current));
          setSelectedVolumes(built.filter((volume) => volume.planInfo?.status !== "partial"));
        },
      }
    );
  };

  const handleFolderFilesSelected = async (files: File[]) => {
    setIsParsingFolder(true);
    setErrorMessage(null);

    try {
      const parsed = await parseMangadexFolder(files);
      setParsedData(parsed);
      setChapters(parsed.chapters);
      setVolumePlan(null);
      planMutation.reset();

      // Populate form state from parsed data
      setTitle(parsed.metadata.title);
      setTitleKanji(parsed.metadata.titleKanji || "");
      setAuthor(parsed.metadata.author || "");
      setDescription(parsed.metadata.description || "");
      setGenres([...new Set(parsed.metadata.genres.map(normalizeGenre).filter(Boolean))]);
      setMangaCoverFile(parsed.mangaCoverFile || null);
      setMangaCoverPreview(parsed.mangaCoverPreview || null);
      setSelectedVolumes(parsed.volumes);

      // A download split by chapters has no volumes yet: ask for the plan right away
      if (parsed.volumes.length === 0 && parsed.chapters.length > 0) {
        runVolumePlan(parsed.metadata.title, parsed.chapters, "");
      }

      // Advance to review step
      setCurrentStep(2);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Error al procesar la carpeta seleccionada";
      setErrorMessage(msg);
    } finally {
      setIsParsingFolder(false);
    }
  };

  const handleFolderDrop = async (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDraggingFolder(false);
    if (e.dataTransfer) {
      const files = await getAllFilesFromDataTransfer(e.dataTransfer);
      if (files.length > 0) {
        await handleFolderFilesSelected(files);
      }
    }
  };

  const handleFolderInputChange = async (e: ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      const files = Array.from(e.target.files);
      await handleFolderFilesSelected(files);
    }
  };

  const handleCoverChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      if (mangaCoverPreview) URL.revokeObjectURL(mangaCoverPreview);
      setMangaCoverFile(file);
      setMangaCoverPreview(URL.createObjectURL(file));
    }
  };

  const addGenre = () => {
    const genre = normalizeGenre(newGenreInput);
    if (genre && !genres.includes(genre)) {
      setGenres([...genres, genre]);
      setNewGenreInput("");
    }
  };

  const removeGenre = (genreToRemove: string) => {
    setGenres(genres.filter((g) => g !== genreToRemove));
  };

  const toggleVolumeInclusion = (volIndex: number) => {
    if (!parsedData) return;
    const vol = parsedData.volumes[volIndex];
    if (selectedVolumes.some((v) => v.folderName === vol.folderName)) {
      setSelectedVolumes(selectedVolumes.filter((v) => v.folderName !== vol.folderName));
    } else {
      setSelectedVolumes([...selectedVolumes, vol].sort((a, b) => a.volumeNumber - b.volumeNumber));
    }
  };

  const publish = () => {
    startUpload({
      kind,
      title,
      titleKanji,
      author,
      description,
      genres,
      availableTags,
      coverFile: mangaCoverFile,
      volumes: selectedVolumes,
    });
  };

  return (
    // A click outside only closes the first step, where there is nothing to lose.
    <div
      className="modal-backdrop"
      onClick={!isPublicationStep && currentStep === 1 ? closeWizard : undefined}
    >
      <div className="modal-container wizard-modal" onClick={(e) => e.stopPropagation()}>
        {/* Header */}
        <div className="modal-header">
          <div>
            <h3>Nuevo (Wizard mode)</h3>
            <p className="muted-text text-sm">
              Importa una carpeta estructurada con mangadex-cli (metadata.json, covers y volúmenes)
            </p>
          </div>
          <div className="modal-header-actions">
            {isPublicationStep && (
              <button
                type="button"
                className="ghost-button btn-xs modal-close-btn"
                onClick={minimizeWizard}
                title="Minimizar"
                aria-label="Minimizar"
              >
                —
              </button>
            )}
            <button
              type="button"
              className="ghost-button btn-xs modal-close-btn"
              onClick={requestClose}
              title="Cerrar"
              aria-label="Cerrar"
            >
              ✕
            </button>
          </div>
        </div>

        {/* Wizard Steps Indicator */}
        <div className="wizard-steps-bar">
          {["Seleccionar Carpeta", "Revisar Datos & Tomos", "Publicación"].map((label, index) => {
            const step = index + 1;
            const activeStep = isPublicationStep ? 3 : currentStep;
            return (
              <Fragment key={label}>
                {index > 0 && <div className="step-line" />}
                <div
                  className={`wizard-step-pill ${
                    activeStep === step ? "active" : activeStep > step ? "completed" : ""
                  }`}
                >
                  <span className="step-num">{activeStep > step ? "✓" : step}</span>
                  <span className="step-label">{label}</span>
                </div>
              </Fragment>
            );
          })}
        </div>

        {errorMessage && <p className="error-text">{errorMessage}</p>}

        {/* Modal Body */}
        <div className="modal-body wizard-body">
          {/* STEP 1: Select Manga Folder */}
          {!isPublicationStep && currentStep === 1 && (
            <div className="wizard-step-content">
              <div
                className={`mangadex-folder-dropzone ${isDraggingFolder ? "dropzone-active" : ""}`}
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsDraggingFolder(true);
                }}
                onDragLeave={(e) => {
                  e.preventDefault();
                  setIsDraggingFolder(false);
                }}
                onDrop={handleFolderDrop}
                onClick={() => folderInputRef.current?.click()}
                role="button"
                tabIndex={0}
              >
                <input
                  ref={folderInputRef}
                  type="file"
                  // @ts-expect-error webkitdirectory is standard for directory picker in modern browsers
                  webkitdirectory="true"
                  directory="true"
                  multiple
                  className="visually-hidden"
                  onChange={handleFolderInputChange}
                />

                <div className="dropzone-inner-large">
                  <span className="folder-icon-glow">📂</span>
                  <h3>Arrastra la carpeta del Manga aquí</h3>
                  <p className="muted-text">
                    O haz clic para explorar en tu equipo y elegir el directorio descargado con <strong>mangadex-cli</strong>.
                  </p>
                  <div className="detected-features-badge-list">
                    <span className="feature-pill">✓ Lee metadata.json</span>
                    <span className="feature-pill">✓ Detecta cover.png/jpg</span>
                    <span className="feature-pill">✓ Autocrea vol_1, vol_2...</span>
                    <span className="feature-pill">✓ Agrupa capítulos en tomos</span>
                    <span className="feature-pill">✓ Autocrea géneros faltantes</span>
                  </div>
                </div>
              </div>

              {isParsingFolder && (
                <div className="parsing-status-box">
                  <div className="spinner-sm" />
                  <span>Leyendo estructura de archivos, metadatos y portadas...</span>
                </div>
              )}
            </div>
          )}

          {/* STEP 2: Review & Edit Metadata & Volumes */}
          {!isPublicationStep && currentStep === 2 && (
            <div className="wizard-step-content">
              <div className="step-split-layout">
                {/* Left: Metadata form */}
                <div className="form-grid">
                  <label className="form-field">
                    <span>Formato *</span>
                    <select value={kind} onChange={(e) => setKind(e.target.value as MangaKind)}>
                      <option value="MANGA">Manga (derecha a izquierda)</option>
                      <option value="LIGHT_NOVEL">Light Novel (izquierda a derecha)</option>
                    </select>
                  </label>

                  <label className="form-field">
                    <span>Título *</span>
                    <input
                      type="text"
                      value={title}
                      onChange={(e) => setTitle(e.target.value)}
                      required
                    />
                  </label>

                  <label className="form-field">
                    <span>Título Kanji / Alternativo</span>
                    <input
                      type="text"
                      value={titleKanji}
                      onChange={(e) => setTitleKanji(e.target.value)}
                      placeholder="Ej. 雪にツバサ"
                    />
                  </label>

                  <label className="form-field">
                    <span>Autor / Mangaka</span>
                    <input
                      type="text"
                      value={author}
                      onChange={(e) => setAuthor(e.target.value)}
                      placeholder="Ej. Takahashi Shin"
                    />
                  </label>

                  <label className="form-field">
                    <span>Sinopsis</span>
                    <textarea
                      rows={4}
                      value={description}
                      onChange={(e) => setDescription(e.target.value)}
                    />
                  </label>

                  {/* Genres / Tags */}
                  <div className="form-field">
                    <span>Géneros & Etiquetas</span>
                    <div className="wizard-tags-container">
                      {genres.map((g) => {
                        const existsInDb = availableTags.some(
                          (t) => t.name.toLowerCase() === g.toLowerCase()
                        );
                        return (
                          <span
                            key={g}
                            className={`wizard-genre-chip ${existsInDb ? "exists" : "new-tag"}`}
                          >
                            <span>{g}</span>
                            <span className="genre-tag-status">
                              {existsInDb ? "✓ Existente" : "+ Nuevo"}
                            </span>
                            <button
                              type="button"
                              className="chip-remove-btn"
                              onClick={() => removeGenre(g)}
                            >
                              ×
                            </button>
                          </span>
                        );
                      })}
                    </div>
                    <div className="add-genre-inline">
                      <input
                        type="text"
                        placeholder="Añadir otro género..."
                        value={newGenreInput}
                        onChange={(e) => setNewGenreInput(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") {
                            e.preventDefault();
                            addGenre();
                          }
                        }}
                      />
                      <button type="button" className="secondary-button btn-xs" onClick={addGenre}>
                        + Añadir
                      </button>
                    </div>
                  </div>
                </div>

                {/* Right: Manga Cover Preview */}
                <div className="wizard-cover-upload-box">
                  <span className="field-label">Portada del Manga</span>
                  <label className="wizard-cover-dropzone">
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      className="visually-hidden"
                      onChange={handleCoverChange}
                    />
                    {mangaCoverPreview ? (
                      <div className="cover-preview-wrapper">
                        <img src={mangaCoverPreview} alt="Preview Portada" />
                        <span className="cover-replace-tag">Clic para cambiar</span>
                      </div>
                    ) : (
                      <div className="cover-placeholder-prompt">
                        <span className="cover-icon">🖼️</span>
                        <span>Sin portada detectada</span>
                        <span className="text-xs muted-text">Clic para seleccionar</span>
                      </div>
                    )}
                  </label>
                </div>
              </div>

              {/* Chapter-based download: plan that groups the chapters into volumes */}
              {chapters.length > 0 && (
                <div className="volume-plan-panel">
                  <div className="volume-plan-header">
                    <h4>
                      {chapters.length} capítulos detectados (
                      {chapterRangeLabel(
                        chapters[0]?.chapterNumber ?? "",
                        chapters[chapters.length - 1]?.chapterNumber ?? ""
                      )}
                      )
                    </h4>
                    <span className="muted-text text-xs">
                      Se agrupan en tomos con los datos de MangaDex y AniList
                    </span>
                  </div>

                  <div className="add-genre-inline">
                    <input
                      type="text"
                      placeholder="URL o ID de MangaDex (opcional, si no encuentra la serie)"
                      value={mangadexInput}
                      onChange={(e) => setMangadexInput(e.target.value)}
                    />
                    <button
                      type="button"
                      className="secondary-button btn-xs"
                      disabled={planMutation.isPending || (!title.trim() && !mangadexInput.trim())}
                      onClick={() => runVolumePlan(title, chapters, mangadexInput)}
                    >
                      {volumePlan ? "Recalcular tomos" : "Calcular tomos"}
                    </button>
                  </div>

                  {planMutation.isPending && (
                    <div className="parsing-status-box">
                      <div className="spinner-sm" />
                      <span>Consultando MangaDex y AniList...</span>
                    </div>
                  )}

                  {planMutation.isError && (
                    <ErrorBox
                      error={planMutation.error}
                      onRetry={() => runVolumePlan(title, chapters, mangadexInput)}
                    />
                  )}

                  {volumePlan && (
                    <div className="volume-plan-result">
                      <p className="text-sm">
                        {volumePlan.mangadex ? (
                          <>
                            Serie en MangaDex:{" "}
                            <a href={volumePlan.mangadex.url} target="_blank" rel="noreferrer">
                              {volumePlan.mangadex.title}
                            </a>
                            {" · "}
                          </>
                        ) : null}
                        {volumePlan.progress.mangadexVolumesMapped} tomos mapeados
                        {volumePlan.progress.mangadexLastMappedChapter
                          ? ` (hasta el cap. ${volumePlan.progress.mangadexLastMappedChapter})`
                          : ""}
                        {volumePlan.progress.anilist
                          ? ` · AniList: ${volumePlan.progress.anilist.status ?? "?"}${
                              volumePlan.progress.anilist.volumes
                                ? `, ${volumePlan.progress.anilist.volumes} tomos`
                                : ""
                            }`
                          : ""}
                      </p>

                      {volumePlan.source === "none" && (
                        <p className="text-sm">
                          No se pudo armar un reparto automático. Pega la URL de MangaDex de la serie y
                          pulsa "Calcular tomos".
                        </p>
                      )}

                      {volumePlan.warnings.length > 0 && (
                        <ul className="volume-plan-warnings">
                          {volumePlan.warnings.map((warning) => (
                            <li
                              key={`${warning.code}-${warning.message}`}
                              className={`plan-warning plan-warning-${warning.severity}`}
                            >
                              {warning.message}
                            </li>
                          ))}
                        </ul>
                      )}

                      {volumePlan.unassignedChapters.length > 0 && (
                        <p className="muted-text text-xs">
                          No se subirán (sin tomo): caps. {volumePlan.unassignedChapters.join(", ")}
                        </p>
                      )}
                    </div>
                  )}
                </div>
              )}

              {/* Volumes detected review */}
              <div className="detected-volumes-section">
                <div className="detected-volumes-header">
                  <h4>
                    Tomos Detectados ({selectedVolumes.length} seleccionados de{" "}
                    {parsedData?.volumes.length || 0})
                  </h4>
                  <span className="muted-text text-xs">
                    Se crearán automáticamente con sus páginas y portadas
                  </span>
                </div>

                <div className="detected-volumes-grid">
                  {parsedData?.volumes.map((vol, idx) => {
                    const isSelected = selectedVolumes.some(
                      (v) => v.folderName === vol.folderName
                    );
                    return (
                      <div
                        key={vol.folderName}
                        className={`detected-vol-card ${isSelected ? "selected" : "deselected"}`}
                        onClick={() => toggleVolumeInclusion(idx)}
                      >
                        <div className="vol-check-indicator">{isSelected ? "✓" : "○"}</div>
                        <div className="vol-card-thumb">
                          {vol.coverPreview ? (
                            <img src={vol.coverPreview} alt={`Cover Vol ${vol.volumeNumber}`} />
                          ) : (
                            <div className="vol-thumb-placeholder">Vol.{vol.volumeNumber}</div>
                          )}
                        </div>
                        <div className="vol-card-info">
                          <span className="vol-card-number">Volumen {vol.volumeNumber}</span>
                          <span className="vol-card-pages">
                            {vol.pageFiles.length} páginas {vol.coverFile ? "+ Cover" : ""}
                          </span>
                          {vol.planInfo && (
                            <>
                              <span className="vol-card-pages">
                                Caps. {chapterRangeLabel(vol.planInfo.firstChapter, vol.planInfo.lastChapter)}{" "}
                                ({vol.planInfo.chapterCount})
                              </span>
                              <span
                                className={`vol-status-badge vol-status-${describeVolumeStatus(vol.planInfo).tone}`}
                                title={describeVolumeStatus(vol.planInfo).detail}
                              >
                                {describeVolumeStatus(vol.planInfo).label}
                              </span>
                            </>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {/* STEP 3: Publishing Progress View */}
          {isPublicationStep && (
            <div className="wizard-step-content publishing-step-view">
              <div className="publishing-card card">
                {job.status === "success" && (
                  <div className="publishing-success-state">
                    <span className="success-icon-large">🎉</span>
                    <h3>¡Manga y Tomos Publicados Exitosamente!</h3>
                    <p className="muted-text">
                      Se han registrado los metadatos, creado las etiquetas y subido todas las imágenes a Cloudflare R2.
                    </p>
                  </div>
                )}
                {isRunning && (
                  <div className="publishing-progress-state">
                    <div className="spinner-md" />
                    <h3>Procesando y Publicando Contenido</h3>
                    <p className="publishing-current-stage">{job.stage}</p>

                    <div className="progress-bar-track">
                      <div className="progress-bar-fill" style={{ width: `${job.progress}%` }} />
                    </div>
                    <span className="progress-percent-label">{job.progress}%</span>
                  </div>
                )}
                {(job.status === "error" || job.status === "cancelled") && (
                  <div className="publishing-progress-state">
                    <h3>
                      {job.status === "error" ? "La publicación falló" : "Publicación cancelada"}
                    </h3>
                    {job.errorMessage && <p className="error-text">{job.errorMessage}</p>}
                    <ul className="upload-consequences">
                      {describeLeftovers(job).map((leftover) => (
                        <li key={leftover}>{leftover}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Modal Footer */}
        <div className="modal-footer">
          {!isPublicationStep && currentStep === 1 && (
            <button type="button" className="ghost-button" onClick={closeWizard}>
              Cancelar
            </button>
          )}

          {!isPublicationStep && currentStep === 2 && (
            <>
              <button
                type="button"
                className="ghost-button"
                onClick={() => setCurrentStep(1)}
              >
                ← Elegir otra carpeta
              </button>
              <button
                type="button"
                className="primary-button btn-gold-glow"
                disabled={!title.trim() || planMutation.isPending}
                onClick={publish}
              >
                🚀 Iniciar Publicación Automática ({selectedVolumes.length} Tomos)
              </button>
            </>
          )}

          {isRunning && (
            <>
              <button type="button" className="danger-button" onClick={requestClose}>
                Cancelar publicación
              </button>
              <button type="button" className="secondary-button" onClick={minimizeWizard}>
                Minimizar y seguir navegando
              </button>
            </>
          )}

          {isPublicationStep && !isRunning && (
            <button type="button" className="primary-button" onClick={closeWizard}>
              Cerrar
            </button>
          )}
        </div>

      </div>

      {isConfirmingClose &&
        (isRunning ? (
          <UploadCloseConfirm
            title="¿Cancelar la publicación?"
            consequences={[
              "La subida se interrumpe y puede quedar parcial.",
              ...describeLeftovers(job),
              "El servidor puede terminar de guardar el envío en curso aunque canceles.",
            ]}
            keepLabel="Seguir subiendo"
            confirmLabel="Cancelar publicación"
            onKeep={() => setIsConfirmingClose(false)}
            onConfirm={() => {
              setIsConfirmingClose(false);
              cancelUpload();
            }}
          />
        ) : (
          <UploadCloseConfirm
            title="¿Descartar esta importación?"
            consequences={[
              "Todavía no se ha subido ni publicado nada.",
              "Se pierden la carpeta seleccionada y los cambios que hiciste en los datos y tomos.",
            ]}
            keepLabel="Seguir editando"
            confirmLabel="Descartar"
            onKeep={() => setIsConfirmingClose(false)}
            onConfirm={closeWizard}
          />
        ))}
    </div>
  );
}

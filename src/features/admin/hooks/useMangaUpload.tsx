import { PropsWithChildren, createContext, useContext, useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { apiClient, ApiError } from "@/lib/apiClient";
import { publishManga, PublishRequest } from "../utils/publishManga";

export type UploadStatus = "idle" | "running" | "success" | "error" | "cancelled";

export interface UploadJob {
  status: UploadStatus;
  title: string;
  stage: string;
  progress: number;
  // Set once the manga exists on the server, which is when an interruption leaves it half done.
  mangaId: string | null;
  volumesDone: number;
  volumesTotal: number;
  errorMessage: string | null;
}

type WizardView = "closed" | "open" | "minimized";

const IDLE_JOB: UploadJob = {
  status: "idle",
  title: "",
  stage: "",
  progress: 0,
  mangaId: null,
  volumesDone: 0,
  volumesTotal: 0,
  errorMessage: null,
};

// How often a running publication checks whether the session needs renewing.
const SESSION_CHECK_MS = 10_000;

// Everything a new or half-published manga can show up in.
const AFFECTED_QUERY_KEYS = [
  "manga-list-admin",
  "manga-list",
  "manga-featured",
  "manga-recent-updates",
  "manga-volumes",
  "tags",
];

type MangaUploadContextValue = {
  job: UploadJob;
  view: WizardView;
  // The manga that finished while the wizard was on screen, so the admin list can select it.
  focusMangaId: string | null;
  openWizard: () => void;
  minimizeWizard: () => void;
  // Also forgets the finished job. Does nothing to a running one.
  closeWizard: () => void;
  startUpload: (request: PublishRequest) => void;
  cancelUpload: () => void;
};

const MangaUploadContext = createContext<MangaUploadContextValue | null>(null);

function describeError(error: unknown): string {
  if (error instanceof ApiError && error.status === 401) {
    return "Tu sesión expiró durante la subida.";
  }
  return error instanceof Error ? error.message : "Error inesperado al publicar";
}

// Owns the publication so it keeps running while the wizard is minimized and the admin browses the app.
export function MangaUploadProvider({ children }: PropsWithChildren) {
  const queryClient = useQueryClient();
  const [job, setJob] = useState<UploadJob>(IDLE_JOB);
  const [view, setView] = useState<WizardView>("closed");
  const [focusMangaId, setFocusMangaId] = useState<string | null>(null);

  const controllerRef = useRef<AbortController | null>(null);
  const viewRef = useRef(view);
  viewRef.current = view;

  const isRunning = job.status === "running";

  // Closing or reloading the tab kills the upload, so the browser asks first.
  useEffect(() => {
    if (!isRunning) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [isRunning]);

  // Uploading the pages of one volume can outlast the session without any new request to renew it.
  useEffect(() => {
    if (!isRunning) return;
    const timer = window.setInterval(() => void apiClient.renewSession(), SESSION_CHECK_MS);
    return () => window.clearInterval(timer);
  }, [isRunning]);

  const refreshLists = () => {
    AFFECTED_QUERY_KEYS.forEach((key) => {
      void queryClient.invalidateQueries({ queryKey: [key] });
    });
  };

  const startUpload = async (request: PublishRequest) => {
    if (controllerRef.current) return;
    const controller = new AbortController();
    controllerRef.current = controller;

    // A cancelled run can still resolve a request later; it must not touch the job anymore.
    const update = (patch: Partial<UploadJob>) => {
      if (controllerRef.current === controller) setJob((current) => ({ ...current, ...patch }));
    };

    setFocusMangaId(null);
    setJob({
      ...IDLE_JOB,
      status: "running",
      title: request.title.trim(),
      volumesTotal: request.volumes.length,
    });

    try {
      const mangaId = await publishManga(request, {
        queryClient,
        signal: controller.signal,
        onProgress: update,
      });
      if (controller.signal.aborted) return;
      if (viewRef.current === "open") setFocusMangaId(mangaId);
      update({ status: "success", progress: 100, stage: "¡Publicación completada con éxito!" });
    } catch (error: unknown) {
      if (controller.signal.aborted) return;
      update({ status: "error", errorMessage: describeError(error) });
    } finally {
      if (controllerRef.current === controller) {
        controllerRef.current = null;
        refreshLists();
      }
    }
  };

  const cancelUpload = () => {
    const controller = controllerRef.current;
    if (!controller) return;
    controller.abort();
    controllerRef.current = null;
    setJob((current) => ({ ...current, status: "cancelled" }));
    refreshLists();
  };

  const closeWizard = () => {
    if (controllerRef.current) return;
    setView("closed");
    setJob(IDLE_JOB);
  };

  const value: MangaUploadContextValue = {
    job,
    view,
    focusMangaId,
    openWizard: () => setView("open"),
    minimizeWizard: () => setView("minimized"),
    closeWizard,
    startUpload: (request) => void startUpload(request),
    cancelUpload,
  };

  return <MangaUploadContext.Provider value={value}>{children}</MangaUploadContext.Provider>;
}

export function useMangaUpload() {
  const context = useContext(MangaUploadContext);
  if (!context) {
    throw new Error("useMangaUpload must be used inside MangaUploadProvider");
  }
  return context;
}

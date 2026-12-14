import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ErrorBox } from "@/components/ErrorBox";
import { Loading } from "@/components/Loading";
import {
  getMangaById,
  getPages,
  getVolumeCompletion,
  markVolumeCompleted,
  saveProgress,
  saveProgressKeepalive
} from "@/features/manga/api";
import {
  endReadingSession,
  endReadingSessionKeepalive,
  startMangaReadingSession
} from "@/features/reading/api";
import { ReaderShell } from "@/features/reader/components/ReaderShell";
import { useReaderHotkeys } from "@/features/reader/hooks/useReaderHotkeys";
import { useAFKTimer } from "@/features/reader/hooks/useAFKTimer";
import { getKindListPath, getReadingDirection } from "@/features/manga/kind";

// Minimum time between two page turns. It only keeps a burst of taps or clicks from flooding the reader:
// XP comes from reading time on the server, so turning pages quickly earns nothing extra.
const NAVIGATION_INTERVAL_MS = 400;

// Progress is sent once the reader rests on a page this long, not on every page turn: each save costs
// the backend several database round trips. Every turn restarts the wait, so a burst of turns becomes
// one request. What is pending is sent when the tab is hidden or the reader is left, so nothing is lost.
const PROGRESS_SAVE_DELAY_MS = 5000;

type ProgressPayload = { mangaId: string; volumeId: string; pageNumber: number };

// Zoom level reached by a double click or double tap, in percent.
const DOUBLE_TAP_ZOOM = 200;
const DOUBLE_TAP_MS = 300;
const DOUBLE_TAP_DISTANCE_PX = 30;
// A touch that moves more than this is a drag, not a tap.
const TAP_MOVE_TOLERANCE_PX = 10;
const TOUCH_DBLCLICK_GUARD_MS = 500;
// Touch page turning follows the reading direction. Manga is read from right to left: a tap on the left
// side of the page, or a swipe from left to right, goes to the next page. Light novels are read from left
// to right, so both are mirrored. Taps in the middle do nothing.
const TAP_ZONE_RATIO = 0.35;
const SWIPE_MIN_DISTANCE_PX = 50;
// A swipe has to be clearly horizontal: its width must exceed its height by this factor.
const SWIPE_HORIZONTAL_FACTOR = 1.5;

export function MangaReaderPage() {
  const navigate = useNavigate();
  const { mangaId = "", volumeId = "", pageNumber = "1" } = useParams();
  const currentPage = useMemo(() => Number(pageNumber) || 1, [pageNumber]);
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [sliderPage, setSliderPage] = useState(currentPage);
  const [isAfkPaused, setIsAfkPaused] = useState(false);
  const [isCoolingDown, setIsCoolingDown] = useState(false);
  const cooldownTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const navigationInFlightRef = useRef(false);
  const queuedPageRef = useRef<number | null>(null);
  const sessionIdRef = useRef<string | null>(null);
  const sessionEndRequestedRef = useRef(false);

  // Same query as the detail page, so it usually comes from the cache. Until it arrives the reader
  // turns pages the manga way.
  const mangaQuery = useQuery({
    queryKey: ["manga-detail", mangaId],
    queryFn: () => getMangaById(mangaId),
    enabled: Boolean(mangaId)
  });
  const direction = getReadingDirection(mangaQuery.data?.kind);

  const pagesQuery = useQuery({
    queryKey: ["manga-pages", mangaId, volumeId],
    queryFn: () => getPages(mangaId, volumeId),
    enabled: Boolean(mangaId && volumeId)
  });

  const imageUrl = useMemo(() => {
    if (!pagesQuery.data) return null;
    const page = pagesQuery.data.find((p) => p.pageNumber === currentPage);
    return page?.imageUrl ?? null;
  }, [pagesQuery.data, currentPage]);

  const preloadUrls = useMemo(() => {
    if (!pagesQuery.data) return [];
    
    // Prefetch 3 pages ahead and 1 page behind using hidden <img> elements.
    // This primes the browser HTTP cache for instantaneous page transitions.
    const urls: string[] = [];
    const targetPages = [currentPage - 1, currentPage + 1, currentPage + 2, currentPage + 3];
    
    for (const target of targetPages) {
      const page = pagesQuery.data.find((p) => p.pageNumber === target);
      if (page?.imageUrl) {
        urls.push(page.imageUrl);
      }
    }
    return urls;
  }, [pagesQuery.data, currentPage]);

  const saveProgressMutation = useMutation({
    mutationFn: saveProgress
  });

  const completionQuery = useQuery({
    queryKey: ["volume-completion", mangaId, volumeId],
    queryFn: () => getVolumeCompletion(mangaId, volumeId),
    enabled: Boolean(mangaId && volumeId)
  });

  const markCompletedMutation = useMutation({
    mutationFn: () => markVolumeCompleted(mangaId, volumeId),
    onSuccess: () => completionQuery.refetch()
  });

  const startSessionMutation = useMutation({
    mutationFn: startMangaReadingSession,
    onSuccess: (id) => setSessionId(id)
  });

  const hasStartedRef = useRef<string | null>(null);

  useEffect(() => {
    if (!mangaId || !volumeId) {
      return;
    }
    const volumeKey = `${mangaId}-${volumeId}`;
    if (hasStartedRef.current === volumeKey) {
      return;
    }
    hasStartedRef.current = volumeKey;

    startSessionMutation.mutate({
      mangaId,
      volumeId,
      pageNumber: currentPage
    });
    // start once per opened volume; progress updates are handled separately
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mangaId, volumeId]);

  useEffect(() => {
    sessionIdRef.current = sessionId;
  }, [sessionId]);

  /**
   * Finalizes the reading session. Uses fetch with { keepalive: true }
   * during page unmount / window close so the request is reliably delivered.
   */
  const endSessionIfNeeded = useCallback((preferKeepalive = false) => {
    const activeSessionId = sessionIdRef.current;
    if (!activeSessionId || sessionEndRequestedRef.current) {
      return;
    }
    sessionEndRequestedRef.current = true;
    if (preferKeepalive) {
      endReadingSessionKeepalive(activeSessionId);
      return;
    }
    void endReadingSession(activeSessionId).catch(() => {
      // Best-effort cleanup: avoid surfacing network abort errors to UI
    });
  }, []);

  /**
   * Automatically ends the reading session when the user has been AFK/idle
   * to avoid inflating reading duration and XP calculations.
   */
  const onAfkExpired = useCallback(() => {
    const activeSessionId = sessionIdRef.current;
    if (activeSessionId && !sessionEndRequestedRef.current) {
      sessionEndRequestedRef.current = true;
      void endReadingSession(activeSessionId).catch(() => {
        // Best-effort: AFK session termination
      });
      setSessionId(null);
      sessionIdRef.current = null;
    }
    setIsAfkPaused(true);
  }, []);

  const { isWarning, secondsRemaining, resetTimer: resetAFKTimer } = useAFKTimer({
    onExpired: onAfkExpired,
    disabled: isAfkPaused,
  });

  useEffect(() => {
    return () => {
      endSessionIfNeeded();
      if (document.fullscreenElement) {
        void document.exitFullscreen().catch(() => {});
      }
    };
  }, [endSessionIfNeeded]);

  useEffect(() => {
    const handlePageHide = () => {
      endSessionIfNeeded(true);
    };

    window.addEventListener("pagehide", handlePageHide);

    return () => {
      window.removeEventListener("pagehide", handlePageHide);
    };
  }, [endSessionIfNeeded]);

  useEffect(() => {
    setSliderPage(currentPage);
    setIsCoolingDown(true);
    if (cooldownTimerRef.current) {
      clearTimeout(cooldownTimerRef.current);
    }
    cooldownTimerRef.current = setTimeout(() => {
      setIsCoolingDown(false);
    }, NAVIGATION_INTERVAL_MS);

    return () => {
      if (cooldownTimerRef.current) {
        clearTimeout(cooldownTimerRef.current);
      }
    };
  }, [currentPage]);

  useEffect(() => {
    const onFullscreenChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener("fullscreenchange", onFullscreenChange);
    return () => document.removeEventListener("fullscreenchange", onFullscreenChange);
  }, []);

  const pageNumbers = pagesQuery.data?.map((item) => item.pageNumber) ?? [];
  const minPage = pageNumbers[0] ?? 1;
  const maxPage = pageNumbers[pageNumbers.length - 1] ?? currentPage;

  const clampPage = useCallback(
    (page: number) => Math.min(maxPage, Math.max(minPage, page)),
    [maxPage, minPage]
  );

  // --- Progress saving: one request per page rested on, forward only, flushed when leaving ---

  const queryClient = useQueryClient();
  const { mutate: mutateProgress } = saveProgressMutation;
  const pendingProgressRef = useRef<ProgressPayload | null>(null);
  const progressTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Highest page already sent for the open volume. The server never moves progress backwards, so going
  // back to a page sends nothing.
  const savedProgressRef = useRef<{ volumeKey: string; page: number } | null>(null);

  const flushProgress = useCallback(
    (mode: "normal" | "leaving" | "keepalive" = "normal") => {
      if (progressTimerRef.current !== null) {
        clearTimeout(progressTimerRef.current);
        progressTimerRef.current = null;
      }
      const pending = pendingProgressRef.current;
      if (!pending) {
        return;
      }
      pendingProgressRef.current = null;

      if (mode === "keepalive") {
        saveProgressKeepalive(pending);
      } else if (mode === "leaving") {
        // The reader is being left and the screens that show progress will ask for it right away,
        // so refresh them once the save has landed.
        void saveProgress(pending)
          .then(() => {
            void queryClient.invalidateQueries({ queryKey: ["manga-progress", pending.mangaId] });
            void queryClient.invalidateQueries({ queryKey: ["continue-reading"] });
          })
          .catch(() => {
            // Best effort: progress is saved again on the next visit.
          });
      } else {
        mutateProgress(pending);
      }
    },
    [mutateProgress, queryClient]
  );

  const queueProgress = useCallback(
    (payload: ProgressPayload, immediately: boolean) => {
      pendingProgressRef.current = payload;
      if (progressTimerRef.current !== null) {
        clearTimeout(progressTimerRef.current);
      }
      if (immediately) {
        flushProgress();
        return;
      }
      progressTimerRef.current = setTimeout(() => flushProgress(), PROGRESS_SAVE_DELAY_MS);
    },
    [flushProgress]
  );

  useEffect(() => {
    if (!mangaId || !volumeId || currentPage < 1) {
      return;
    }

    const volumeKey = `${mangaId}-${volumeId}`;
    const saved = savedProgressRef.current;

    if (!saved || saved.volumeKey !== volumeKey) {
      // First page seen in this volume: register it at once so the volume shows up in the active
      // reading list. Anything still pending belongs to the previous volume.
      flushProgress();
      savedProgressRef.current = { volumeKey, page: currentPage };
      queueProgress({ mangaId, volumeId, pageNumber: currentPage }, true);
      return;
    }

    if (currentPage <= saved.page) {
      return;
    }

    saved.page = currentPage;
    // Reaching the end is sent at once, it decides whether the volume counts as completed.
    const reachedEnd = Boolean(pagesQuery.data) && currentPage >= maxPage;
    queueProgress({ mangaId, volumeId, pageNumber: currentPage }, reachedEnd);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mangaId, volumeId, currentPage]);

  useEffect(() => {
    // A phone can kill a tab that went to the background, so send what is pending as it hides.
    const onVisibilityChange = () => {
      if (document.visibilityState === "hidden") {
        flushProgress("keepalive");
      }
    };
    const onPageHide = () => flushProgress("keepalive");

    document.addEventListener("visibilitychange", onVisibilityChange);
    window.addEventListener("pagehide", onPageHide);

    return () => {
      document.removeEventListener("visibilitychange", onVisibilityChange);
      window.removeEventListener("pagehide", onPageHide);
      flushProgress("leaving");
    };
  }, [flushProgress]);

  const runGoToPage = useCallback(
    (nextPage: number) => {
      const safeNextPage = clampPage(nextPage);
      if (!mangaId || !volumeId || safeNextPage === currentPage) {
        return;
      }

      // The progress itself is saved by the effect that follows the page in the URL.
      if (safeNextPage >= maxPage && !completionQuery.data?.completed) {
        markCompletedMutation.mutate();
      }
      navigate(`/reader/${mangaId}/${volumeId}/${safeNextPage}`);
    },
    [
      clampPage,
      completionQuery.data?.completed,
      currentPage,
      mangaId,
      markCompletedMutation,
      maxPage,
      navigate,
      volumeId
    ]
  );

  const goToPage = useCallback(
    (nextPage: number) => {
      if (isCoolingDown) return;
      const safeNextPage = clampPage(nextPage);
      if (safeNextPage === currentPage) return;
      setSliderPage(safeNextPage);
      runGoToPage(safeNextPage);
    },
    [clampPage, currentPage, isCoolingDown, runGoToPage]
  );

  const goNext = useCallback(() => {
    if (isCoolingDown) return;
    if (currentPage < maxPage) {
      resetAFKTimer();
      goToPage(currentPage + 1);
    }
  }, [currentPage, goToPage, isCoolingDown, maxPage, resetAFKTimer]);

  const goPrev = useCallback(() => {
    if (isCoolingDown) return;
    if (currentPage > minPage) {
      resetAFKTimer();
      goToPage(currentPage - 1);
    }
  }, [currentPage, goToPage, isCoolingDown, minPage, resetAFKTimer]);

  const toggleFullscreen = useCallback(async () => {
    resetAFKTimer();
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
      } else {
        await document.documentElement.requestFullscreen();
      }
    } catch {
      // ignore browser fullscreen API errors
    }
  }, [resetAFKTimer]);

  useReaderHotkeys({
    direction,
    onNext: goNext,
    onPrev: goPrev,
    onToggleFullscreen: () => {
      void toggleFullscreen();
    }
  });

  const [zoom, setZoom] = useState(100);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);
  const dragStartRef = useRef({ startX: 0, startY: 0, panX: 0, panY: 0 });
  const pointerDownRef = useRef<{ x: number; y: number } | null>(null);
  const lastTapRef = useRef<{ time: number; x: number; y: number } | null>(null);
  const lastTouchTimeRef = useRef(0);
  const stageRef = useRef<HTMLDivElement>(null);
  const imageRef = useRef<HTMLImageElement>(null);

  // Keeps the zoomed page covering the stage: on an axis where the scaled page is larger than the
  // stage it cannot be dragged past its edges, otherwise it stays centered.
  const clampPan = (next: { x: number; y: number }, zoomPercent: number) => {
    const stage = stageRef.current;
    const image = imageRef.current;
    if (!stage || !image) return next;

    const scale = zoomPercent / 100;
    const limitX = Math.max(0, (image.offsetWidth * scale - stage.clientWidth) / 2);
    const limitY = Math.max(0, (image.offsetHeight * scale - stage.clientHeight) / 2);
    return {
      x: Math.min(limitX, Math.max(-limitX, next.x)),
      y: Math.min(limitY, Math.max(-limitY, next.y)),
    };
  };

  useEffect(() => {
    setZoom(100);
    setPan({ x: 0, y: 0 });
  }, [currentPage]);

  // Zooms in keeping the tapped point under the finger/cursor, or fits the page back to the screen.
  const toggleZoomAt = (stage: HTMLElement, clientX: number, clientY: number) => {
    if (zoom !== 100) {
      setZoom(100);
      setPan({ x: 0, y: 0 });
      return;
    }

    const rect = stage.getBoundingClientRect();
    const offsetX = clientX - rect.left - rect.width / 2;
    const offsetY = clientY - rect.top - rect.height / 2;
    const factor = 1 - DOUBLE_TAP_ZOOM / 100;
    setZoom(DOUBLE_TAP_ZOOM);
    setPan(clampPan({ x: offsetX * factor, y: offsetY * factor }, DOUBLE_TAP_ZOOM));
  };

  // The latest turn handlers, so a tap that waits for a possible double tap never calls stale ones.
  const turnRef = useRef({ next: goNext, prev: goPrev });
  turnRef.current = { next: goNext, prev: goPrev };
  const pendingTapTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const cancelPendingTap = useCallback(() => {
    if (pendingTapTimerRef.current !== null) {
      clearTimeout(pendingTapTimerRef.current);
      pendingTapTimerRef.current = null;
    }
  }, []);

  useEffect(() => cancelPendingTap, [cancelPendingTap]);
  useEffect(() => {
    cancelPendingTap();
  }, [currentPage, cancelPendingTap]);

  // A single tap turns the page after the double tap window has passed, so a double tap can still zoom
  // without turning pages first.
  const scheduleTapTurn = (stage: HTMLElement, clientX: number) => {
    const rect = stage.getBoundingClientRect();
    const ratio = (clientX - rect.left) / rect.width;
    const forwardOnLeft = direction === "rtl";
    const turn =
      ratio < TAP_ZONE_RATIO
        ? () => (forwardOnLeft ? turnRef.current.next() : turnRef.current.prev())
        : ratio > 1 - TAP_ZONE_RATIO
          ? () => (forwardOnLeft ? turnRef.current.prev() : turnRef.current.next())
          : null;
    if (!turn) return;
    cancelPendingTap();
    pendingTapTimerRef.current = setTimeout(() => {
      pendingTapTimerRef.current = null;
      turn();
    }, DOUBLE_TAP_MS);
  };

  const handleSwipe = (dx: number, dy: number) => {
    if (Math.abs(dx) < SWIPE_MIN_DISTANCE_PX || Math.abs(dx) < Math.abs(dy) * SWIPE_HORIZONTAL_FACTOR) {
      return;
    }
    // A swipe from left to right (dx > 0) goes forward in manga and back in light novels.
    const forward = direction === "rtl" ? dx > 0 : dx < 0;
    if (forward) {
      goNext();
    } else {
      goPrev();
    }
  };

  const handleDoubleClick = (e: React.MouseEvent<HTMLDivElement>) => {
    // Touch double taps are handled on pointer up; ignore the synthetic dblclick that may follow.
    if (Date.now() - lastTouchTimeRef.current < TOUCH_DBLCLICK_GUARD_MS) return;
    toggleZoomAt(e.currentTarget, e.clientX, e.clientY);
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    pointerDownRef.current = { x: e.clientX, y: e.clientY };
    if (zoom <= 100) return;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // The pointer may already be gone; dragging still works without capture.
    }
    setIsDragging(true);
    dragStartRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      panX: pan.x,
      panY: pan.y,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isDragging || zoom <= 100) return;
    const dx = e.clientX - dragStartRef.current.startX;
    const dy = e.clientY - dragStartRef.current.startY;
    setPan(
      clampPan(
        {
          x: dragStartRef.current.panX + dx,
          y: dragStartRef.current.panY + dy,
        },
        zoom
      )
    );
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    setIsDragging(false);
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }

    const down = pointerDownRef.current;
    pointerDownRef.current = null;
    // The mouse uses the native double click event.
    if (e.pointerType === "mouse") return;

    lastTouchTimeRef.current = Date.now();
    const isTap = down !== null && Math.hypot(e.clientX - down.x, e.clientY - down.y) <= TAP_MOVE_TOLERANCE_PX;
    if (!isTap) {
      lastTapRef.current = null;
      cancelPendingTap();
      // While zoomed, a drag moves the page instead of turning it.
      if (down !== null && zoom <= 100) {
        handleSwipe(e.clientX - down.x, e.clientY - down.y);
      }
      return;
    }

    const last = lastTapRef.current;
    const isDoubleTap =
      last !== null &&
      e.timeStamp - last.time <= DOUBLE_TAP_MS &&
      Math.hypot(e.clientX - last.x, e.clientY - last.y) <= DOUBLE_TAP_DISTANCE_PX;
    if (isDoubleTap) {
      lastTapRef.current = null;
      cancelPendingTap();
      toggleZoomAt(e.currentTarget, e.clientX, e.clientY);
    } else {
      lastTapRef.current = { time: e.timeStamp, x: e.clientX, y: e.clientY };
      if (zoom <= 100) {
        scheduleTapTurn(e.currentTarget, e.clientX);
      }
    }
  };

  const handlePointerCancel = () => {
    setIsDragging(false);
    pointerDownRef.current = null;
    lastTapRef.current = null;
    cancelPendingTap();
  };

  const handleResetZoom = useCallback(() => {
    setZoom(100);
    setPan({ x: 0, y: 0 });
  }, []);

  const progressPercent =
    maxPage <= minPage ? 0 : Math.round(((currentPage - minPage) / (maxPage - minPage)) * 100);

  return (
    <ReaderShell
      currentPage={currentPage}
      totalPages={maxPage}
      progressPercent={progressPercent}
      sliderValue={sliderPage}
      isFullscreen={isFullscreen}
      isBusy={isCoolingDown}
      zoom={zoom}
      onZoomChange={(newZoom) => {
        setZoom(newZoom);
        setPan((current) => clampPan(current, newZoom));
      }}
      onResetZoom={handleResetZoom}
      onClose={async () => {
        if (document.fullscreenElement) {
          try {
            await document.exitFullscreen();
          } catch {
            // ignore exit errors
          }
        }
        endSessionIfNeeded(true);
        navigate(`${getKindListPath(mangaQuery.data?.kind ?? "MANGA")}/${mangaId}`);
      }}
      direction={direction}
      onPrev={goPrev}
      onNext={goNext}
      onToggleFullscreen={() => {
        void toggleFullscreen();
      }}
      onSliderChange={(nextPage) => {
        resetAFKTimer();
        void goToPage(nextPage);
      }}
    >
      {pagesQuery.isLoading && <Loading text="Cargando páginas..." />}
      {pagesQuery.isError && (
        <ErrorBox error={pagesQuery.error} onRetry={() => void pagesQuery.refetch()} />
      )}

      <div
        className="reader-stage"
        ref={stageRef}
        onDoubleClick={handleDoubleClick}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerCancel}
        style={{
          cursor: zoom > 100 ? (isDragging ? "grabbing" : "grab") : "zoom-in",
          userSelect: "none",
        }}
      >
        {imageUrl && (
          <div
            className="reader-image-wrap"
            style={{
              transform: `translate3d(${pan.x}px, ${pan.y}px, 0) scale(${zoom / 100})`,
              transformOrigin: "center center",
              transition: isDragging ? "none" : "transform 0.18s cubic-bezier(0.16, 1, 0.3, 1)",
            }}
          >
            <img
              src={imageUrl}
              alt={`Página ${currentPage}`}
              className="reader-image"
              ref={imageRef}
              draggable={false}
            />
          </div>
        )}
      </div>

      {/* Precarga de imágenes ocultas para cachear */}
      <div style={{ display: "none" }} aria-hidden="true">
        {preloadUrls.map((url) => (
          <img key={url} src={url} alt="" />
        ))}
      </div>

      {isWarning && !isAfkPaused && (
        <div className="reader-afk-overlay" role="alertdialog" aria-modal="true" aria-label="Aviso de inactividad">
          <div className="reader-afk-box">
            <p className="reader-afk-title">¿Sigues leyendo?</p>
            <p className="reader-afk-countdown">
              La sesión se pausará en <strong>{secondsRemaining}s</strong>
            </p>
            <button type="button" className="reader-afk-btn" onClick={resetAFKTimer}>
              Sí, continuar
            </button>
          </div>
        </div>
      )}

      {isAfkPaused && (
        <div className="reader-afk-overlay" role="alertdialog" aria-modal="true" aria-label="Sesión pausada">
          <div className="reader-afk-box">
            <p className="reader-afk-title">Sesión pausada</p>
            <p className="reader-afk-text">Tu sesión fue terminada por inactividad. Tu progreso fue guardado.</p>
            <button
              type="button"
              className="reader-afk-btn"
              onClick={() => {
                sessionEndRequestedRef.current = false;
                setIsAfkPaused(false);
                resetAFKTimer();
                startSessionMutation.mutate({ mangaId, volumeId, pageNumber: currentPage });
              }}
            >
              Reanudar lectura
            </button>
          </div>
        </div>
      )}
    </ReaderShell>
  );
}

import { ReactNode, useMemo, useState } from "react";
import type { ReadingDirection } from "@/features/manga/kind";

type ReaderShellProps = {
  currentPage: number;
  totalPages: number;
  progressPercent: number;
  sliderValue: number;
  isFullscreen: boolean;
  isBusy?: boolean;
  // Right to left (manga) by default.
  direction?: ReadingDirection;
  zoom?: number;
  onZoomChange?: (zoom: number) => void;
  onResetZoom?: () => void;
  onClose: () => void;
  onPrev: () => void;
  onNext: () => void;
  onToggleFullscreen: () => void;
  onSliderChange: (nextPage: number) => void;
  children: ReactNode;
};

function clampPage(value: number, minPage: number, maxPage: number) {
  return Math.min(maxPage, Math.max(minPage, Math.round(value)));
}

export function ReaderShell(props: ReaderShellProps) {
  const {
    currentPage,
    totalPages,
    progressPercent,
    sliderValue,
    isFullscreen,
    isBusy = false,
    direction = "rtl",
    zoom = 100,
    onZoomChange,
    onResetZoom,
    onClose,
    onPrev,
    onNext,
    onToggleFullscreen,
    onSliderChange,
    children
  } = props;
  const [showInfo, setShowInfo] = useState(false);
  const minPage = 1;
  const maxPage = Math.max(totalPages, 1);

  const safeCurrent = useMemo(
    () => clampPage(currentPage, minPage, maxPage),
    [currentPage, maxPage]
  );

  const isRightToLeft = direction === "rtl";
  const leftArrow = <polyline points="15 18 9 12 15 6" />;
  const rightArrow = <polyline points="9 18 15 12 9 6" />;

  const nextButton = (
    <button
      type="button"
      className="reader-nav-button"
      onClick={onNext}
      disabled={safeCurrent >= maxPage || isBusy}
      aria-label="Página siguiente"
      title="Página siguiente"
    >
      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{isRightToLeft ? leftArrow : rightArrow}</svg>
    </button>
  );

  const prevButton = (
    <button
      type="button"
      className="reader-nav-button"
      onClick={onPrev}
      disabled={safeCurrent <= minPage || isBusy}
      aria-label="Página anterior"
      title="Página anterior"
    >
      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{isRightToLeft ? rightArrow : leftArrow}</svg>
    </button>
  );

  return (
    <section className="reader-shell" aria-label="Lector">
      <header className="reader-topbar">
        <p className="reader-page-indicator">
          Página <strong>{safeCurrent}</strong> <span style={{ opacity: 0.6 }}>/ {maxPage}</span>
        </p>
        <div className="reader-top-actions">
          <button
            type="button"
            className="reader-icon-button"
            onClick={() => setShowInfo(true)}
            title="Atajos de teclado"
            aria-label="Atajos de teclado"
          >
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="10"/><path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>
          </button>
          <button
            type="button"
            className="reader-icon-button"
            onClick={onToggleFullscreen}
            title={isFullscreen ? "Salir de pantalla completa" : "Pantalla completa"}
            aria-label={isFullscreen ? "Salir de pantalla completa" : "Pantalla completa"}
          >
            {isFullscreen ? (
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M8 3v3a2 2 0 0 1-2 2H3m18 0h-3a2 2 0 0 1-2-2V3m0 18v-3a2 2 0 0 1 2-2h3M3 16h3a2 2 0 0 1 2 2v3"/></svg>
            ) : (
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M8 3H5a2 2 0 0 0-2 2v3m18 0V5a2 2 0 0 0-2-2h-3m0 18h3a2 2 0 0 0 2-2v-3M3 16v3a2 2 0 0 0 2 2h3"/></svg>
            )}
          </button>
          <button type="button" className="reader-close-button" onClick={onClose} title="Cerrar visor">
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ display: "inline-block", verticalAlign: "middle", marginRight: "0.35rem" }}><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
            <span>Salir</span>
          </button>
        </div>
      </header>

      <div className="reader-viewport">{children}</div>

      <footer className="reader-bottombar">
        {/* Manga is read from right to left: the left button goes forward, the right one goes back.
            Light novels are read from left to right, so the buttons swap. */}
        {isRightToLeft ? nextButton : prevButton}
        <div className={`reader-progress-wrap${isBusy ? " is-disabled" : ""}`}>
          <input
            className="reader-progress-input"
            type="range"
            min={minPage}
            max={maxPage}
            step={1}
            value={clampPage(sliderValue, minPage, maxPage)}
            onChange={(event) => onSliderChange(Number(event.target.value))}
            aria-label="Progreso de lectura"
            disabled={isBusy}
          />
          <div className="reader-progress-meta">
            <span>{progressPercent}%</span>
          </div>
        </div>
        {isRightToLeft ? prevButton : nextButton}

        {onZoomChange && (
          <>
            <div className="reader-dock-divider" />
            <div className="reader-zoom-group">
              <button
                type="button"
                className="reader-zoom-btn"
                onClick={() => onZoomChange(Math.max(50, zoom - 25))}
                title="Alejar (-)"
                disabled={zoom <= 50}
                aria-label="Alejar"
              >
                <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true">
                  <path d="M2 6h8" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
                </svg>
              </button>
              <input
                type="range"
                min={50}
                max={300}
                step={5}
                value={zoom}
                onChange={(e) => onZoomChange(Number(e.target.value))}
                className="reader-zoom-slider"
                aria-label="Nivel de zoom"
                title={`Zoom: ${zoom}%`}
              />
              <button
                type="button"
                className="reader-zoom-btn"
                onClick={() => onZoomChange(Math.min(300, zoom + 25))}
                title="Acercar (+)"
                disabled={zoom >= 300}
                aria-label="Acercar"
              >
                <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true">
                  <path d="M2 6h8M6 2v8" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
                </svg>
              </button>
              <button
                type="button"
                className={`reader-zoom-badge${zoom === 100 ? " is-default" : ""}`}
                onClick={onResetZoom}
                title="Doble clic o doble toque en la imagen, o clic aquí, para ajustar a pantalla (100%)"
              >
                {zoom}%
              </button>
            </div>
          </>
        )}
      </footer>

      {showInfo && (
        <div className="reader-info-backdrop" role="dialog" aria-modal="true">
          <div className="reader-info-modal">
            <h2>Atajos y Navegación</h2>
            <ul>
              {isRightToLeft ? (
                <>
                  <li>Flecha izquierda o Espacio: página siguiente. Flecha derecha: página anterior (lectura de derecha a izquierda)</li>
                  <li>En pantalla táctil: tocar el lado izquierdo o deslizar hacia la derecha avanza; tocar el lado derecho o deslizar hacia la izquierda retrocede</li>
                </>
              ) : (
                <>
                  <li>Flecha derecha o Espacio: página siguiente. Flecha izquierda: página anterior (lectura de izquierda a derecha)</li>
                  <li>En pantalla táctil: tocar el lado derecho o deslizar hacia la izquierda avanza; tocar el lado izquierdo o deslizar hacia la derecha retrocede</li>
                </>
              )}
              <li>Doble clic o doble toque: acercar al punto tocado y volver al ajuste de pantalla</li>
              <li>Arrastrar con el mouse o el dedo: desplazar la vista en zoom</li>
              <li>F: entrar / salir de pantalla completa</li>
            </ul>
            <button type="button" className="reader-close-button" onClick={() => setShowInfo(false)}>
              Entendido
            </button>
          </div>
        </div>
      )}
    </section>
  );
}

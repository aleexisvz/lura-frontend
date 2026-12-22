import { useEffect } from "react";

interface UploadCloseConfirmProps {
  title: string;
  consequences: string[];
  keepLabel: string;
  confirmLabel: string;
  onKeep: () => void;
  onConfirm: () => void;
}

export function UploadCloseConfirm({
  title,
  consequences,
  keepLabel,
  confirmLabel,
  onKeep,
  onConfirm,
}: UploadCloseConfirmProps) {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onKeep();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onKeep]);

  return (
    // Clicks must not reach the wizard backdrop underneath.
    <div className="logout-confirm-backdrop" onClick={(e) => e.stopPropagation()}>
      <div className="logout-confirm-dialog upload-confirm-dialog" role="alertdialog" aria-modal="true">
        <h3>{title}</h3>
        <ul className="upload-consequences">
          {consequences.map((consequence) => (
            <li key={consequence}>{consequence}</li>
          ))}
        </ul>
        <div className="logout-confirm-actions">
          {/* Focus starts on the safe choice so a stray Enter does not throw work away. */}
          <button type="button" className="secondary-button" onClick={onKeep} autoFocus>
            {keepLabel}
          </button>
          <button type="button" className="danger-button" onClick={onConfirm}>
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}

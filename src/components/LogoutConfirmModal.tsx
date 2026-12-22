import { useEffect } from "react";

type LogoutConfirmModalProps = {
  isOpen: boolean;
  // Extra consequence of logging out right now.
  warning?: string;
  onCancel: () => void;
  onConfirm: () => void;
};

export function LogoutConfirmModal({ isOpen, warning, onCancel, onConfirm }: LogoutConfirmModalProps) {
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        onCancel();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, onCancel]);

  if (!isOpen) return null;

  return (
    <div className="logout-confirm-backdrop" onClick={onCancel}>
      <div
        className="logout-confirm-dialog"
        onClick={(e) => e.stopPropagation()}
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="logout-confirm-title"
        aria-describedby="logout-confirm-message"
      >
        <h3 id="logout-confirm-title">¿Cerrar sesión?</h3>
        <p id="logout-confirm-message">Tendrás que volver a iniciar sesión para entrar a tu biblioteca.</p>
        {warning && <p className="error-text">{warning}</p>}
        <div className="logout-confirm-actions">
          {/* Focus starts on Cancel so a stray Enter does not log the user out. */}
          <button type="button" className="secondary-button" onClick={onCancel} autoFocus>
            Cancelar
          </button>
          <button type="button" className="danger-button" onClick={onConfirm}>
            Cerrar sesión
          </button>
        </div>
      </div>
    </div>
  );
}

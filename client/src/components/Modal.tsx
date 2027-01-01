import { useEffect, useId, useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { XIcon } from "lucide-react";

type ModalProps = {
  children: ReactNode;
  onClose: () => void;
  background: boolean;
  lightbox: boolean;
  title?: string;
};

export default function Modal({ children, onClose, background, lightbox, title }: ModalProps) {
  const titleId = useId();
  const dialogRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const prevOverflow = document.body.style.overflow;
    const prevFocused = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    document.body.style.overflow = "hidden";
    dialogRef.current?.focus();

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", handleKeyDown);
      prevFocused?.focus();
    };
  }, [onClose]);

  const modalRoot = document.getElementById("modal-root") ?? document.body;

  return createPortal(
    <div
      className="modal-backdrop"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby={title ? titleId : undefined}
      aria-label={title ? undefined : "Dialog"}
    >
      <div
        ref={dialogRef}
        tabIndex={-1}
        className={`${background ? "card card--flush" : "panel"} ${lightbox ? "modal-dialog--lightbox" : "modal-dialog"}`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-dialog__header">
          <h2 id={title ? titleId : undefined} className="modal-dialog__title">
            {title}
          </h2>
          <button type="button" aria-label="Close modal" onClick={onClose} className="btn--icon btn--icon-primary">
            <XIcon size={20} aria-hidden="true" />
          </button>
        </div>
        {children}
      </div>
    </div>,
    modalRoot,
  );
}

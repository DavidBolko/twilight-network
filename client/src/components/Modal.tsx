import { useEffect, type ReactNode } from "react";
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
  useEffect(() => {
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [onClose]);

  const modalRoot = document.getElementById("modal-root") ?? document.body;

  return createPortal(
    <div
      className="modal-backdrop"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={title ?? "Dialog"}
    >
      <div
        className={`${background ? "card card--flush" : "panel"} ${lightbox ? "modal-dialog--lightbox" : "modal-dialog"}`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-dialog__header">
          <p className="modal-dialog__title">{title}</p>
          <button type="button" aria-label="Close modal" onClick={onClose} className="btn--icon btn--icon-primary">
            <XIcon size={20} />
          </button>
        </div>
        {children}
      </div>
    </div>,
    modalRoot,
  );
}

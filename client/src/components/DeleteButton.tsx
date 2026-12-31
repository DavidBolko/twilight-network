import { TrashIcon } from "lucide-react";
import Modal from "./Modal";
import { useState, type SyntheticEvent } from "react";

interface DeleteButtonProps {
  onConfirm: () => Promise<void> | void;
  isAuthor: boolean;
}

export const DeleteButton = ({ onConfirm, isAuthor }: DeleteButtonProps) => {
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!isAuthor) return null;

  const handleConfirm = async (e: SyntheticEvent) => {
    e.stopPropagation();
    if (pending) return;

    setPending(true);
    setError(null);
    try {
      await onConfirm();
      setOpen(false);
    } catch {
      setError("Delete failed. Please try again.");
    } finally {
      setPending(false);
    }
  };

  return (
    <>
      <button
        type="button"
        aria-label="Delete"
        className="action-pill action-pill--danger"
        onClick={(e) => {
          e.stopPropagation();
          setError(null);
          setOpen(true);
        }}
      >
        <TrashIcon size={15} strokeWidth={1.85} />
      </button>

      {open && (
        <Modal onClose={() => !pending && setOpen(false)} background={true} lightbox={false} title="Confirm Delete">
          <div className="p-4 stack stack--lg">
            <h2 className="text-lg font-semibold">Do you really want to delete?</h2>
            <p className="text-sm muted">This can't be undone.</p>
            {error && <p className="form-error">{error}</p>}
            <div className="cluster cluster--end">
              <button type="button" className="btn" onClick={() => setOpen(false)} disabled={pending}>
                Cancel
              </button>
              <button type="button" className="btn btn--danger" onClick={handleConfirm} disabled={pending}>
                {pending ? "Removing..." : "Remove"}
              </button>
            </div>
          </div>
        </Modal>
      )}
    </>
  );
};

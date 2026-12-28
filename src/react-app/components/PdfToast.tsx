import { useEffect } from "react";

/**
 * Centered completion card for PDF actions. Replaces inline notes so the
 * result is unmistakable on both PWA and native shells. Auto-dismisses after
 * 4.5s; can be closed manually.
 */
export function PdfToast({ message, onClose }: { message: string | null; onClose: () => void }) {
  useEffect(() => {
    if (!message) return;
    const timer = setTimeout(onClose, 4500);
    return () => clearTimeout(timer);
  }, [message, onClose]);

  if (!message) return null;

  return (
    <div className="pdf-toast" role="status" aria-live="polite">
      <span>{message}</span>
      <button type="button" className="pdf-toast-close" onClick={onClose} aria-label="Dismiss">
        ×
      </button>
    </div>
  );
}

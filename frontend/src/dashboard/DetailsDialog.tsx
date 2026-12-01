import { useId, useLayoutEffect, useRef } from "react";
import type { ReactNode } from "react";
import { X } from "lucide-react";

export function DetailsDialog({ title, subtitle, onDismiss, children }: {
  title: string;
  subtitle?: ReactNode;
  onDismiss: () => void;
  children: ReactNode;
}) {
  const titleId = useId();
  const dialogRef = useRef<HTMLDialogElement>(null);

  useLayoutEffect(() => {
    const dialog = dialogRef.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);

  function dismiss() {
    dialogRef.current?.close();
    onDismiss();
  }

  return (
    <dialog
      className="panel details-dialog"
      ref={dialogRef}
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        dismiss();
      }}
    >
      <div className="panel-header details-dialog-header">
        <div>
          <h3 id={titleId}>{title}</h3>
          {subtitle && <p>{subtitle}</p>}
        </div>
        <button type="button" className="button" onClick={dismiss}>
          <X size={16} aria-hidden="true" />
          Close
        </button>
      </div>
      <div className="details-dialog-body">{children}</div>
    </dialog>
  );
}

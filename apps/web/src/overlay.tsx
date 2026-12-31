import { type ReactNode, useEffect, useId, useRef, useState } from "react";
import { Icon } from "./icons";

/** A button that opens a small panel. Closes on Escape, outside clicks and `close`. */
export function Popover({
  label,
  className,
  title,
  isDisabled = false,
  children,
}: {
  label: ReactNode;
  className: string;
  /** Accessible name of the panel, and of the button when it only has an icon. */
  title: string;
  isDisabled?: boolean;
  children: (close: () => void) => ReactNode;
}) {
  const [isOpen, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const id = useId();

  useEffect(() => {
    if (!isOpen) return;
    const panel = root.current?.querySelector<HTMLElement>(".panel");
    panel?.querySelector<HTMLElement>("button, input")?.focus();
    // All of it, not only the first control.
    panel?.scrollIntoView({ block: "nearest" });
    const onPointer = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      setOpen(false);
      button.current?.focus();
    };
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [isOpen]);

  const close = () => {
    setOpen(false);
    button.current?.focus();
  };

  return (
    <div className="popover" ref={root}>
      <button
        type="button"
        ref={button}
        className={className}
        disabled={isDisabled}
        aria-expanded={isOpen}
        aria-controls={isOpen ? id : undefined}
        aria-label={typeof label === "string" ? undefined : title}
        onClick={() => setOpen(!isOpen)}
      >
        {label}
      </button>
      {isOpen && (
        <section className="panel" id={id} aria-label={title}>
          {children(close)}
        </section>
      )}
    </div>
  );
}

/** A modal dialog. The browser handles focus, Escape and the backdrop. */
export function Dialog({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  useEffect(() => {
    const dialog = ref.current;
    if (dialog && !dialog.open) dialog.showModal();
  }, []);
  return (
    <dialog ref={ref} aria-labelledby={id} onClose={onClose}>
      <header className="dialog-head">
        <h2 id={id}>{title}</h2>
        <button
          type="button"
          className="btn quiet icon-only"
          aria-label="Close"
          onClick={() => ref.current?.close()}
        >
          <Icon name="close" />
        </button>
      </header>
      {children}
    </dialog>
  );
}

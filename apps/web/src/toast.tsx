import { type ReactNode, useEffect } from "react";
import { Icon } from "./icons";

const SHOWN_MS = 2500;

/** A short confirmation at the bottom of the screen, also announced. */
export function Toast({ children, onDone }: { children: ReactNode; onDone: () => void }) {
  const isShown = Boolean(children);
  useEffect(() => {
    if (!isShown) return;
    const timer = setTimeout(onDone, SHOWN_MS);
    return () => clearTimeout(timer);
  }, [isShown, onDone]);
  return (
    <div className="toast-area" role="status">
      {isShown && (
        <div className="toast">
          <Icon name="check" />
          {children}
        </div>
      )}
    </div>
  );
}

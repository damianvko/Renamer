import { useLayoutEffect, useRef } from "react";
import type { ReactNode } from "react";

const focusableSelector = 'a[href], button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])';

export function Modal({ children, className, backdropClassName = "", label, labelledBy, onClose }: {
  children: ReactNode;
  className: string;
  backdropClassName?: string;
  label?: string;
  labelledBy?: string;
  onClose: () => void;
}) {
  const dialogRef = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useLayoutEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const controls = () => Array.from(dialog.querySelectorAll<HTMLElement>(focusableSelector))
      .filter((element) => element.getClientRects().length > 0 && !element.closest("[inert]"));
    const focusInitial = () => (dialog.querySelector<HTMLElement>("[data-modal-initial-focus]") ?? controls()[0] ?? dialog).focus();

    focusInitial();
    const onFocus = (event: FocusEvent) => {
      if (event.target instanceof Node && !dialog.contains(event.target)) focusInitial();
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        onCloseRef.current();
      } else if (event.key === "Tab") {
        const items = controls();
        const index = items.indexOf(document.activeElement as HTMLElement);
        if (!items.length) {
          event.preventDefault();
          dialog.focus();
        } else if (index < 0 || (event.shiftKey && index === 0) || (!event.shiftKey && index === items.length - 1)) {
          event.preventDefault();
          items[event.shiftKey ? items.length - 1 : 0].focus();
        }
      }
    };
    document.addEventListener("focusin", onFocus);
    document.addEventListener("keydown", onKeyDown, true);
    return () => {
      document.removeEventListener("focusin", onFocus);
      document.removeEventListener("keydown", onKeyDown, true);
      if (previousFocus?.isConnected && !previousFocus.matches(":disabled")) previousFocus.focus();
      else document.querySelector<HTMLElement>("[data-modal-focus-fallback]")?.focus();
    };
  }, []);

  return <div className={`modal-backdrop ${backdropClassName}`} role="presentation" onMouseDown={onClose}>
    <div className={className} ref={dialogRef} role="dialog" aria-modal="true" aria-label={label} aria-labelledby={labelledBy} tabIndex={-1} onMouseDown={(event) => event.stopPropagation()}>
      {children}
    </div>
  </div>;
}

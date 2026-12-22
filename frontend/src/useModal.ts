import { useLayoutEffect, useRef, type KeyboardEvent } from "react";

// Avoid letting workspace shortcuts act on the document behind a modal.
export function modalOpen() {
  return document.querySelector(".modal-scrim") !== null;
}

export function useModal<T extends HTMLElement>(open: boolean, dismiss: () => void) {
  const ref = useRef<T>(null);
  useLayoutEffect(() => {
    const panel = ref.current;
    if (!open || !panel) return;
    const previous = document.activeElement;
    panel.querySelector<HTMLElement>("[data-initial-focus]")?.focus({ preventScroll: true });
    return () => {
      if (previous instanceof HTMLElement && previous.isConnected &&
          (panel.contains(document.activeElement) || document.activeElement === document.body))
        previous.focus({ preventScroll: true });
    };
  }, [open]);

  function onKeyDown(event: KeyboardEvent<T>) {
    if (event.defaultPrevented || event.nativeEvent.isComposing) return;
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      dismiss();
    } else if (event.key === "Tab") {
      const items = Array.from(event.currentTarget.querySelectorAll<HTMLElement>(
        "button:enabled, input:enabled, select:enabled, textarea:enabled, a[href], [tabindex]",
      )).filter(item => item.tabIndex >= 0 && item.getClientRects().length);
      const index = items.indexOf(document.activeElement as HTMLElement);
      if (index < 0 || index === (event.shiftKey ? 0 : items.length - 1)) {
        event.preventDefault();
        items[event.shiftKey ? items.length - 1 : 0]?.focus();
      }
    }
  }

  return { ref, onKeyDown, role: "dialog", "aria-modal": true } as const;
}

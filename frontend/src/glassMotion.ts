export const viewFadeTransition = { duration: .19, ease: [.22, 1, .36, 1] } as const;
export const glassFade = {
  transition: viewFadeTransition,
  initial: { "--lg-strength": 0 },
  animate: { "--lg-strength": 1 },
  exit: { "--lg-strength": 0, transition: { duration: .12 } },
};

// Reveal the library from its anchor downwards. Keep the panel's size fixed
// so position, keyboard focus and scroll bounds do not move under the pointer.
export const libraryReveal = {
  initial: { clipPath: "inset(-24px -40px 100% -40px)", opacity: 0 },
  animate: { clipPath: "inset(-24px -40px -48px -40px)", opacity: 1 },
  transition: { duration: .34, ease: [.28, .58, .42, 1], opacity: { duration: .09 } },
  exit: { opacity: 0, transition: { duration: .1 } },
} as const;

export function menuReveal(enabled: boolean, above = false) {
  const closed = { opacity: 0, y: above ? 5 : -5, scale: .97 };
  return {
    initial: enabled ? closed : (false as const),
    animate: { opacity: 1, y: 0, scale: 1 },
    exit: enabled ? { ...closed, transition: { duration: .12 } } : { opacity: 1 },
    transition: enabled ? { type: "spring" as const, stiffness: 345, damping: 29 } : { duration: 0 },
  };
}

export function glassSlide(offset: number) {
  return {
    transition: viewFadeTransition,
    initial: { ...glassFade.initial, y: offset },
    animate: { ...glassFade.animate, y: 0 },
    exit: { ...glassFade.exit, y: offset },
  };
}

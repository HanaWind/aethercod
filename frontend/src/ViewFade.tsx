import { motion, useIsPresent, type MotionProps } from "framer-motion";
import type { ReactNode } from "react";
import { viewFadeTransition } from "./glassMotion";

type ViewAnimation = Pick<MotionProps, "initial" | "animate" | "exit" | "transition">;

// Only the content surfaces consume these values. Fading an ancestor would
// isolate the glass from its backdrop and also animate the toolbar.
function contentFade(property: "--page-opacity" | "--section-opacity"): ViewAnimation {
  const hidden = { [property]: 0 };
  return {
    initial: hidden,
    animate: { [property]: 1 },
    exit: { ...hidden, transition: { duration: 0.09, ease: "easeIn" } },
    transition: viewFadeTransition,
  };
}

export const pageFade = contentFade("--page-opacity");
export const sectionFade = contentFade("--section-opacity");

export default function ViewFade({
  as = "div",
  children,
  className,
  motionEnabled,
  animation,
}: {
  as?: "main" | "div";
  children: ReactNode;
  className?: string;
  motionEnabled: boolean;
  animation: ViewAnimation;
}) {
  const isPresent = useIsPresent();
  const Container = as === "main" ? motion.main : motion.div;

  return (
    <Container
      className={className}
      inert={!isPresent}
      initial={motionEnabled ? animation.initial : false}
      animate={animation.animate}
      exit={motionEnabled ? animation.exit : undefined}
      transition={motionEnabled ? animation.transition : { duration: 0 }}
    >
      {children}
    </Container>
  );
}

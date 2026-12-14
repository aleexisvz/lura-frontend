import { useEffect } from "react";
import type { ReadingDirection } from "@/features/manga/kind";

type ReaderHotkeysOptions = {
  direction: ReadingDirection;
  onNext: () => void;
  onPrev: () => void;
  onToggleFullscreen: () => void;
};

function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName.toLowerCase();
  return tag === "input" || tag === "textarea" || tag === "select" || target.isContentEditable;
}

export function useReaderHotkeys(options: ReaderHotkeysOptions) {
  const { direction, onNext, onPrev, onToggleFullscreen } = options;

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || isTypingTarget(event.target)) {
        return;
      }

      // Manga is read from right to left, so the left arrow goes forward, like a tap on the left side.
      // Light novels are read from left to right, so the right arrow goes forward.
      if (event.key === "ArrowLeft") {
        event.preventDefault();
        if (direction === "rtl") onNext();
        else onPrev();
        return;
      }

      if (event.key === "ArrowRight") {
        event.preventDefault();
        if (direction === "rtl") onPrev();
        else onNext();
        return;
      }

      if (event.key === " " || event.code === "Space") {
        event.preventDefault();
        onNext();
        return;
      }

      if (event.key.toLowerCase() === "f") {
        event.preventDefault();
        onToggleFullscreen();
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [direction, onNext, onPrev, onToggleFullscreen]);
}

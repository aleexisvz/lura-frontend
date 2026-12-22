import { useLayoutEffect, useRef, useState } from "react";

interface ExpandableTextProps {
  text: string;
}

// Long text clipped to a few lines, with a toggle that only shows when something is hidden.
// Line breaks in the text are kept.
export function ExpandableText({ text }: ExpandableTextProps) {
  const textRef = useRef<HTMLParagraphElement>(null);
  const [isExpanded, setIsExpanded] = useState(false);
  const [isOverflowing, setIsOverflowing] = useState(false);

  // The number of lines depends on the width, so measure again when it changes.
  useLayoutEffect(() => {
    const element = textRef.current;
    if (!element || isExpanded) return;

    const measure = () => setIsOverflowing(element.scrollHeight > element.clientHeight + 1);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [text, isExpanded]);

  const className = [
    "expandable-text",
    isExpanded ? "" : "is-collapsed",
    !isExpanded && isOverflowing ? "has-fade" : "",
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <div className={className}>
      <p ref={textRef}>{text}</p>
      {isOverflowing && (
        <button
          type="button"
          className="expandable-text-toggle"
          onClick={() => setIsExpanded((value) => !value)}
          aria-expanded={isExpanded}
        >
          {isExpanded ? "Show less" : "Show more"}
        </button>
      )}
    </div>
  );
}

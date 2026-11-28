/** The mark for anything an AI model does in Prach: a four-point star with a slow golden shimmer. */
export function AiMark({ label = "AI", size = "sm", className = "" }: { label?: string | null; size?: "sm" | "xs"; className?: string }) {
  return (
    <span className={`ai-mark ${size === "xs" ? "ai-mark-xs" : ""} ${className}`} title="Made with AI">
      <svg viewBox="0 0 24 24" aria-hidden>
        <path d="M12 1.5c.6 5.4 4.1 8.9 9.5 9.5-5.4.6-8.9 4.1-9.5 9.5-.6-5.4-4.1-8.9-9.5-9.5 5.4-.6 8.9-4.1 9.5-9.5Z" />
      </svg>
      {label && <span>{label}</span>}
    </span>
  );
}

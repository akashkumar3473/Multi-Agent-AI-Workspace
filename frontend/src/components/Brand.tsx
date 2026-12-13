export function Mark({ size = 32 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 40 40" fill="none" aria-hidden="true">
      <rect width="40" height="40" rx="11" fill="#123f33" />
      <path fill="#d4ff96" d="m20 6 14 8-14 8-14-8z" />
      <path
        d="m7 20 13 7 13-7M7 26l13 7 13-7"
        stroke="#d4ff96"
        strokeWidth="2.4"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function Brand() {
  return (
    <span className="brand">
      <Mark />
      CodeForge <span>AI</span>
    </span>
  );
}

export function BrainMark({
  size = 20,
  className,
}: {
  size?: number;
  className?: string;
}) {
  return (
    <svg
      viewBox="0 0 512 512"
      width={size}
      height={size}
      className={className}
      aria-hidden="true"
    >
      <defs>
        <marker
          id="bm-arr"
          markerWidth="6"
          markerHeight="5"
          refX="4.6"
          refY="2.5"
          orient="auto"
        >
          <path d="M0 0.7 L5.2 2.5 L0 4.3 Z" fill="#e0a23b" />
        </marker>
      </defs>
      <rect width="512" height="512" rx="112" fill="#0e1014" />
      <g
        stroke="#f4f4f5"
        strokeWidth="16"
        fill="none"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <ellipse cx="256" cy="184" rx="96" ry="38" />
        <path d="M160 184 V322 C160 349 352 349 352 322 V184" />
      </g>
      <g stroke="#e0a23b" strokeWidth="12" fill="none" strokeLinecap="round">
        <path d="M 118 362 A 198 130 0 0 1 352 124" markerEnd="url(#bm-arr)" />
        <path d="M 394 150 A 198 130 0 0 1 160 388" markerEnd="url(#bm-arr)" />
      </g>
    </svg>
  );
}

interface AimbookLogoProps {
  size?: number;
  showText?: boolean;
  className?: string;
}

export function AimbookLogo({ size = 28, showText = true, className = '' }: AimbookLogoProps) {
  return (
    <span className={`inline-flex items-center gap-2.5 select-none ${className}`}>
      <svg
        width={size}
        height={size}
        viewBox="0 0 64 64"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        className="shrink-0"
      >
        <rect width="64" height="64" rx="16" fill="#0F172A" />
        {/* Stylized compass-wing A emblem */}
        <path
          d="M15 44L32 13L49 44H40.5L32 27.5L23.5 44H15Z"
          fill="#FFFFFF"
        />
        {/* Target sight / horizon bar */}
        <rect x="24" y="45.5" width="16" height="5" rx="2.5" fill="#3B82F6" />
        {/* Aim dot */}
        <circle cx="32" cy="36.5" r="3.5" fill="#3B82F6" />
      </svg>
      {showText && (
        <span className="font-display text-lg font-bold tracking-tight text-slate-900">
          Aimbook
        </span>
      )}
    </span>
  );
}

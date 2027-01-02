type BrandMarkProps = {
  size?: number;
};

/**
 * Daymark mark: a rising sun over a horizon. Inherits the theme accent through
 * `currentColor`, so it follows the daily background-derived palette.
 */
export function BrandMark({ size = 22 }: BrandMarkProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M4 17.5h16" />
      <path d="M7.5 17.5a4.5 4.5 0 0 1 9 0" />
      <path d="M12 4.8v2.3" />
      <path d="M5.7 8.1l1.6 1.6" />
      <path d="M18.3 8.1l-1.6 1.6" />
      <circle cx="12" cy="13.2" r="0.9" fill="currentColor" stroke="none" />
    </svg>
  );
}

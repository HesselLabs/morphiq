export function BrandMark({ size = 22 }: { size?: number }) {
  return (
    <svg
      className="brand-mark"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      aria-hidden="true"
    >
      <circle cx="12" cy="5" r="3.2" />
      <circle cx="19" cy="12" r="3.2" />
      <circle cx="12" cy="19" r="3.2" />
      <circle cx="5" cy="12" r="3.2" />
      <path d="M10.5 7.7 8 10.4m5.5-2.7 2.6 2.6m0 3.4-2.6 2.6m-3-8.6 3 8.6m-5.4-2.5 2.4 2.5" />
    </svg>
  );
}

/** Clean brand mark: serving cloche + subtle accent dot (Cravely AI · Twiggy Genie) */
export function BrandMark({ size = 'md' }: { size?: 'sm' | 'md' }) {
  const cls = size === 'sm' ? 'h-7 w-7' : 'h-9 w-9';
  return (
    <div
      className={`${cls} rounded-xl bg-gradient-to-br from-[#0d55d4] to-[#07327c] flex items-center justify-center shadow-sm shrink-0`}
    >
      <svg
        viewBox="0 0 24 24"
        fill="none"
        className={size === 'sm' ? 'h-4 w-4' : 'h-5 w-5'}
        aria-hidden="true"
      >
        <path
          d="M12 5.5v1.5M5.5 16.5a6.5 6.5 0 0 1 13 0M4 16.5h16M6.5 19h11"
          stroke="#ffffff"
          strokeWidth="1.9"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <circle cx="12" cy="4.75" r="1.25" fill="#74a4e4" />
      </svg>
    </div>
  );
}


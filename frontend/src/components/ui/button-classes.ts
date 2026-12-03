// Our button. Seven looks (variant) x three sizes. Tight 6 px corners, no shadow, 150 ms colour
// transitions (design 06-lovable-design §3).
//  primary      zellige green: the normal call to action (AA contrast with white text)
//  brand        zellige red: ONLY for "Sell an item" — at most one red call to action per screen
//  secondary    white with a thin grey border (the quiet second choice)
//  ghost        no background (toolbars, menus)
//  danger       destructive actions — always with a word, never colour alone
//  light        white button on dark surfaces
//  heroOutline  see-through button with a white border, ON the hero photo (beside a primary one)
// To add a variant: add one line to `variants` and it appears in the type.
const variants = {
  primary: 'bg-green-700 text-white hover:bg-green-600',
  brand: 'bg-red-600 text-white hover:bg-red-700',
  secondary: 'border border-line bg-white text-ink hover:border-ink/40 hover:bg-surface',
  ghost: 'text-text hover:bg-green-50 hover:text-green-700',
  danger: 'bg-danger text-white hover:bg-danger/90',
  light: 'bg-white text-ink hover:bg-green-50',
  heroOutline: 'border border-white/60 bg-ink/40 text-white backdrop-blur-sm hover:bg-ink/60',
};

const sizes = {
  sm: 'min-h-9 px-3 text-sm',
  md: 'min-h-10 px-4 text-sm',
  lg: 'min-h-11 px-7 text-base',
};

export type ButtonVariant = keyof typeof variants;
export type ButtonSize = keyof typeof sizes;

// Shared by Button and ButtonLink so a link can look exactly like a button.
export function buttonClasses(variant: ButtonVariant = 'primary', size: ButtonSize = 'md') {
  return `inline-flex items-center justify-center gap-2 rounded-md font-medium transition-colors duration-150 disabled:cursor-not-allowed disabled:opacity-60 ${variants[variant]} ${sizes[size]}`;
}

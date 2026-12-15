import { cva } from "class-variance-authority";

export const buttonVariants = cva(
  // Lot P2 — base PARTAGÉE avec `ds/Button.tsx` : même focus plein
  // (ring-ring, plus de /70), même transition, même état désactivé (45 %),
  // même padding gap. Toute évolution doit être reportée dans les deux fichiers.
  "inline-flex select-none items-center justify-center gap-2 whitespace-nowrap font-medium transition-[background-color,color,box-shadow,transform,opacity] duration-[var(--motion-quick)] ease-[var(--ease-out)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-bg active:scale-[0.98] motion-reduce:transition-none motion-reduce:active:scale-100 disabled:pointer-events-none disabled:opacity-45",
  {
    variants: {
      variant: {
        // Variantes alignées sur `ds/Button.tsx` : mêmes jetons sémantiques.
        default: "bg-primary text-primary-fg hover:bg-[var(--button-primary-hover)]",
        secondary:
          "border border-border bg-card text-fg shadow-[var(--shadow-border)] hover:bg-secondary hover:shadow-[var(--shadow-soft)]",
        ghost: "border border-transparent bg-transparent text-fg hover:bg-secondary",
        outline: "shadow-[var(--shadow-border)] text-fg hover:bg-secondary",
        danger:
          "border border-transparent bg-[var(--tone-danger)] text-[var(--tone-danger-fg)] shadow-[var(--shadow-border)] hover:bg-[var(--button-danger-hover)]",
        paper: "bg-paper text-paper-fg hover:opacity-95",
      },
      size: {
        default: "h-11 rounded-[var(--radius-md)] px-4 text-sm",
        // Lot P2 accessibilité : cible tactile ≥ 44 px pour `sm` aussi.
        sm: "h-11 rounded-[var(--radius-sm)] px-3 text-sm",
        lg: "h-12 rounded-[var(--radius-lg)] px-6 text-base",
        icon: "size-11 rounded-[var(--radius-md)]",
        pill: "h-10 rounded-full px-4 text-sm",
      },
    },
    defaultVariants: { variant: "default", size: "default" },
  },
);

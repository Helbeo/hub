import { Button as ButtonPrimitive } from "@base-ui/react/button"
import { cva, type VariantProps } from "class-variance-authority"
import { cn } from "cn"

// Boutons de la DA (docs/DESIGN.md §6). Un seul bouton `default` (or) par écran.
//   default     : action principale, fond or, texte encre
//   outline     : bouton secondaire, bordure --kl-line-strong
//   secondary   : variante pleine discrète (surface 2)
//   ghost       : bouton discret, texte secondaire
//   destructive : texte et bordure --kl-danger, jamais un rouge plein (toujours avec confirmation)
//   link        : lien texte or, souligné au survol
// Zones tactiles de 44 px minimum ; `lg` = 52 px (bouton principal sur mobile).
const buttonVariants = cva(
  "group/button inline-flex shrink-0 items-center justify-center rounded-kl-control border border-transparent bg-clip-padding text-center text-base leading-tight font-semibold transition-colors outline-none select-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-kl-focus active:not-aria-[haspopup]:translate-y-px disabled:pointer-events-none disabled:opacity-50 aria-invalid:border-kl-danger [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-5",
  {
    variants: {
      variant: {
        default: "bg-kl-accent text-kl-on-accent hover:bg-kl-accent-hover",
        outline:
          "border-kl-line-strong bg-transparent text-kl-text hover:bg-kl-surface-2 aria-expanded:bg-kl-surface-2",
        secondary:
          "bg-kl-surface-2 text-kl-text hover:bg-kl-line aria-expanded:bg-kl-line",
        ghost:
          "bg-transparent text-kl-text-2 underline-offset-4 hover:text-kl-text hover:underline aria-expanded:text-kl-text",
        destructive:
          "border-kl-danger/60 bg-transparent text-kl-danger hover:border-kl-danger hover:bg-kl-danger/10",
        link: "text-kl-accent-text underline-offset-4 hover:underline",
      },
      size: {
        default:
          "min-h-11 gap-2 px-4 py-2 has-data-[icon=inline-end]:pr-3 has-data-[icon=inline-start]:pl-3",
        xs: "min-h-11 gap-1 px-2 py-2 text-[13px] [&_svg:not([class*='size-'])]:size-4",
        sm: "min-h-11 gap-1.5 px-3 py-2 text-sm [&_svg:not([class*='size-'])]:size-4",
        lg: "min-h-[52px] gap-2 px-5 py-3 text-[17px]",
        icon: "size-11",
        "icon-xs": "size-11 [&_svg:not([class*='size-'])]:size-4",
        "icon-sm": "size-11",
        "icon-lg": "size-[52px]",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  }
)

function Button({
  className,
  variant = "default",
  size = "default",
  ...props
}: ButtonPrimitive.Props & VariantProps<typeof buttonVariants>) {
  return (
    <ButtonPrimitive
      data-slot="button"
      className={cn(buttonVariants({ variant, size, className }))}
      {...props}
    />
  )
}

export { Button, buttonVariants }

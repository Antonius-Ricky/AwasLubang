import Link from "next/link";
import type { ComponentProps, ReactNode } from "react";

type Variant = "primary" | "secondary" | "ghost";
type Size = "md" | "lg";

const base =
  "inline-flex items-center justify-center gap-2 rounded-sign font-display font-bold uppercase tracking-wide " +
  "transition-[transform,background-color,color,border-color] duration-150 active:translate-y-px " +
  "disabled:pointer-events-none disabled:opacity-50";

const variants: Record<Variant, string> = {
  primary: "bg-signal text-asphalt hover:bg-ivory",
  secondary: "border-2 border-ivory text-ivory hover:border-signal hover:text-signal",
  ghost: "text-ivory hover:text-signal",
};

const sizes: Record<Size, string> = {
  md: "h-10 px-4 text-base",
  lg: "h-13 px-6 text-lg",
};

export function buttonClasses(variant: Variant = "primary", size: Size = "md", extra = "") {
  return `${base} ${variants[variant]} ${sizes[size]} ${extra}`;
}

type ButtonLinkProps = Omit<ComponentProps<typeof Link>, "className"> & {
  variant?: Variant;
  size?: Size;
  className?: string;
  children: ReactNode;
};

/** Road-sign styled link button. */
export function ButtonLink({ variant = "primary", size = "md", className = "", children, ...rest }: ButtonLinkProps) {
  return (
    <Link className={buttonClasses(variant, size, className)} {...rest}>
      {children}
    </Link>
  );
}

import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";
import { twMerge } from "tailwind-merge";
import { clsx } from "clsx";
import type { ComponentProps } from "react";
// shadcn/ui Button, adapted to the canvas tokens.
const variants = cva(
  "inline-flex items-center justify-center gap-2 shrink-0 disabled:pointer-events-none disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]",
  {
    variants: {
      variant: {
        default: "primary",
        ghost: "ghost",
        outline: "outline-button",
        danger: "danger",
        subtle: "subtle",
      },
      size: {
        default: "",
        sm: "btn-sm",
        lg: "btn-lg",
        icon: "icon",
      },
    },
    defaultVariants: { variant: "default", size: "default" },
  },
);
export function Button({
  className,
  variant,
  size,
  asChild,
  type = "button",
  ...props
}: ComponentProps<"button"> &
  VariantProps<typeof variants> & { asChild?: boolean }) {
  const Comp = asChild ? Slot : "button";
  return (
    <Comp
      type={asChild ? undefined : type}
      className={twMerge(clsx(variants({ variant, size }), className))}
      {...props}
    />
  );
}

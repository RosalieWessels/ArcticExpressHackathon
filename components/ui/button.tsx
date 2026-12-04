import type { ComponentProps } from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

export const buttonVariants = cva("studio-button", {
  variants: {
    variant: {
      default: "studio-button-primary",
      outline: "studio-button-outline",
      // For use on the night sky.
      snow: "studio-button-snow",
      glass: "studio-button-glass",
      destructive: "studio-button-destructive",
    },
  },
  defaultVariants: { variant: "default" },
});

export function Button({ className, variant, ...props }: ComponentProps<"button"> & VariantProps<typeof buttonVariants>) {
  return <button className={cn(buttonVariants({ variant }), className)} {...props} />;
}

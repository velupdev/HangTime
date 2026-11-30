import * as SliderPrimitive from "@radix-ui/react-slider";
import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

function Slider({ className, ...props }: ComponentProps<typeof SliderPrimitive.Root>) {
  return (
    <SliderPrimitive.Root
      className={cn("relative flex w-full touch-none items-center py-2 select-none", className)}
      {...props}
    >
      <SliderPrimitive.Track className="relative h-3 w-full grow overflow-hidden rounded-full bg-white/20">
        <SliderPrimitive.Range className="absolute h-full bg-mint" />
      </SliderPrimitive.Track>
      <SliderPrimitive.Thumb className="block size-7 rounded-full border-2 border-ink bg-paper shadow focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-mint" />
    </SliderPrimitive.Root>
  );
}

export { Slider };

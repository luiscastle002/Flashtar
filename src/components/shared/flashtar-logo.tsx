import { cn } from "@/lib/utils";

interface FlashtarLogoProps {
  className?: string;
  alt?: string;
}

/**
 * Official Flashtar app icon (tightly-cropped transparent 512x512 PNG from public/Flashtar_Icon.png).
 */
export function FlashtarLogo({ className, alt = "Flashtar" }: FlashtarLogoProps) {
  return (
    /* eslint-disable-next-line @next/next/no-img-element */
    <img
      src="/flashtar.icon.png?v=3"
      alt={alt}
      className={cn("inline-block shrink-0 object-contain select-none", className)}
      draggable={false}
    />
  );
}

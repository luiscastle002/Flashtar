"use client";

import * as React from "react";
import { HexColorPicker } from "react-colorful";
import { Pipette } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export const DECK_COLOR_PRESETS = [
  "#6366f1",
  "#8b5cf6",
  "#ec4899",
  "#f43f5e",
  "#f97316",
  "#eab308",
  "#22c55e",
  "#14b8a6",
  "#3b82f6",
  "#6b7280",
] as const;

export function normalizeHex(raw: string): string | null {
  const cleaned = raw.trim().replace(/^#/, "");
  if (/^[0-9a-fA-F]{3}$/.test(cleaned)) {
    const expanded = cleaned
      .split("")
      .map((c) => c + c)
      .join("");
    return `#${expanded.toLowerCase()}`;
  }
  if (/^[0-9a-fA-F]{6}$/.test(cleaned)) {
    return `#${cleaned.toLowerCase()}`;
  }
  return null;
}

export function hexToRgb(hex: string): { r: number; g: number; b: number } {
  const valid = normalizeHex(hex) ?? "#6366f1";
  const num = parseInt(valid.slice(1), 16);
  return {
    r: (num >> 16) & 255,
    g: (num >> 8) & 255,
    b: num & 255,
  };
}

export function rgbToHex(r: number, g: number, b: number): string {
  const clamp = (n: number) => Math.max(0, Math.min(255, Math.round(Number.isNaN(n) ? 0 : n)));
  const toHex = (n: number) => clamp(n).toString(16).padStart(2, "0");
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

interface ColorPickerPanelProps {
  value: string;
  onChange: (hex: string) => void;
  onApply?: (hex: string) => void;
  applyLabel?: string;
}

export function ColorPickerPanel({
  value,
  onChange,
  onApply,
  applyLabel = "Apply Color",
}: ColorPickerPanelProps) {
  const normalized = normalizeHex(value) ?? "#6366f1";
  const [hexInput, setHexInput] = React.useState(normalized);
  const rgb = hexToRgb(normalized);

  React.useEffect(() => {
    setHexInput(normalized);
  }, [normalized]);

  const handleHexChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const next = e.target.value;
    setHexInput(next);
    const parsed = normalizeHex(next);
    if (parsed) {
      onChange(parsed);
    }
  };

  const handleHexBlur = () => {
    const parsed = normalizeHex(hexInput);
    if (parsed) {
      setHexInput(parsed);
      onChange(parsed);
    } else {
      setHexInput(normalized);
    }
  };

  const handleRgbChange = (channel: "r" | "g" | "b", rawValue: string) => {
    const parsed = rawValue === "" ? 0 : parseInt(rawValue, 10);
    if (Number.isNaN(parsed)) return;
    const clamped = Math.max(0, Math.min(255, parsed));
    const nextRgb = { ...rgb, [channel]: clamped };
    onChange(rgbToHex(nextRgb.r, nextRgb.g, nextRgb.b));
  };

  return (
    <div className="space-y-3">
      {/* Draggable 2D Spectrum + Hue Slider */}
      <div className="[&_.react-colorful]:!w-full [&_.react-colorful]:!h-36 [&_.react-colorful__saturation]:rounded-md [&_.react-colorful__saturation]:border [&_.react-colorful__saturation]:border-border [&_.react-colorful__hue]:mt-2.5 [&_.react-colorful__hue]:!h-3 [&_.react-colorful__hue]:rounded-full [&_.react-colorful__pointer]:!h-4 [&_.react-colorful__pointer]:!w-4 [&_.react-colorful__pointer]:border-2 [&_.react-colorful__pointer]:border-white">
        <HexColorPicker color={normalized} onChange={(c) => onChange(c.toLowerCase())} />
      </div>

      {/* Synchronized Hex Input */}
      <div className="flex items-center gap-2">
        <div
          className="h-8 w-8 shrink-0 rounded-md border border-border shadow-inner"
          style={{ backgroundColor: normalized }}
          aria-hidden="true"
        />
        <div className="flex-1">
          <label className="sr-only" htmlFor="custom-color-hex">
            Hex color
          </label>
          <Input
            id="custom-color-hex"
            value={hexInput}
            onChange={handleHexChange}
            onBlur={handleHexBlur}
            placeholder="#6366f1"
            maxLength={7}
            spellCheck={false}
            className="h-8 font-mono text-xs uppercase bg-background/80"
          />
        </div>
      </div>

      {/* Synchronized R / G / B Inputs */}
      <div className="grid grid-cols-3 gap-1.5">
        {(["r", "g", "b"] as const).map((channel) => (
          <div key={channel} className="space-y-1">
            <label
              htmlFor={`custom-color-${channel}`}
              className="block text-[10px] font-display uppercase tracking-wider text-muted-foreground text-center"
            >
              {channel.toUpperCase()}
            </label>
            <Input
              id={`custom-color-${channel}`}
              type="number"
              min={0}
              max={255}
              value={rgb[channel]}
              onChange={(e) => handleRgbChange(channel, e.target.value)}
              className="h-7 px-1.5 text-center font-mono text-xs bg-background/80 [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
            />
          </div>
        ))}
      </div>

      {onApply && (
        <Button
          type="button"
          size="sm"
          className="w-full h-7 text-xs"
          onClick={() => onApply(normalized)}
        >
          {applyLabel}
        </Button>
      )}
    </div>
  );
}

interface DeckAccentColorPickerProps {
  value: string;
  onChange: (hex: string) => void;
  presets?: readonly string[];
}

export function DeckAccentColorPicker({
  value,
  onChange,
  presets = DECK_COLOR_PRESETS,
}: DeckAccentColorPickerProps) {
  const normalizedValue = normalizeHex(value) ?? presets[0];
  const isCustomSelected = !presets.some(
    (preset) => preset.toLowerCase() === normalizedValue.toLowerCase()
  );

  return (
    <div className="flex flex-wrap items-center gap-2">
      {presets.map((color) => {
        const isSelected = color.toLowerCase() === normalizedValue.toLowerCase();
        return (
          <button
            key={color}
            type="button"
            onClick={() => onChange(color)}
            aria-label={`Select color ${color}`}
            aria-pressed={isSelected}
            className={cn(
              "w-7 h-7 rounded-md border border-white/15 transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
              isSelected
                ? "ring-2 ring-offset-2 ring-offset-background ring-foreground scale-105"
                : "hover:scale-105 hover:border-foreground/50"
            )}
            style={{ backgroundColor: color }}
          />
        );
      })}

      {/* Custom RGB / Hex Color Picker Button */}
      <Popover>
        <PopoverTrigger asChild>
          <button
            type="button"
            aria-label="Custom RGB or Hex color"
            title="Custom color (RGB / Hex)"
            className={cn(
              "w-7 h-7 rounded-md border flex items-center justify-center transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
              isCustomSelected
                ? "border-white/20 ring-2 ring-offset-2 ring-offset-background ring-foreground scale-105"
                : "border-dashed border-zinc-400/80 dark:border-zinc-500/80 bg-muted/40 text-muted-foreground hover:text-foreground hover:border-foreground hover:scale-105"
            )}
            style={isCustomSelected ? { backgroundColor: normalizedValue } : undefined}
          >
            <Pipette
              className={cn(
                "h-3.5 w-3.5",
                isCustomSelected ? "text-white drop-shadow-[0_1px_2px_rgba(0,0,0,0.85)]" : ""
              )}
            />
          </button>
        </PopoverTrigger>
        <PopoverContent
          align="start"
          className="w-60 p-3 bg-zinc-950/95 dark:bg-zinc-950/95 border-zinc-800"
        >
          <ColorPickerPanel value={normalizedValue} onChange={onChange} />
        </PopoverContent>
      </Popover>
    </div>
  );
}

import { Layers } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Switch } from "@/components/ui/switch";
import { OVERLAY_KEYS, OVERLAY_LABELS, useUI, type OverlayKey } from "@/stores/ui";

export function OverlayList({ keys = OVERLAY_KEYS }: { keys?: readonly OverlayKey[] }) {
  const overlays = useUI((s) => s.overlays);
  const toggle = useUI((s) => s.toggleOverlay);
  return (
    <div className="space-y-0.5">
      {keys.map((k) => (
        <label key={k} className="flex cursor-pointer items-center justify-between rounded px-2 py-1.5 text-xs hover:bg-accent">
          {OVERLAY_LABELS[k]}
          <Switch checked={overlays[k]} onCheckedChange={() => toggle(k)} className="scale-75" />
        </label>
      ))}
    </div>
  );
}

export function OverlayToggles() {
  const count = Object.values(useUI((s) => s.overlays)).filter(Boolean).length;
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button className="flex h-6 items-center gap-1.5 rounded-md border border-border px-2 text-xs text-muted-foreground hover:text-foreground">
          <Layers className="size-3.5" />Overlays <span className="num text-[10px] text-primary">{count}</span>
        </button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-60 p-1.5"><OverlayList /></PopoverContent>
    </Popover>
  );
}

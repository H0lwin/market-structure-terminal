import { Layers } from "lucide-react";
import { useState, type RefObject } from "react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Switch } from "@/components/ui/switch";
import { OVERLAY_KEYS, OVERLAY_LABELS, useUI, type OverlayKey } from "@/stores/ui";
import { IS_DEMO } from "@/services";

const layers = IS_DEMO ? ["levels"] as const : OVERLAY_KEYS;

export function OverlayToggles({ scope = "overlays", portalTarget }: {
  scope?: "overlays" | "chartOverlays"; portalTarget?: RefObject<HTMLElement | null>;
}) {
  const overlays = useUI((s) => s[scope]);
  const set = useUI((s) => s.set);
  const [container, setContainer] = useState<HTMLElement>();
  const count = layers.filter((k) => overlays[k]).length;
  const toggle = (key: OverlayKey) => {
    const current = useUI.getState()[scope];
    set({ [scope]: { ...current, [key]: !current[key] } });
  };
  return (
    <Popover onOpenChange={(open) => { if (open) setContainer(portalTarget?.current ?? undefined); }}>
      <PopoverTrigger asChild>
        <button className="flex h-6 items-center gap-1.5 rounded-md border border-border px-2 text-xs text-muted-foreground hover:text-foreground">
          <Layers className="size-3.5" />Overlays <span className="num text-[10px] text-primary">{count}</span>
        </button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-60 p-1.5" container={container}>
        {layers.map((key) => (
          <label key={key} className="flex cursor-pointer items-center justify-between rounded px-2 py-1.5 text-xs hover:bg-accent">
            {OVERLAY_LABELS[key]}
            <Switch checked={overlays[key]} onCheckedChange={() => toggle(key)} className="scale-75" />
          </label>
        ))}
      </PopoverContent>
    </Popover>
  );
}

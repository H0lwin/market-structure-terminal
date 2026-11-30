import { useEffect, useState, type RefObject } from "react";
import { Maximize, Minimize } from "lucide-react";
import { toast } from "sonner";

export function FullscreenButton({ target }: { target: RefObject<HTMLElement | null> }) {
  const [fullscreen, setFullscreen] = useState(false);

  useEffect(() => {
    const sync = () => setFullscreen(document.fullscreenElement === target.current);
    document.addEventListener("fullscreenchange", sync);
    return () => document.removeEventListener("fullscreenchange", sync);
  }, [target]);

  async function toggle() {
    if (!target.current) return;
    try {
      if (document.fullscreenElement === target.current) await document.exitFullscreen();
      else await target.current.requestFullscreen();
    } catch {
      toast.error("Fullscreen is unavailable in this window.");
    }
  }

  const Icon = fullscreen ? Minimize : Maximize;
  const label = fullscreen ? "Exit fullscreen" : "Enter fullscreen";
  return (
    <button type="button" aria-label={label} aria-pressed={fullscreen} title={label}
      className="hidden h-7 shrink-0 items-center gap-1.5 rounded-md border border-border px-2 text-xs hover:bg-accent md:inline-flex"
      onClick={() => void toggle()}>
      <Icon className="size-3.5" />
      {fullscreen ? "Exit fullscreen" : "Fullscreen"}
    </button>
  );
}

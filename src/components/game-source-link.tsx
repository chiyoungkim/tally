import { ArrowUpRight, MapPin } from "lucide-react";
import { gameSourceUrl } from "@/lib/game-palace/source";
import { getGpConfig } from "@/lib/game-palace/config";

/** "From the Game Palace: <occasion> ↗". Hidden when the integration isn't configured or there is no source. */
export function GameSourceLink({
  source,
  label,
  className,
}: {
  source: string | null | undefined;
  label?: string | null;
  className?: string;
}) {
  const cfg = getGpConfig();
  if (!cfg || !source) return null;
  const href = gameSourceUrl(cfg.baseUrl, source);
  const text = `From the Game Palace${label ? `: ${label}` : ""}`;
  return href ? (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      data-testid="game-source-link"
      className={`inline-flex items-center gap-1 text-sm text-muted-foreground underline-offset-2 hover:text-foreground hover:underline ${className ?? ""}`}
    >
      <MapPin className="size-3.5" />
      {text}
      <ArrowUpRight className="size-3.5" />
    </a>
  ) : (
    <span data-testid="game-source-link" className={`inline-flex items-center gap-1 text-sm text-muted-foreground ${className ?? ""}`}>
      <MapPin className="size-3.5" />
      {text}
    </span>
  );
}

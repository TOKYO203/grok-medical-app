import { useEffect, useRef, useState } from "react";
import { WifiOff } from "lucide-react";
import { toast } from "sonner";

/**
 * BANDEAU HORS-LIGNE — persistant tant que l'appareil est hors réseau.
 *
 * QA L5-4 : l'ancien bandeau s'auto-masquait après 4 s, si bien qu'une coupure
 * longue (le cas qui compte) laissait l'utilisateur sans aucun repère. Il reste
 * désormais affiché tant que `online === false`, sous une forme discrète (une
 * pastille, pas une carte pleine largeur). Le retour du réseau le retire et
 * confirme par un toast ; l'annonce lecteur d'écran passe par `role="status"`.
 */
export function ConnectivityStatus() {
  const [online, setOnline] = useState(true);
  const previousOnline = useRef<boolean | null>(null);

  useEffect(() => {
    const refresh = () => {
      const next = navigator.onLine;
      const previous = previousOnline.current;
      setOnline(next);

      if (previous === false && next) {
        toast.success("Connexion rétablie", {
          description: "La synchronisation Optimus peut reprendre.",
        });
      }

      previousOnline.current = next;
    };

    refresh();
    window.addEventListener("online", refresh);
    window.addEventListener("offline", refresh);
    return () => {
      window.removeEventListener("online", refresh);
      window.removeEventListener("offline", refresh);
    };
  }, []);

  if (online) return null;

  return (
    <div
      className="pointer-events-none fixed inset-x-0 bottom-[calc(env(safe-area-inset-bottom)+5.5rem)] z-50 flex justify-center px-4 md:bottom-6"
      role="status"
      aria-live="polite"
    >
      <span className="flex max-w-md items-center gap-2 rounded-full border border-border bg-bg/95 px-3 py-1.5 text-xs font-medium text-muted shadow-[var(--shadow-md)] backdrop-blur-xl">
        <WifiOff className="size-3.5 shrink-0 text-warn" aria-hidden />
        <span className="min-w-0 truncate">
          Mode hors ligne — la synchronisation reprendra au retour du réseau.
        </span>
        <span
          aria-hidden
          className="h-3 w-1 shrink-0 rounded-full"
          style={{
            background: "linear-gradient(180deg, #FFFFFF 0%, #FC3D32 50%, #007E3A 100%)",
          }}
        />
      </span>
    </div>
  );
}

import { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Link, useRouterState } from "@tanstack/react-router";
import {
  Menu, X, Search,
  Volume2, VolumeX, Zap, ZapOff,
  Sparkles, Headphones, Music2,
} from "lucide-react";
import { ThemeSelector } from "@/components/theme-toggle";
import {
  DEFAULT_EXPLORE_GROUP,
  EXPLORE_GROUPS,
  NAV,
  exploreGroupForPath,
  isActive,
  readExploreGroup,
  rememberExploreGroup,
  type NavGroupId,
} from "@/lib/navigation";
import { useExperiencePreferences } from "@/lib/use-experience-preferences";
import { useI18n } from "@/i18n";
import { cn } from "@/lib/utils";
import {
  emitExperienceFeedback,
  isFocusAmbienceActive,
  startFocusAmbience,
  stopFocusAmbience,
  subscribeFocusAmbience,
} from "@/lib/experience-feedback";

/*
 * Tiroir mobile (Phase 4 — UX « navigation classée ») : au-delà des réglages,
 * il expose désormais TOUTE la navigation de l'app — onglets principaux puis
 * groupes « Explorer » — pour qu'aucune surface ne soit inaccessible sur mobile.
 */
export function MobileToolsDrawer({ onOpenSearch }: { onOpenSearch: () => void }) {
  const [open, setOpen] = useState(false);
  const [focusActive, setFocusActive] = useState(false);
  const { preferences, update } = useExperiencePreferences();
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const { t } = useI18n();
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const close = () => setOpen(false);

  /*
   * AXE 1 (mobile) — les 15 destinations secondaires faisaient une liste plus
   * longue que l'écran. Elles sont désormais rangées sous une barre d'onglets
   * segmentée : un seul panneau à la fois, l'onglet actif mémorisé pour la
   * session, et les quatre groupes atteignables au clavier (← →, Début, Fin).
   * Aucune destination n'est retirée : chaque lien reste unique.
   */
  const secondaryTabsId = useId();
  const [group, setGroup] = useState<NavGroupId>(
    () => exploreGroupForPath(pathname) ?? DEFAULT_EXPLORE_GROUP,
  );
  const tabRefs = useRef<Partial<Record<NavGroupId, HTMLButtonElement | null>>>({});
  const activeGroup = EXPLORE_GROUPS.find((entry) => entry.id === group) ?? EXPLORE_GROUPS[0];

  const selectGroup = (id: NavGroupId) => {
    setGroup(id);
    rememberExploreGroup(id);
  };

  const onTabsKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    const ids = EXPLORE_GROUPS.map((entry) => entry.id);
    const index = ids.indexOf(group);
    let next: NavGroupId | undefined;
    if (event.key === "ArrowRight") next = ids[(index + 1) % ids.length];
    else if (event.key === "ArrowLeft") next = ids[(index - 1 + ids.length) % ids.length];
    else if (event.key === "Home") next = ids[0];
    else if (event.key === "End") next = ids[ids.length - 1];
    if (!next) return;
    event.preventDefault();
    selectGroup(next);
    tabRefs.current[next]?.focus();
  };

  /** Ferme le tiroir et rend le focus au déclencheur (WCAG 2.4.3). */
  const closeAndRestoreFocus = () => {
    setOpen(false);
    triggerRef.current?.focus();
  };

  /*
   * A11Y-4 (WCAG 2.4.3) — dialogue `aria-modal` : au montage le focus entre
   * dans le panneau (premier contrôle focalisable), `Tab` / `Maj+Tab` bouclent
   * à l'intérieur, `Échap` ferme et rend le focus au bouton d'ouverture. Sans
   * piège à focus, la tabulation repartait derrière le voile vers la page.
   */
  useEffect(() => {
    if (!open) return;
    const panel = panelRef.current;
    if (!panel) return;
    const focusables = () =>
      Array.from(
        panel.querySelectorAll<HTMLElement>(
          'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
        ),
      );
    focusables()[0]?.focus();

    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        setOpen(false);
        triggerRef.current?.focus();
        return;
      }
      if (e.key !== "Tab") return;
      const list = focusables();
      if (list.length === 0) return;
      const first = list[0];
      const last = list[list.length - 1];
      const active = document.activeElement;
      if (!e.shiftKey && active === last) {
        e.preventDefault();
        first.focus();
      } else if (e.shiftKey && (active === first || !panel.contains(active))) {
        e.preventDefault();
        last.focus();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open]);

  /*
   * L'onglet actif est relu à CHAQUE ouverture : le tiroir est démonté quand il
   * se ferme, la mémoire de session est donc la seule à porter l'état d'une
   * ouverture à l'autre. Un défaut (page courante puis « Apprendre ») prend le
   * relais tant que rien n'a été choisi.
   */
  useEffect(() => {
    if (!open) return;
    const remembered = readExploreGroup();
    if (remembered) setGroup(remembered);
  }, [open]);

  useEffect(() => {
    setFocusActive(isFocusAmbienceActive());
    return subscribeFocusAmbience(setFocusActive);
  }, []);

  const toggleFocus = async () => {
    if (isFocusAmbienceActive()) stopFocusAmbience();
    else await startFocusAmbience();
    setFocusActive(isFocusAmbienceActive());
  };

  const rows = [
    {
      key: "sounds",
      Icon: preferences.sounds ? Volume2 : VolumeX,
      label: t("drawer.sounds"),
      pressed: preferences.sounds,
      toggle: () => {
        const next = !preferences.sounds;
        update({ sounds: next });
        if (next) emitExperienceFeedback("correct", { ...preferences, sounds: true, haptics: false });
      },
    },
    {
      key: "haptics",
      Icon: preferences.haptics ? Zap : ZapOff,
      label: t("drawer.haptics"),
      pressed: preferences.haptics,
      toggle: () => {
        const next = !preferences.haptics;
        update({ haptics: next });
        if (next) emitExperienceFeedback("correct", { ...preferences, sounds: false, haptics: true });
      },
    },
    {
      key: "motion",
      Icon: Sparkles,
      label: t("drawer.motion"),
      pressed: preferences.enhancedMotion,
      toggle: () => update({ enhancedMotion: !preferences.enhancedMotion }),
    },
    {
      key: "focus",
      Icon: focusActive ? Music2 : Headphones,
      label: t("drawer.focus"),
      pressed: focusActive,
      toggle: () => void toggleFocus(),
    },
  ];

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        onClick={() => setOpen(true)}
        aria-label={t("drawer.openAria")}
        aria-expanded={open}
        aria-haspopup="dialog"
        className="flex size-10 items-center justify-center rounded-[10px] bg-secondary text-muted shadow-[var(--shadow-border)] transition-colors active:scale-95 hover:text-fg"
      >
        <Menu className="size-4" />
      </button>

      {open &&
        createPortal(
          <div
            className="fixed inset-0 z-[150] flex justify-end bg-black/50 backdrop-blur-sm"
            onClick={close}
          >
            <div
              ref={panelRef}
              role="dialog"
              aria-modal="true"
              aria-label={t("drawer.title")}
              className="h-full w-[80%] max-w-xs overflow-y-auto border-l border-border bg-bg p-4 shadow-2xl"
              onClick={(e) => e.stopPropagation()}
              style={{ animation: "slideIn 0.2s ease-out" }}
            >
              <header className="mb-4 flex items-center justify-between">
                <h2 className="font-display text-base font-medium">
                  {t("drawer.title")}
                </h2>
                <button
                  type="button"
                  onClick={closeAndRestoreFocus}
                  aria-label={t("common.close")}
                  className="flex size-11 items-center justify-center rounded-full text-muted hover:text-fg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/70"
                >
                  <X className="size-4" />
                </button>
              </header>

              <button
                type="button"
                onClick={() => {
                  close();
                  onOpenSearch();
                }}
                className="mb-4 flex w-full items-center gap-2.5 rounded-[var(--radius-md)] border border-border bg-secondary/50 px-3 py-2.5 text-left text-sm hover:bg-secondary"
              >
                <Search className="size-3.5 text-muted" aria-hidden />
                <span className="flex-1 font-medium">{t("nav.search")}</span>
                <kbd className="rounded border border-border bg-card px-1.5 py-0.5 text-[10px]">⌘K</kbd>
              </button>

              <nav className="mb-4 flex flex-col gap-1" aria-label={t("nav.ariaPrimary")}>
                {NAV.map((item) => {
                  const active = isActive(pathname, item.to);
                  const Icon = item.icon;
                  return (
                    <Link
                      key={item.to}
                      to={item.to}
                      onClick={close}
                      aria-current={active ? "page" : undefined}
                      className={cn(
                        "flex h-11 items-center gap-3 rounded-[var(--radius-md)] px-3 text-sm font-medium transition-colors",
                        active
                          ? "bg-primary-soft text-primary"
                          : "text-muted hover:bg-secondary hover:text-fg",
                      )}
                    >
                      <Icon className="size-5" strokeWidth={1.75} />
                      {t(item.labelKey)}
                    </Link>
                  );
                })}
              </nav>

              <div className="mb-5">
                <p className="optimus-kicker mb-2 px-1 text-[11px] font-semibold uppercase tracking-[0.18em]">
                  {t("nav.explorer")}
                </p>
                <div
                  role="tablist"
                  aria-label={t("nav.ariaSecondary")}
                  aria-orientation="horizontal"
                  onKeyDown={onTabsKeyDown}
                  className="flex gap-1 overflow-x-auto rounded-[var(--radius-md)] bg-secondary p-1"
                >
                  {EXPLORE_GROUPS.map((entry) => {
                    const active = entry.id === group;
                    return (
                      <button
                        key={entry.id}
                        ref={(node) => {
                          tabRefs.current[entry.id] = node;
                        }}
                        type="button"
                        role="tab"
                        id={`${secondaryTabsId}-tab-${entry.id}`}
                        aria-selected={active}
                        aria-controls={`${secondaryTabsId}-panel-${entry.id}`}
                        tabIndex={active ? 0 : -1}
                        onClick={() => selectGroup(entry.id)}
                        className={cn(
                          "flex min-h-11 shrink-0 items-center justify-center whitespace-nowrap rounded-[var(--radius-sm)] px-2.5 text-[11px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/70",
                          active
                            ? "bg-primary-soft text-primary shadow-[var(--shadow-border)]"
                            : "text-muted hover:text-fg",
                        )}
                      >
                        {t(entry.labelKey)}
                      </button>
                    );
                  })}
                </div>
                <div
                  role="tabpanel"
                  id={`${secondaryTabsId}-panel-${group}`}
                  aria-labelledby={`${secondaryTabsId}-tab-${group}`}
                  tabIndex={0}
                  className="mt-2 flex flex-col gap-0.5 focus-visible:outline-none"
                >
                  {activeGroup.items.map((item) => {
                    const active = isActive(pathname, item.to);
                    const Icon = item.icon;
                    return (
                      <Link
                        key={item.to}
                        to={item.to}
                        onClick={close}
                        aria-current={active ? "page" : undefined}
                        className={cn(
                          "flex h-11 items-center gap-3 rounded-[var(--radius-md)] px-3 text-[13px] transition-colors",
                          active
                            ? "bg-secondary text-fg"
                            : "text-muted hover:bg-secondary/60 hover:text-fg",
                        )}
                      >
                        <Icon className="size-4" strokeWidth={1.75} />
                        {t(item.labelKey)}
                      </Link>
                    );
                  })}
                </div>
              </div>

              <p className="optimus-kicker mb-3 px-1 text-[11px] font-semibold uppercase tracking-[0.18em]">
                {t("drawer.settings")}
              </p>
              <p className="mb-2 text-[10px] font-medium uppercase tracking-[0.14em] text-muted">
                {t("drawer.appearance")}
              </p>
              <ThemeSelector className="mb-5 w-full justify-between" />

              <p className="mb-2 text-[10px] font-medium uppercase tracking-[0.14em] text-muted">
                {t("profil.confort")}
              </p>
              <div className="space-y-1">
                {rows.map(({ key, Icon, label, pressed, toggle }) => (
                  <button
                    key={key}
                    type="button"
                    aria-pressed={pressed}
                    onClick={toggle}
                    className="flex min-h-11 w-full items-center gap-2.5 rounded-[var(--radius-md)] px-2.5 py-2 text-left transition-colors hover:bg-secondary/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/70"
                  >
                    <Icon className="size-4 shrink-0 text-muted" aria-hidden />
                    <span className="min-w-0 flex-1 truncate text-sm">{label}</span>
                    <span
                      className={`h-5 w-9 shrink-0 rounded-full p-0.5 transition-colors ${
                        pressed ? "bg-primary" : "bg-border-strong"
                      }`}
                    >
                      <span
                        className={`block size-4 rounded-full bg-white transition-transform ${
                          pressed ? "translate-x-4" : ""
                        }`}
                      />
                    </span>
                  </button>
                ))}
              </div>
            </div>
          </div>,
          document.body,
        )}

      <style>{`
        @keyframes slideIn {
          from { transform: translateX(100%); }
          to   { transform: translateX(0); }
        }
      `}</style>
    </>
  );
}

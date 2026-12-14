import { useEffect, useId, useState, type HTMLAttributes, type ReactNode } from "react";
import { Link, useRouterState } from "@tanstack/react-router";
import { ChevronRight, Search } from "lucide-react";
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
import { CommandPalette, useCommandPalette } from "@/components/command-palette";
import { useAuth } from "@/hooks/useAuth";
import { isGuestLearningPath } from "@/lib/cloud/gate";
import { SwipeBackBridge } from "@/components/swipe-back-bridge";
import { ResumeRouteBridge } from "@/components/resume-route-bridge";
import { PullToRefreshBridge } from "@/components/pull-to-refresh";
import { BadgeUnlockBridge } from "@/components/badge-unlock-bridge";
import { MobileToolsDrawer } from "@/components/mobile-tools-drawer";
import { Wordmark } from "@/components/brand/marks";
import { ExperienceControls } from "@/components/experience-controls";
import { ThemeToggle } from "@/components/theme-toggle";
import { useI18n } from "@/i18n";
import { useExperiencePreferences } from "@/lib/use-experience-preferences";
import { cn } from "@/lib/utils";
import { MedicalDisclaimer } from "@/components/legal/medical-disclaimer";

export function Shell({
  children,
  title,
  wide = false,
}: {
  children: ReactNode;
  title?: string;
  /**
   * Élargit la colonne de contenu pour les vues d'EXPLORATION (flashcards, carte
   * mentale) : le plafond `max-w-7xl` (80 rem) moins la barre latérale de 16 rem
   * ne laisse que 64 rem utiles, ce qui bridait silencieusement le `max-w` des
   * routes. Défaut inchangé pour tous les autres écrans.
   */
  wide?: boolean;
}) {
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const { preferences } = useExperiencePreferences();
  const { status } = useAuth();
  /*
   * Le statut d'auth peut se résoudre AVANT l'hydratation (session Supabase en
   * cache). Rendre le bandeau sur le premier rendu client ferait diverger le
   * HTML serveur (sans bandeau) du HTML client (avec) → erreur React #418.
   * On l'affiche donc seulement après montage.
   */
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  const guest = mounted && status === "anonymous" && isGuestLearningPath(pathname);
  const cmd = useCommandPalette();
  const { t } = useI18n();

  /*
   * AXE 1 — les 4 groupes secondaires sont des sections repliables : une seule
   * ouverte, « Apprendre » par défaut, et l'état choisi survit à la navigation
   * comme aux allers-retours de session. La valeur initiale suit la page
   * courante (déterministe côté serveur ET client → aucun écart d'hydratation),
   * puis la mémoire de session prend le relais au montage.
   */
  const explorePanelBaseId = useId();
  const [openGroup, setOpenGroup] = useState<NavGroupId | null>(
    () => exploreGroupForPath(pathname) ?? DEFAULT_EXPLORE_GROUP,
  );
  useEffect(() => {
    const remembered = readExploreGroup();
    if (remembered) setOpenGroup(remembered);
  }, []);
  const toggleGroup = (id: NavGroupId) => {
    const next = openGroup === id ? null : id;
    setOpenGroup(next);
    if (next) rememberExploreGroup(next);
  };

  return (
    <div className="min-h-dvh text-fg">
      <a
        href="#main-content"
        className="fixed left-4 top-3 z-[100] inline-flex min-h-11 -translate-y-20 items-center rounded-[var(--radius-md)] bg-primary px-4 py-2 text-sm font-medium text-primary-fg shadow-[var(--shadow-md)] transition-transform focus:translate-y-0"
      >
        {t("nav.skipContent")}
      </a>
      <div className={cn("mx-auto flex min-h-dvh", wide ? "max-w-[96rem]" : "max-w-7xl")}>
        <aside className="sticky top-0 hidden h-dvh w-64 shrink-0 flex-col overflow-y-auto border-r border-border bg-bg/60 px-4 py-6 backdrop-blur-xl backdrop-saturate-150 md:flex">
          <Link
            to="/"
            className="mb-5 inline-flex min-h-11 items-center px-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/70 focus-visible:ring-offset-2 focus-visible:ring-offset-bg"
          >
            <Wordmark />
          </Link>

          <button
            type="button"
            onClick={() => cmd.setOpen(true)}
            className="mb-5 flex min-h-11 items-center gap-2 rounded-[var(--radius-md)] border border-border bg-card/60 px-3 py-2 text-left text-sm text-muted transition-colors hover:text-fg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/70 focus-visible:ring-offset-2 focus-visible:ring-offset-bg"
          >
            <Search className="size-3.5" aria-hidden />
            <span className="flex-1">{t("nav.search")}</span>
            <kbd className="rounded border border-border bg-secondary px-1.5 py-0.5 text-[10px]">
              ⌘K
            </kbd>
          </button>

          <nav className="flex flex-col gap-1" aria-label={t("nav.ariaPrimary")}>
            {NAV.map((item) => {
              const active = isActive(pathname, item.to);
              const Icon = item.icon;
              return (
                <Link
                  key={item.to}
                  to={item.to}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "relative flex h-11 items-center gap-3 overflow-hidden rounded-[var(--radius-md)] px-3 text-sm font-medium transition-[background-color,color,transform] duration-150 active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/70 focus-visible:ring-offset-2 focus-visible:ring-offset-bg",
                    active
                      ? "bg-primary-soft text-primary shadow-[var(--shadow-border)]"
                      : "text-muted hover:bg-secondary hover:text-fg",
                    preferences.enhancedMotion && active && "optimus-nav-active",
                  )}
                >
                  <Icon className="relative z-10 size-5" strokeWidth={1.75} />
                  <span className="relative z-10">{t(item.labelKey)}</span>
                </Link>
              );
            })}
          </nav>

          <div className="optimus-kicker mt-6 mb-2 px-3 text-[11px] font-semibold uppercase tracking-[0.18em]">
            {t("nav.explorer")}
          </div>
          {/*
           * AXE 1 (desktop) — accordéon : la longue liste de 15 destinations
           * secondaires tenait sur deux écrans de barre latérale. Chaque groupe
           * devient une section à en-tête cliquable, une seule ouverte à la fois.
           * Les liens restent les mêmes (aucun doublon, mêmes routes) : un
           * panneau fermé n'est pas rendu, la barre latérale redevient courte.
           */}
          <nav className="flex flex-col gap-0.5" aria-label={t("nav.ariaSecondary")}>
            {EXPLORE_GROUPS.map((group) => {
              const open = openGroup === group.id;
              const panelId = `${explorePanelBaseId}-${group.id}`;
              const headerId = `${panelId}-header`;
              const hasActive = group.items.some((item) => isActive(pathname, item.to));
              return (
                <div key={group.id} className="mb-1 last:mb-0">
                  <button
                    type="button"
                    id={headerId}
                    aria-expanded={open}
                    aria-controls={panelId}
                    onClick={() => toggleGroup(group.id)}
                    className={cn(
                      "flex h-11 w-full items-center gap-2 rounded-[var(--radius-sm)] px-3 text-left text-[10px] font-medium uppercase tracking-[0.14em] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/70 focus-visible:ring-offset-2 focus-visible:ring-offset-bg",
                      hasActive || open ? "text-fg" : "text-subtle hover:text-fg",
                    )}
                  >
                    <ChevronRight
                      className={cn(
                        "size-3.5 shrink-0 transition-transform duration-150",
                        open && "rotate-90",
                      )}
                      aria-hidden
                    />
                    <span className="flex-1">{t(group.labelKey)}</span>
                    <span
                      aria-hidden
                      className="font-mono text-[10px] tabular-nums tracking-normal text-subtle"
                    >
                      {group.items.length}
                    </span>
                    {hasActive && !open ? (
                      <span className="size-1.5 rounded-full bg-primary" aria-hidden />
                    ) : null}
                  </button>
                  {open ? (
                    <div
                      id={panelId}
                      role="group"
                      aria-labelledby={headerId}
                      className="mt-1 flex flex-col gap-0.5"
                    >
                    {group.items.map((item) => {
                      const active = isActive(pathname, item.to);
                      const Icon = item.icon;
                      return (
                        <Link
                          key={item.to}
                          to={item.to}
                          aria-current={active ? "page" : undefined}
                          className={cn(
                            "flex h-11 items-center gap-3 rounded-[var(--radius-sm)] px-3 text-[13px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/70 focus-visible:ring-offset-2 focus-visible:ring-offset-bg",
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
                  ) : null}
                </div>
              );
            })}
          </nav>

          {/*
           * Cibles tactiles ≥ 44 px : les quatre bascules compactes (36 px à la
           * source) sont agrandies ici par le sélecteur enfant, sans modifier le
           * composant partagé ; le thème passe sur sa propre ligne pour que les
           * 5 contrôles tiennent dans les 224 px utiles de la barre latérale.
           */}
          <div className="mt-auto flex flex-col gap-2 pt-4">
            <div className="[&_button]:size-11">
              <ExperienceControls compact />
            </div>
            <div className="self-end">
              <ThemeToggle className="size-11 bg-card" />
            </div>
          </div>
          <p className="optimus-kicker mt-3 px-3 text-[11px] uppercase tracking-[0.16em]">
            {t("nav.madeIn")}
          </p>
        </aside>

        {/*
         * Réserve la hauteur RÉELLE de la barre basse dans le flux : barre
         * (56 px + 8 px de padding) + offset de 8 px + safe-area iOS. Avant,
         * `pb-24` (96 px) était insuffisant sur un iPhone (safe-area 34 px →
         * barre à ~98 px du bas) et la fin de page passait dessous.
         */}
        <div className="flex min-w-0 flex-1 flex-col pb-[calc(6.5rem+env(safe-area-inset-bottom))] md:pb-0">
          <header
            data-mobile-header="true"
            className="sticky top-0 z-20 flex h-14 min-w-0 items-center justify-between gap-2 border-b border-border bg-bg/75 px-4 backdrop-blur-xl backdrop-saturate-150 md:hidden"
          >
            <h1 className="min-w-0 flex-1 truncate font-display text-lg font-medium tracking-tight">
              {title ?? "Optimus"}
            </h1>
            {/*
             * Actions d'en-tête ≥ 44×44 px. Le tiroir d'outils n'expose pas de
             * prop de classe : le sélecteur enfant agrandit son déclencheur
             * (bouton direct), le thème reçoit `size-11` fusionné par `cn`.
             */}
            <div className="flex shrink-0 items-center gap-2 [&>button]:size-11">
              <ThemeToggle className="size-11 bg-card" />
              <MobileToolsDrawer onOpenSearch={() => cmd.setOpen(true)} />
            </div>
          </header>
          {guest ? <GuestBanner /> : null}
          {children}
        </div>
      </div>

      {/*
       * Fond OPAQUE (et non `bg-bg/80`) : le libellé inactif `text-muted`
       * posé sur une barre translucide passait sous 4,5:1 dès que le contenu
       * derrière était sombre (mesuré 3,93:1). Opaque, le ratio redevient
       * 6,5:1 en clair et ≥ 5:1 en sombre, quelle que soit la page.
       */}
      <nav
        aria-label={t("nav.ariaPrimary")}
        data-mobile-navigation="true"
        className="fixed inset-x-0 bottom-[max(0.5rem,env(safe-area-inset-bottom))] z-30 mx-auto grid w-[calc(100%-1rem)] max-w-md grid-cols-5 min-w-0 rounded-[22px] border border-border bg-bg p-1 shadow-[0_20px_55px_-18px_rgb(0_0_0/0.5)] md:hidden"
      >
        {NAV.map((item) => {
          const active = isActive(pathname, item.to);
          const Icon = item.icon;
          return (
            <Link
              key={item.to}
              to={item.to}
              className={cn(
                "relative flex min-h-14 min-w-0 flex-col items-center justify-center gap-1 overflow-hidden rounded-[16px] px-0.5 text-[11px] font-medium truncate transition-[background-color,color,transform] active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/70 focus-visible:ring-inset",
                active ? "bg-primary-soft text-primary" : "text-muted",
                preferences.enhancedMotion && active && "optimus-nav-active",
              )}
              aria-current={active ? "page" : undefined}
            >
              <Icon className="relative z-10 size-5" strokeWidth={active ? 2 : 1.7} />
              <span className="relative z-10 truncate px-0.5">{t(item.shortKey)}</span>
            </Link>
          );
        })}
      </nav>
      <CommandPalette open={cmd.open} onClose={() => cmd.setOpen(false)} />
      <SwipeBackBridge />
      <ResumeRouteBridge />
      <PullToRefreshBridge />
      <BadgeUnlockBridge />
    </div>
  );
}

/**
 * Bandeau du mode invité : visiteur sans session qui utilise l'apprentissage
 * local. Il ne bloque rien ; il rappelle où vit la progression et propose le
 * compte au moment où il apporte quelque chose (synchronisation multi-appareils).
 */
function GuestBanner() {
  return (
    <div
      data-guest-banner="true"
      className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 border-b border-border bg-primary-soft/60 px-4 py-2 text-xs text-muted md:px-10"
    >
      <span className="min-w-0">
        <strong className="font-semibold text-fg">Mode invité</strong> — ta progression reste
        sur cet appareil.
      </span>
      <Link
        to="/login"
        className="inline-flex min-h-11 shrink-0 items-center font-semibold text-primary underline underline-offset-4 hover:text-fg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/70 focus-visible:ring-offset-2 focus-visible:ring-offset-bg"
      >
        Créer un compte pour la retrouver
      </Link>
    </div>
  );
}

export function Page({
  children,
  className,
  header,
  ...rest
}: {
  children: ReactNode;
  className?: string;
  /** En-tête pleine largeur (PageHeader) rendu au-dessus du corps contraint par className. */
  header?: ReactNode;
} & HTMLAttributes<HTMLElement>) {
  // ⚠️ `...rest` n'est pas décoratif : TypeScript ACCEPTE un attribut `data-*`
  // sur un composant (les noms hyphenés échappent au contrôle des props), mais
  // React ne le transmet que si le composant le relaie. Sans ce spread,
  // `<Page data-pathologie-locked>` compilait sans erreur et n'émettait RIEN —
  // un attribut de test silencieusement absent, donc une QA rouge sans bug réel.
  return (
    <main id="main-content" tabIndex={-1} className="outline-none" {...rest}>
      {header ? <div className="px-5 pt-6 md:px-10 md:pt-10">{header}</div> : null}
      <div className={cn("px-5 py-6 md:px-10 md:py-10", className)}>
        {children}
        <MedicalDisclaimer />
      </div>
    </main>
  );
}

/** En-tête de page « masterclass » : kicker + titre + description courte. */
export function PageHeader({
  kicker,
  title,
  description,
  action,
}: {
  kicker?: string;
  title: string;
  description?: string;
  action?: ReactNode;
}) {
  return (
    <header className="flex flex-wrap items-start justify-between gap-4">
      <div className="min-w-0 max-w-2xl">
        {kicker ? (
          <p className="optimus-kicker text-[11px] font-medium uppercase tracking-[0.16em]">{kicker}</p>
        ) : null}
        <h1 className="mt-1 font-display text-3xl font-medium tracking-tight md:text-4xl">
          {title}
        </h1>
        {description ? (
          <p className="mt-2 text-sm leading-relaxed text-muted">{description}</p>
        ) : null}
      </div>
      {action ? <div className="shrink-0">{action}</div> : null}
    </header>
  );
}

export function SectionTitle({
  kicker,
  title,
  action,
}: {
  kicker?: string;
  title: string;
  action?: ReactNode;
}) {
  return (
    <div className="mb-4 flex items-end justify-between gap-3">
      <div>
        {kicker ? (
          <p className="optimus-kicker text-[11px] font-medium uppercase tracking-[0.16em]">{kicker}</p>
        ) : null}
        <h2 className="font-display text-xl font-medium tracking-tight text-fg md:text-2xl">
          {title}
        </h2>
      </div>
      {action}
    </div>
  );
}

import type { ReactNode } from "react";
import { useEffect, useMemo } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { ChevronRight, Flame, Lock, Sparkles, Upload, Zap } from "lucide-react";
import { Onboarding } from "@/components/onboarding";
import PwaInstallCard from "@/components/pwa-install-card";
import { LevelBar } from "@/components/level-bar";
import { ContentCard } from "@/components/content/content-card";
import { TodayPlan } from "@/components/home/today-plan";
import { countReviewedToday } from "@/components/home/today-plan-state";
import { VisualLabRail } from "@/components/home/visual-lab-rail";
import { UserAvatar } from "@/components/user-avatar";
import { Page, SectionTitle, Shell } from "@/components/shell";
import { ResumeWhereCard } from "@/components/resume-where-card";
import { buttonVariants } from "@/components/ui/button-variants";
import { Progress } from "@/components/ui/progress";
import { BUILTIN_DECKS } from "@/content/catalog";
import { COMPETENCIES, STUDY_LEVEL_LABEL, type Competency } from "@/core/types";
import { competencyMastery, deckProgressPct, globalMastery, masteryBand } from "@/core/mastery";
import { pickTodayQuestions } from "@/core/quiz-engine";
import { isReviewDue } from "@/core/spaced-repetition";
import {
  canPlayDailyChallenge,
  DAILY_CHALLENGE_BONUS_XP,
  DAILY_CHALLENGE_QUESTIONS,
  DAILY_CHALLENGE_PASS_RATIO,
} from "@/lib/daily-challenge";
import { levelInfo } from "@/core/scoring";
import {
  effectiveDailyGoal,
  useDailyAnsweredToday,
  useDailyGoal,
  useDailyXpToday,
} from "@/lib/daily-goal";
import { dailyQuestionQuota, isTrialActive } from "@/lib/daily-quota";
import { effectiveStreak, weeklyXpForDisplay } from "@/lib/gamification/period-window";
import { buildContentIndex } from "@/lib/library/content-index";
import { useI18n } from "@/i18n";
import { seedBuiltinDecks } from "@/state/builtin-decks";
import { currentLeague, hasAccess, hasEntitlement, useAllDecks, useOptimus } from "@/state/store";
import { formatInt, todayKey } from "@/lib/utils";

// G51 — code-splitting : le store ne charge plus le catalogue ; cette route
// sème le cache des decks intégrés (évalué côté serveur comme côté client).
seedBuiltinDecks(BUILTIN_DECKS);

export const Route = createFileRoute("/")({ component: Home });

function Home() {
  const { t } = useI18n();
  const onboarded = useOptimus((s) => s.profile.onboarded);
  const hydrated = useOptimus((s) => s.hydrated);
  const finishHydration = useOptimus((s) => s.finishHydration);
  useEffect(() => {
    const fallback = window.setTimeout(() => finishHydration(), 250);
    return () => window.clearTimeout(fallback);
  }, [finishHydration]);
  if (!hydrated) return <HomeSkeleton />;
  if (!onboarded) return <Onboarding />;
  return (
    <Shell title={t("dash.today")}>
      <Dashboard />
    </Shell>
  );
}

function Dashboard() {
  const { t } = useI18n();
  const profile = useOptimus((s) => s.profile);
  const xp = useOptimus((s) => s.xp);
  const streak = useOptimus((s) => s.streak);
  const lastActiveDay = useOptimus((s) => s.lastActiveDay);
  const daily = useOptimus((s) => s.daily);
  const weeklyXp = useOptimus((s) => s.weeklyXp);
  const weeklyKey = useOptimus((s) => s.weeklyKey);
  const progress = useOptimus((s) => s.progress);
  const entitlements = useOptimus((s) => s.entitlements);
  const premiumTrial = useOptimus((s) => s.premiumTrial);
  const syncQueue = useOptimus((s) => s.syncQueue);
  const badges = useOptimus((s) => s.badges);
  const decks = useAllDecks();
  // D3 — compteurs du jour centralisés : un `daily` daté d'hier vaut 0, même
  // avant la première réponse (aucune lecture brute de `daily.answered`).
  const dailyAnswered = useDailyAnsweredToday();
  const dailyXp = useDailyXpToday();
  const quota = dailyQuestionQuota({
    daily,
    todayKey: todayKey(),
    isPremium:
      hasEntitlement("OPTIMUS_PRO", entitlements) || isTrialActive(premiumTrial, Date.now()),
  });
  const quotaBlocked = quota.blocked;
  const unlocked = decks.filter((d) => hasAccess(d, entitlements, profile.tier));
  const lvl = levelInfo(xp);
  /**
   * L4-2 — même normalisation qu'au profil : la semaine persistée ne vaut que
   * si c'est la semaine courante, et une série interrompue s'affiche à 0 sans
   * attendre la prochaine réponse.
   */
  const now = Date.now();
  const displayWeeklyXp = weeklyXpForDisplay(weeklyKey, weeklyXp, now);
  const displayStreak = effectiveStreak(lastActiveDay, streak, now);
  const league = currentLeague(displayWeeklyXp);
  const mastery = globalMastery(unlocked, progress);
  const band = masteryBand(mastery);
  // Session 11 — teaser « Garde de 7 jours » : prévenir avant le but, pas après.
  const streakToGo =
    !badges.includes("streak7") && displayStreak >= 5 && displayStreak < 7 ? 7 - displayStreak : 0;
  // Compteur aligné sur la page /revue (même prédicat exporté, même règle de
  // déduplication par identifiant de question que `pickTodayQuestions`) : le
  // nombre annoncé est exactement celui que l'étudiant retrouvera en ouvrant la
  // revue.
  const dueQuestionIds = new Set<string>();
  for (const deck of unlocked) {
    const seen = progress[deck.id]?.seen ?? {};
    for (const q of deck.questions) {
      if (isReviewDue(seen[q.id])) dueQuestionIds.add(q.id);
    }
  }
  const dueCount = dueQuestionIds.size;
  // P1 — révisions réellement faites aujourd'hui, SANS nouveau stockage : la
  // preuve de mode vient des événements `REVIEW_COMPLETED` du jour déjà
  // persistés dans la file de synchronisation. Une réponse en leçon ou en
  // examen blanc ne compte donc plus comme une révision.
  const reviewedToday = countReviewedToday(unlocked, progress, syncQueue);
  // P2 — objectif du profil (useDailyGoal) ; 10 seulement si aucun objectif
  // valide n'est choisi (target = 0 du hook).
  const { target: dailyGoalTarget } = useDailyGoal();
  const dailyGoal = effectiveDailyGoal(dailyGoalTarget);
  const todayItems = pickTodayQuestions(unlocked, progress, dailyGoal);
  // « Corpus disponible » et « session du jour non vide » sont deux notions :
  // un compte ayant tout vu n'a ni carte due ni carte neuve aujourd'hui
  // (`todayItems` vide) alors que ses decks débloqués sont pleins. Le plan du
  // jour doit lire « rien à réviser », pas « aucune question disponible ».
  const hasContent = unlocked.some((deck) => deck.questions.length > 0);
  // M1 — une compétence sans aucun item dans les decks débloqués renvoie 0 par
  // construction (competencyMastery) : elle n'est donc PAS « la plus fragile ».
  // On ne classe que les compétences réellement mesurables.
  const measured = new Set<Competency>();
  for (const deck of unlocked) {
    for (const q of deck.questions) measured.add(q.competency);
  }
  const comps = COMPETENCIES.filter((c) => measured.has(c))
    .map((c) => ({
      id: c,
      // Clé i18n : traduite au rendu (carte de maîtrise + plan du jour).
      label: `comp.${c}`,
      score: competencyMastery(unlocked, progress, c),
    }))
    .sort((a, b) => a.score - b.score);
  const weak = comps[0];
  const strong = comps[comps.length - 1];
  const dailyPct = Math.min(100, Math.round((dailyAnswered / dailyGoal) * 100));
  const remaining = Math.max(0, dailyGoal - dailyAnswered);

  const index = useMemo(
    () => buildContentIndex({ decks, entitlements, tier: profile.tier, includeTools: false }),
    [decks, entitlements, profile.tier],
  );
  const progressById = useMemo(() => {
    const map = new Map<string, number>();
    for (const deck of decks) {
      const pct = deckProgressPct(deck, progress[deck.id]);
      if (pct > 0) map.set(`deck:${deck.id}`, pct);
    }
    return map;
  }, [decks, progress]);

  const deckRail = useMemo(() => {
    const rows = index.filter((i) => i.kind === "deck" && !i.locked);
    const priorityNames = profile.prioritySubjects.map((s) => s.toLowerCase());
    return rows
      .map((item) => {
        let score = progressById.get(item.id) ? 1 : 0;
        if (priorityNames.some((p) => item.specialty.toLowerCase().includes(p))) score += 2;
        if (profile.studyYear > 0 && item.year === profile.studyYear) score += 2;
        if (profile.studyYear > 0 && item.year !== null && item.year !== profile.studyYear) {
          score -= Math.abs(item.year - profile.studyYear);
        }
        return { item, score };
      })
      .sort((a, b) => b.score - a.score || a.item.title.localeCompare(b.item.title))
      .slice(0, 3)
      .map((row) => row.item);
  }, [index, progressById, profile.prioritySubjects, profile.studyYear]);

  const caseRail = useMemo(() => index.filter((i) => i.kind === "case").slice(0, 3), [index]);

  return (
    <Page>
      <header className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <p
            className="optimus-kicker text-[11px] font-medium uppercase tracking-[0.16em]"
            title={profile.tier === "guest" ? undefined : t("dash.idTooltip")}
          >
            {profile.tier === "guest" ? t("dash.new") : profile.optimusId}
          </p>
          <h1 className="mt-1 truncate font-display text-3xl font-medium tracking-tight">
            {t("dash.hello", {
              name:
                profile.displayName && profile.displayName !== "Nouveau"
                  ? profile.displayName
                  : "",
            })}
          </h1>
          <p className="mt-1 text-sm text-muted">
            {(profile.studyLevel && STUDY_LEVEL_LABEL[profile.studyLevel]) ??
              t("dash.yearShort", { year: profile.studyYear })}
            {t("dash.levelSep")}
            {band.label}
            {t("dash.levelSep")}
            {t("dash.league", { label: league.label })}
          </p>
        </div>
        <Link
          to="/profil"
          aria-label={t("dash.openProfile")}
          className="optimus-interactive-card flex size-12 shrink-0 items-center justify-center rounded-[var(--radius-md)] shadow-[var(--shadow-border)]"
        >
          <UserAvatar className="size-full rounded-[var(--radius-md)]" iconClassName="size-6" />
        </Link>
      </header>

      {/* Action principale du jour — l'unique CTA mis en avant sur l'accueil. */}
      <section className="premium-hero mt-5 overflow-hidden rounded-[var(--radius-xl)] p-5 text-primary-fg shadow-[var(--shadow-md)]">
        <div className="flex items-center gap-5">
          <DailyProgress value={dailyPct} answered={dailyAnswered} goal={dailyGoal} />
          <div className="min-w-0 flex-1">
            <p className="optimus-kicker--hero text-xs font-medium uppercase tracking-[0.14em] opacity-75">
              {t("dash.sessionToday")}
            </p>
            <h2 className="mt-1 font-display text-2xl font-medium tracking-tight">
              {quotaBlocked
                ? "Quota du jour atteint"
                : remaining === 0
                  ? t("dash.goalReached")
                  : dailyAnswered > 0
                    ? t("dash.questionsLeft", { count: remaining })
                    : t("dash.ready")}
            </h2>
            <p className="mt-1 text-sm opacity-75">
              {dailyXp > 0 ? t("dash.xpToday", { xp: dailyXp }) : t("dash.noXpYet")}
            </p>
          </div>
        </div>
        {quotaBlocked ? (
          // D1 — le CTA principal ne mène jamais à une session que QuizPlayer
          // remplacera par son panneau « quota du jour ».
          <div className="mt-4 rounded-[var(--radius-lg)] bg-bg/10 p-3 text-sm" role="status">
            <p className="font-medium">Objectif atteint — revenez demain.</p>
            <p className="mt-1 text-xs leading-relaxed opacity-80">
              Quota gratuit : {Math.min(quota.used, quota.limit ?? quota.used)}/
              {quota.limit} questions aujourd’hui. La bibliothèque et les dossiers restent
              accessibles, ou passez à Premium pour des questions illimitées.
            </p>
            <Link
              to="/pro"
              className="mt-2 inline-flex min-h-11 items-center gap-1 text-sm font-semibold underline underline-offset-4 hover:opacity-80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              Découvrir Optimus Pro
              <ChevronRight className="size-4" aria-hidden />
            </Link>
          </div>
        ) : todayItems.length > 0 ? (
          <Link
            to="/revue"
            search={{ mode: "today" }}
            data-primary-cta="true"
            className={buttonVariants({ className: "mt-4 w-full bg-bg text-fg hover:bg-bg/90" })}
          >
            {dailyAnswered > 0
              ? t("dash.continueSession")
              : t("dash.startWith", { count: todayItems.length })}
            <ChevronRight className="size-4" />
          </Link>
        ) : (
          <Link
            to="/bibliotheque"
            data-primary-cta="true"
            className={buttonVariants({ className: "mt-4 w-full bg-bg text-fg hover:bg-bg/90" })}
          >
            {t("dash.exploreLibrary")}
          </Link>
        )}
      </section>

      {/* Itinéraire de session : UN parcours ordonné (réviser → combler une
          lacune → se tester) alimenté par les données réelles du jour. Les
          anciennes grilles « modes » et « accès rapide » répétaient trois fois
          les mêmes destinations ; elles sont remplacées par ce plan. */}
      <TodayPlan
        dueCount={dueCount}
        mastery={mastery}
        gap={weak ? { label: weak.label, score: weak.score } : null}
        hasContent={hasContent}
        reviewedToday={reviewedToday}
        dailyAnswered={dailyAnswered}
        dailyGoal={dailyGoal}
        reviewLimit={dailyGoal}
        quotaBlocked={quotaBlocked}
      />

      {/* LOT 14 — entrée discrète du « Défi du jour ». Volontairement une ligne
          secondaire : le CTA principal et le plan du jour restent inchangés. */}
      <DailyChallengeEntry />

      {/* Reprendre où vous étiez (Session 10 — UX navigation) */}
      <ResumeWhereCard />

      <div className="mt-3 grid grid-cols-3 gap-2">
        <StatChip
          icon={<Flame className="size-4 text-primary" />}
          label={t("dash.streak")}
          value={`${displayStreak} j`}
        />
        <StatChip
          icon={<Zap className="size-4 text-primary" />}
          label={t("dash.todayLabel")}
          value={`${dailyXp} XP`}
        />
        <StatChip
          icon={<Sparkles className="size-4 text-primary" />}
          label={t("dash.level")}
          value={`${lvl.level}`}
        />
      </div>

      {/* Rails de contenu */}
      <section className="mt-8">
        <SectionTitle
          kicker={t("dash.forYou")}
          title={t("dash.recommendedDecks")}
          action={
            <Link to="/bibliotheque" className="text-sm text-muted hover:text-accent">
              {t("nav.library")}
            </Link>
          }
        />
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {deckRail.map((item) => (
            <ContentCard key={item.id} item={item} progress={progressById.get(item.id)} />
          ))}
        </div>
      </section>

      <section className="mt-8">
        <SectionTitle
          kicker={t("dash.reasoning")}
          title={t("dash.clinicalCases")}
          action={
            <Link to="/cas" className="text-sm text-muted hover:text-accent">
              {t("dash.allCases")}
            </Link>
          }
        />
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {caseRail.map((item) => (
            <ContentCard key={item.id} item={item} />
          ))}
        </div>
      </section>

      {/* Labo visuel — sections premium en images réelles */}
      <section className="mt-8">
        <SectionTitle kicker="Apprendre par l'image" title="Labo visuel" />
        <VisualLabRail />
      </section>

      <section className="mt-8">
        <LevelBar />

        {/* streak-dashboard */}
        <section className="mb-4 flex items-center gap-3 rounded-[var(--radius-lg)] bg-card p-3 shadow-[var(--shadow-border)]">
          <span className="flex size-10 items-center justify-center rounded-full bg-warn/15 text-warn">
            <Flame className="size-5" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="optimus-kicker text-[11px] font-medium uppercase tracking-[0.16em]">
              {t("dash.dailyStreak")}
            </p>
            <p className="mt-0.5 text-sm font-medium">
              {displayStreak > 0
                ? t("dash.streakDays", { count: displayStreak })
                : t("dash.startStreak")}
            </p>
            {streakToGo > 0 ? (
              <p className="mt-1 text-xs text-warn">{t("dash.streakTeaser", { days: streakToGo })}</p>
            ) : null}
          </div>
          <span className="optimus-kpi font-mono text-xs tabular-nums">
            {t("dash.streakBonus")}
          </span>
        </section>

        <SectionTitle kicker={t("dash.progression")} title={t("dash.clinicalLevel")} />
        <div className="optimus-card p-4">
          {/* Session 11 — indicateur unique : la maîtrise globale porte la barre,
              le niveau/XP devient une lecture secondaire sans barre dédiée. */}
          <div className="flex items-center justify-between text-sm">
            <span className="text-muted">{t("dash.globalMastery")}</span>
            <span className="optimus-kpi font-mono tabular-nums">{mastery}%</span>
          </div>
          <Progress
            className="mt-2"
            value={mastery}
            barClassName="optimus-progress-fill bg-fg/70"
          />
          <div className="mt-3 flex items-center justify-between text-sm">
            <span className="text-muted">
              {t("dash.levelWithTitle", { level: lvl.level, title: lvl.title })}
            </span>
            <span className="optimus-kpi font-mono text-xs tabular-nums">{formatInt(xp)} XP</span>
          </div>

          {mastery > 0 && weak ? (
            comps.length >= 2 && strong ? (
              <div className="mt-4 grid grid-cols-2 gap-2">
                <div className="rounded-[var(--radius-md)] bg-secondary p-3">
                  <p className="optimus-kicker text-[11px] uppercase tracking-wider">
                    {t("dash.toStrengthen")}
                  </p>
                  <p className="mt-1 truncate text-sm font-medium">{t(weak.label)}</p>
                </div>
                <div className="rounded-[var(--radius-md)] bg-secondary p-3">
                  <p className="optimus-kicker text-[11px] uppercase tracking-wider">
                    {t("dash.strongPoint")}
                  </p>
                  <p className="mt-1 truncate text-sm font-medium">{t(strong.label)}</p>
                </div>
              </div>
            ) : (
              // Une seule compétence mesurée : pas de « point fort » distinct,
              // donc une seule carte — jamais le même nom affiché deux fois.
              <div className="mt-4 rounded-[var(--radius-md)] bg-secondary p-3">
                <p className="optimus-kicker text-[11px] uppercase tracking-wider">
                  {t("dash.toStrengthen")}
                </p>
                <p className="mt-1 truncate text-sm font-medium">{t(weak.label)}</p>
              </div>
            )
          ) : (
            <div className="mt-4 rounded-[var(--radius-md)] bg-secondary p-3 text-sm text-muted">
              {t("dash.masteryPending")}
              <div className="mt-3">
                {!quotaBlocked && todayItems.length > 0 ? (
                  <Link
                    to="/revue"
                    search={{ mode: "today" }}
                    data-secondary-action="true"
                    className="inline-flex min-h-[44px] items-center gap-1 text-sm font-medium text-primary underline underline-offset-4 hover:text-fg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    {t("dash.startFirstSession")}
                    <ChevronRight className="size-3.5" aria-hidden />
                  </Link>
                ) : (
                  <Link
                    to="/bibliotheque"
                    data-secondary-action="true"
                    className="inline-flex min-h-[44px] items-center gap-1 text-sm font-medium text-primary underline underline-offset-4 hover:text-fg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    {t("dash.exploreLibrary")}
                    <ChevronRight className="size-3.5" aria-hidden />
                  </Link>
                )}
              </div>
            </div>
          )}
        </div>
      </section>

      <section className="mt-8">
        <SectionTitle kicker={t("dash.more")} title={t("dash.toolsAccess")} />
        <div className="flex flex-wrap gap-2">
          <Link to="/import" className={buttonVariants({ variant: "secondary", size: "sm" })}>
            <Upload className="size-4" />
            {t("nav.importDeck")}
          </Link>
          {decks.some((d) => !hasAccess(d, entitlements, profile.tier)) ? (
            <Link to="/pro" className={buttonVariants({ variant: "secondary", size: "sm" })}>
              <Lock className="size-4" />
              {t("dash.premiumOffers")}
            </Link>
          ) : null}
        </div>
      </section>

      {/* Comparateur Gratuit vs Premium (vague business) */}
      <section className="mt-8">
        <SectionTitle title={t("dash.compareTitle")} />
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="optimus-card p-4">
            <p className="optimus-kicker text-[11px] font-medium uppercase tracking-[0.16em] text-muted">
              {t("dash.compareFree")}
            </p>
            <p className="mt-1.5 text-sm leading-relaxed text-muted">
              {t("dash.compareFreeLine")}
            </p>
          </div>
          <div className="premium-hero rounded-[var(--radius-xl)] p-4 text-primary-fg shadow-[var(--shadow-md)]">
            <p className="optimus-kicker--hero text-[11px] font-medium uppercase tracking-[0.16em] opacity-75">
              {t("dash.comparePremium")}
            </p>
            <p className="mt-1.5 text-sm leading-relaxed opacity-80">
              {t("dash.comparePremiumLine")}
            </p>
          </div>
        </div>
        <Link
          to="/tarifs"
          className={buttonVariants({ variant: "secondary", size: "sm", className: "mt-3" })}
        >
          {t("dash.compareCta")}
          <ChevronRight className="size-4" />
        </Link>
      </section>

      <div className="mt-8">
        <PwaInstallCard />
      </div>
    </Page>
  );
}

function DailyChallengeEntry() {
  const lastPlayed = useOptimus((s) => s.dailyChallenge.lastPlayed);
  const bestScore = useOptimus((s) => s.dailyChallenge.bestScore);
  // Le verrou est relu au rendu : à minuit local, l'entrée repasse d'elle-même
  // de « revenez demain » à « une tentative ».
  const playedToday = !canPlayDailyChallenge(lastPlayed, new Date());
  const passLabel = Math.round(DAILY_CHALLENGE_PASS_RATIO * DAILY_CHALLENGE_QUESTIONS);
  return (
    <Link
      to="/defi"
      data-daily-challenge-entry="true"
      className="optimus-interactive-card mt-3 flex min-h-11 items-center gap-3 rounded-[var(--radius-lg)] bg-card px-4 py-3 shadow-[var(--shadow-border)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-primary-soft text-primary">
        <Sparkles className="size-4" aria-hidden />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-medium text-fg">
          Défi du jour · {DAILY_CHALLENGE_QUESTIONS} questions
        </span>
        <span className="mt-0.5 block text-xs text-muted">
          {playedToday
            ? `Revenez demain · meilleur score ${bestScore}/${DAILY_CHALLENGE_QUESTIONS}`
            : `Une tentative · 60 s · +${DAILY_CHALLENGE_BONUS_XP} XP si ≥ ${passLabel}/${DAILY_CHALLENGE_QUESTIONS}`}
        </span>
      </span>
      <ChevronRight className="size-4 shrink-0 text-muted" aria-hidden />
    </Link>
  );
}

function StatChip({ icon, label, value }: { icon: ReactNode; label: string; value: string }) {
  return (
    <div className="flex min-w-0 items-center gap-1.5 rounded-[var(--radius-lg)] bg-card px-2 py-2 shadow-[var(--shadow-border)] sm:gap-2 sm:px-3 sm:py-3">
      <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-primary-soft sm:size-7">
        {icon}
      </span>
      <div className="min-w-0">
        <p className="optimus-kicker truncate text-[10px] font-medium uppercase tracking-wider sm:text-[11px]">
          {label}
        </p>
        <p className="optimus-kpi truncate font-mono text-xs tabular-nums sm:text-sm">{value}</p>
      </div>
    </div>
  );
}

function DailyProgress({
  value,
  answered,
  goal,
}: {
  value: number;
  answered: number;
  goal: number;
}) {
  const { t } = useI18n();
  const radius = 28;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference - (value / 100) * circumference;

  return (
    <div
      className="relative size-[4.5rem] shrink-0"
      role="progressbar"
      aria-label={t("dash.dailyGoalAria", { answered, goal })}
      aria-valuemin={0}
      aria-valuemax={goal}
      aria-valuenow={Math.min(answered, goal)}
    >
      <svg className="size-full -rotate-90" viewBox="0 0 72 72" aria-hidden="true">
        <circle
          cx="36"
          cy="36"
          r={radius}
          fill="none"
          stroke="currentColor"
          strokeWidth="6"
          className="opacity-20"
        />
        {/* Oxford Signature — l'anneau GLISSE vers sa nouvelle valeur quand la
            progression du jour change (700 ms, easing doux) au lieu de sauter. */}
        <circle
          cx="36"
          cy="36"
          r={radius}
          fill="none"
          stroke="currentColor"
          strokeWidth="6"
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          className="optimus-progress-fill transition-[stroke-dashoffset] duration-700 ease-out"
        />
      </svg>
      <span className="absolute inset-0 flex flex-col items-center justify-center leading-none">
        <strong className="font-display text-xl font-medium">{answered}/{goal}</strong>
        <span className="mt-1 text-[11px] opacity-70">{t("dash.questionsUnit")}</span>
      </span>
    </div>
  );
}

function HomeSkeleton() {
  const { t } = useI18n();
  return (
    <div className="min-h-dvh bg-bg" aria-busy="true" aria-label={t("dash.skeletonLoading")}>
      <div className="mx-auto max-w-2xl px-5 py-6">
        <div className="flex items-center justify-between gap-4">
          <div className="space-y-2">
            <div className="optimus-skeleton h-3 w-20 rounded-full" />
            <div className="optimus-skeleton h-8 w-48 rounded-[var(--radius-sm)]" />
            <div className="optimus-skeleton h-4 w-36 rounded-full" />
          </div>
          <div className="optimus-skeleton size-12 rounded-[var(--radius-md)]" />
        </div>
        <div className="optimus-skeleton mt-6 h-44 rounded-[var(--radius-xl)]" />
        <div className="mt-3 grid grid-cols-3 gap-2">
          <div className="optimus-skeleton h-16 rounded-[var(--radius-lg)]" />
          <div className="optimus-skeleton h-16 rounded-[var(--radius-lg)]" />
          <div className="optimus-skeleton h-16 rounded-[var(--radius-lg)]" />
        </div>
        <div className="optimus-skeleton mt-8 h-28 rounded-[var(--radius-xl)]" />
        <span className="sr-only">{t("dash.skeletonSr")}</span>
      </div>
    </div>
  );
}

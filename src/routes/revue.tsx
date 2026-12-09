import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { CheckCircle2 } from "lucide-react";
import { EmptyState } from "@/components/empty-state";
import { QuizPlayer, type QuizItem } from "@/components/quiz-player";
import { Page, Shell } from "@/components/shell";
import { buttonVariants } from "@/components/ui/button-variants";
import { pickTodayQuestions, questionXp } from "@/core/quiz-engine";
import { isReviewDue } from "@/core/spaced-repetition";
import { effectiveDailyGoal, useDailyGoal } from "@/lib/daily-goal";
import { seedBuiltinDecks } from "@/state/builtin-decks";
import { BUILTIN_DECKS } from "@/content/catalog";
import { hasAccess, useAllDecks, useOptimus } from "@/state/store";

type Search = { mode?: "today" | "revue" };

// G51 — code-splitting : le store ne charge plus le catalogue ; cette route
// sème le cache des decks intégrés (évalué côté serveur comme côté client).
seedBuiltinDecks(BUILTIN_DECKS);

export const Route = createFileRoute("/revue")({
  validateSearch: (s: Record<string, unknown>): Search => ({
    mode: s.mode === "today" ? "today" : "revue",
  }),
  component: RevuePage,
});

function RevuePage() {
  const { mode } = Route.useSearch();
  const navigate = useNavigate();
  const decks = useAllDecks();
  const progress = useOptimus((s) => s.progress);
  const entitlements = useOptimus((s) => s.entitlements);
  const tier = useOptimus((s) => s.profile.tier);
  const recordAnswer = useOptimus((s) => s.recordAnswer);
  const unlocked = decks.filter((d) => hasAccess(d, entitlements, tier));

  // UX-01B / M3 — une seule source pour la limite : l'objectif effectif
  // (`effectiveDailyGoal`), exactement celui qui alimente le tirage du jour et
  // le « N cartes dues » annoncé sur l'accueil. Plus de plafond codé en dur.
  const { target: dailyGoalTarget } = useDailyGoal();
  const limit = effectiveDailyGoal(dailyGoalTarget);

  const today = pickTodayQuestions(unlocked, progress, limit);
  // Cartes dues, dédupliquées par identifiant de question (même règle que
  // `pickTodayQuestions`) : le compteur de l'accueil applique la même règle,
  // donc le nombre annoncé ne peut pas diverger du nombre listé.
  const seenDue = new Set<string>();
  const dueItems: QuizItem[] = [];
  for (const deck of unlocked) {
    const seen = progress[deck.id]?.seen ?? {};
    for (const question of deck.questions) {
      if (!isReviewDue(seen[question.id])) continue;
      if (seenDue.has(question.id)) continue;
      seenDue.add(question.id);
      dueItems.push({ question, deckTitle: deck.title });
    }
  }
  const items: QuizItem[] =
    mode === "today"
      ? today.map((row) => ({ question: row.question, deckTitle: row.deck.title }))
      : dueItems.slice(0, limit);
  const deckByQuestion = new Map<string, string>();
  for (const row of today) deckByQuestion.set(row.question.id, row.deck.id);
  for (const deck of unlocked) {
    for (const q of deck.questions) if (!deckByQuestion.has(q.id)) deckByQuestion.set(q.id, deck.id);
  }

  return (
    <Shell title="Réviser">
      <Page>
        <p className="text-[11px] font-medium uppercase tracking-[0.16em] text-muted">Répétition espacée</p>
        <h1 className="mt-1 font-display text-3xl font-medium tracking-tight md:text-4xl">
          {mode === "today" ? "Session du jour" : "Révisions"}
        </h1>
        <p className="mt-2 max-w-lg text-sm leading-relaxed text-muted">
          Les cartes fragiles reviennent vite, les consolidées plus tard. Fonctionne sans Internet.
        </p>
        {items.length === 0 ? (
          <EmptyState
            className="mt-10"
            icon={CheckCircle2}
            title="Rien à réviser pour l’instant"
            description="Vos cartes fragiles reviendront à leur échéance. Avancez un deck, les prochaines sessions suivront."
            action={
              <Link to="/parcours" className={buttonVariants({})}>
                Ouvrir le parcours
              </Link>
            }
          />
        ) : (
          <div className="mt-6">
            <QuizPlayer
              items={items}
              onAnswer={(item, ok, combo) => {
                const deckId = deckByQuestion.get(item.question.id);
                if (!deckId) return;
                recordAnswer({
                  deckId,
                  questionId: item.question.id,
                  ok,
                  xp: questionXp(item.question.difficulty, combo, ok),
                  mode: "revue",
                });
              }}
              onFinish={() => void navigate({ to: "/" })}
              finishLabel="Retour à l’accueil"
            />
          </div>
        )}
      </Page>
    </Shell>
  );
}

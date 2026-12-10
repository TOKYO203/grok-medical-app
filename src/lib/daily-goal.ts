import { useEffect, useState } from "react";
import { DAILY_GOALS, type DailyGoalId } from "@/data/onboarding";
import { todayKey } from "@/lib/utils";
import { dailyAnsweredToday, dailyXpToday } from "@/lib/daily-quota.ts";
import { useOptimus } from "@/state/store";

export {
  DEFAULT_DAILY_GOAL,
  effectiveDailyGoal,
} from "./daily-goal-target.ts";

const KEY = "optimus.dailyGoal";

/**
 * Sélecteur unique des réponses comptées aujourd'hui : 0 tant que
 * `daily.key` ne correspond pas au jour courant, même avant la première
 * réponse (aucune lecture brute de `daily.answered` dans l'UI).
 */
export function useDailyAnsweredToday(): number {
  const daily = useOptimus((s) => s.daily);
  return dailyAnsweredToday(daily, todayKey());
}

/** XP du jour (0 si le compteur persisté date d'un autre jour). */
export function useDailyXpToday(): number {
  const daily = useOptimus((s) => s.daily);
  return dailyXpToday(daily, todayKey());
}

export function useDailyGoal() {
  const [goalId, setGoalId] = useState<DailyGoalId | null>(null);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const raw = window.localStorage.getItem(KEY) as DailyGoalId | null;
    if (raw && DAILY_GOALS.some((g) => g.id === raw)) setGoalId(raw);
  }, []);

  const daily = useOptimus((s) => s.daily);
  const answered = dailyAnsweredToday(daily, todayKey());
  const streak = useOptimus((s) => s.streak);

  const goal = goalId ? DAILY_GOALS.find((g) => g.id === goalId) ?? null : null;
  const target = goal?.target ?? 0;
  const pct = target > 0 ? Math.min(100, Math.round((answered / target) * 100)) : 0;
  const done = pct >= 100;

  return { goalId, goal, answered, target, pct, done, streak };
}

import { createFileRoute, Link } from "@tanstack/react-router";
import { ChevronLeft } from "lucide-react";
import { Page, Shell, PageHeader } from "@/components/shell";
import { getLesson, listLevelLessons, isLevel } from "@/lib/ecg/parcours/catalog";
import { LessonContent } from "@/components/ecg/parcours/LessonContent";
import { CheckQuiz } from "@/components/ecg/parcours/CheckQuiz";
import { markLessonComplete } from "@/lib/ecg/parcours/progression";
import { Certificate } from "@/components/ecg/parcours/Certificate";

export const Route = createFileRoute("/ecg/niveau/$letter/$leconId")({
  component: LessonPage,
});

function LessonPage() {
  const { letter, leconId } = Route.useParams();
  const lesson = getLesson(leconId);

  if (!lesson || !isLevel(letter)) {
    return (
      <Shell title="ECG">
        <Page className="mx-auto max-w-2xl">
          <p>Leçon introuvable : {leconId}</p>
          <Link to="/ecg" className="text-sm text-subtle hover:underline">← Retour au parcours</Link>
        </Page>
      </Shell>
    );
  }

  function handleQuizComplete(score: number) {
    if (score >= 70) markLessonComplete(lesson!.id, score);
  }

  const siblings = listLevelLessons(letter);
  const idx = siblings.findIndex((l) => l.id === lesson.id);
  const nextLesson = idx >= 0 && idx < siblings.length - 1 ? siblings[idx + 1] : null;

  return (
    <Shell title={`ECG · ${lesson.title}`}>
      <Page className="mx-auto max-w-2xl" header={
        <PageHeader kicker={`Niveau ${letter} · Leçon ${lesson.order}`} title={lesson.title} description={`${lesson.durationMin} min`} />
      }>
        <div className="mb-4 flex flex-wrap items-center gap-3">
          <Link to="/ecg/niveau/$letter" params={{ letter }} className="inline-flex items-center gap-1 text-sm text-subtle hover:underline">
            <ChevronLeft size={14} /> Niveau {letter}
          </Link>
          <Link to="/ecg/methode" className="ml-auto inline-flex items-center gap-1 text-sm text-primary hover:underline">
            Fiche méthode en 8 étapes →
          </Link>
        </div>

        <div className="mb-6">
          <h3 className="mb-2 text-sm font-semibold">Objectifs</h3>
          <ul className="list-disc space-y-1 pl-5 text-sm text-subtle">
            {lesson.objectives.map((obj, i) => <li key={i}>{obj}</li>)}
          </ul>
        </div>

        <LessonContent blocks={lesson.content} />

        <div className="mt-8 rounded-xl bg-secondary p-4">
          <h3 className="mb-2 font-semibold">Ce qu'il faut retenir</h3>
          <ul className="space-y-1 text-sm">
            {lesson.keyPoints.map((kp, i) => <li key={i} className="flex gap-2"><span aria-hidden>✅</span><span>{kp}</span></li>)}
          </ul>
        </div>

        <div className="mt-6">
          <CheckQuiz
          questions={lesson.checkQuiz}
          onComplete={handleQuizComplete}
        />

        {lesson.isExam && lesson.passThreshold && (
          <Certificate
            lessonId={lesson.id}
            passThreshold={lesson.passThreshold}
          />
        )}
        </div>

        {lesson.caseStudy && (
          <div className="mt-6 rounded-xl border border-border p-4">
            <h3 className="mb-2 font-semibold">Cas d'application</h3>
            <p className="mb-3 text-sm text-subtle">Mettez en pratique avec un cas guidé.</p>
            <Link
              to="/ecg/$id"
              params={{ id: lesson.caseStudy }}
              className="inline-block rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-fg"
            >
              Étudier le cas →
            </Link>
          </div>
        )}

        {nextLesson && (
          <div className="mt-6">
            <Link
              to="/ecg/niveau/$letter/$leconId"
              params={{ letter, leconId: nextLesson.id }}
              className="inline-flex items-center gap-1 rounded-lg border border-border px-4 py-2 text-sm font-medium hover:border-border-strong"
            >
              Leçon suivante : {nextLesson.title} →
            </Link>
          </div>
        )}

        <p className="mt-8 border-t border-border pt-4 text-xs text-subtle">
          Contenu pédagogique pour étudiants — ne remplace pas l'avis d'un médecin ni le jugement clinique. Les
          valeurs et seuils cités sont des repères de lecture ; toute décision clinique relève du praticien.
        </p>
      </Page>
    </Shell>
  );
}

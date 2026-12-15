import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import {
  ArrowUpRight,
  Award,
  Bell,
  BookOpen,
  Brain,
  Camera,
  Check,
  CheckCircle2,
  ChevronRight,
  ClipboardList,
  Clock,
  Cloud,
  Copy,
  Crown,
  Download,
  Flame,
  Fingerprint,
  GraduationCap,
  HeartPulse,
  HelpCircle,
  ImagePlus,
  Info,
  Library,
  Lock,
  Mail,
  Medal,
  Pencil,
  Search,
  Share2,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Star,
  Stethoscope,
  Target,
  Trophy,
  type LucideIcon,
} from "lucide-react";
import { USER_AVATARS, UserAvatar } from "@/components/user-avatar";
import { ProgressCurve } from "@/components/user/ProgressCurve";
import { ExperienceControls } from "@/components/experience-controls";
import { AccentSelector, ThemeSelector } from "@/components/theme-toggle";
import { Page, SectionTitle, Shell } from "@/components/shell";
// Les deux boutons partagent la même base visuelle (Lot P2), mais leurs APIs
// diffèrent : `Button` historique (variantes outline/paper, tailles icon/pill)
// et `DsButton` (état `loading`, `fullWidth`). Les deux imports restent donc
// nécessaires ici ; `DsButton` sert au bouton de déconnexion avec spinner.
import { Button } from "@/components/ui/button";
import QRCode from "react-qr-code";
import { Button as DsButton } from "@/components/ui/ds/Button";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import { BADGE_CATALOG, type BadgeId } from "@/content/badges";
import { PROFESSIONAL_LEVELS, YEARS } from "@/content/catalog";
import { DAILY_GOALS, SUBJECT_CATEGORIES, type DailyGoalId } from "@/data/onboarding";
import {
  getNotificationPermission,
  isNotificationSupported,
  requestNotificationPermission,
} from "@/lib/notifications/daily-reminder";
import { levelInfo } from "@/core/scoring";
import { STUDY_LEVEL_LABEL, type CoverId, type StudyLevel } from "@/core/types";
import { useI18n, LOCALES } from "@/i18n";
import { markLocaleChosen } from "@/i18n/detect";
import { getAuthRuntimeStatus, type AuthRuntimeStatus } from "@/lib/auth/runtime-status";
import { useAppUser } from "@/hooks/useAppUser";
import { resetContentSession } from "@/lib/cloud/content-session";
import { signOutCloud } from "@/lib/cloud/session";
import { syncWithCloud } from "@/lib/sync-engine";
import { useAuth } from "@/hooks/useAuth";
import {
  dataUrlToImageBlob,
  deleteProfileCover,
  loadProfileCover,
  saveProfileCover,
} from "@/lib/profile-cover-storage";
import { badgeGoals } from "@/lib/gamification/badge-progress";
import { effectiveStreak, weeklyXpForDisplay } from "@/lib/gamification/period-window";
import { collectionStats } from "@/lib/collection";
import { cn, todayKey } from "@/lib/utils";
import { currentLeague, useAllDecks, useOptimus } from "@/state/store";
import { toast } from "sonner";

export const Route = createFileRoute("/profil")({ component: ProfilPage });

const COVERS: {
  id: CoverId;
  label: string;
  image?: string;
  className?: string;
}[] = [
  {
    id: "hautes-terres",
    label: "Hautes Terres",
    image: "/profile-covers/hautes-terres.webp",
  },
  {
    id: "baobab",
    label: "Allée des Baobabs",
    image: "/profile-covers/baobabs.webp",
  },
  { id: "canal", label: "Canal des Pangalanes", image: "/profile-covers/canal.jpg" },
  {
    id: "clinique",
    label: "Clinique",
    className: "cover-clinique",
    image: "/profile-covers/clinique.jpg",
  },
  { id: "tsingy", label: "Tsingy de Bemaraha", image: "/profile-covers/tsingy.jpg" },
  { id: "ocean", label: "Océan Indien", image: "/profile-covers/ocean.jpg" },
  { id: "rizieres", label: "Rizières", image: "/profile-covers/rizieres.jpg" },
];

const BADGE_ICONS: Record<string, LucideIcon> = {
  firstStep: Sparkles,
  streak7: Flame,
  q100: Award,
  firstCase: Stethoscope,
  cardio90: HeartPulse,
  modules5: GraduationCap,
  firstImport: Download,
  diagnostic: Search,
  reviewer: Brain,
  tropical: Medal,
  exam: Trophy,
};

const LOCALE_LABEL: Record<string, string> = {
  fr: "Français",
  en: "English",
  es: "Español",
  pt: "Português",
};

/**
 * Origine de repli pour le QR de parrainage : elle doit être identique côté
 * serveur et côté navigateur au premier rendu (sinon mismatch d'hydratation),
 * d'où une constante et non `window.location.origin`. L'effet ci-dessous
 * remplace ensuite par l'origine réelle de l'appareil.
 */
const FALLBACK_ORIGIN = "https://optimusmedical.pages.dev";

async function compressImage(file: File, maxSize = 256): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement("canvas");
        const ratio = Math.min(maxSize / img.width, maxSize / img.height, 1);
        canvas.width = Math.round(img.width * ratio);
        canvas.height = Math.round(img.height * ratio);
        const ctx = canvas.getContext("2d");
        if (!ctx) return reject(new Error("no 2d ctx"));
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL("image/jpeg", 0.82));
      };
      img.onerror = reject;
      img.src = String(reader.result);
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

/* -------------------------------------------------------------------------- */
/* QR de parrainage — encre dérivée de la palette (jamais un hex hors jeton)   */
/* -------------------------------------------------------------------------- */

const QR_BG = "#FFFFFF";
const QR_INK_FALLBACK = "#1D1B18";

function parseHexColor(value: string): [number, number, number] | null {
  const hex = value.replace(/^#/, "").trim();
  if (hex.length === 3) {
    return [0, 1, 2].map((i) => parseInt(hex[i] + hex[i], 16)) as [number, number, number];
  }
  if (hex.length === 6 && /^[0-9a-f]+$/i.test(hex)) {
    return [
      parseInt(hex.slice(0, 2), 16),
      parseInt(hex.slice(2, 4), 16),
      parseInt(hex.slice(4, 6), 16),
    ];
  }
  return null;
}

function relativeLuminance([r, g, b]: [number, number, number]): number {
  const channel = (value: number) => {
    const s = value / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
}

const QR_INK_FALLBACK_RGB: [number, number, number] = [29, 27, 24];

function qrInkFromPrimary(raw: string): string {
  let rgb = parseHexColor(raw) ?? QR_INK_FALLBACK_RGB;
  // Le QR est toujours posé sur un carré blanc : il faut un module très sombre
  // (contraste ≥ 7:1) pour rester scannable, y compris en thème sombre où
  // `--app-primary` est clair. On assombrit par paliers en conservant la teinte.
  let guard = 0;
  while ((1.05 / (relativeLuminance(rgb) + 0.05)) < 7 && guard < 24) {
    rgb = [
      Math.floor(rgb[0] * 0.88),
      Math.floor(rgb[1] * 0.88),
      Math.floor(rgb[2] * 0.88),
    ];
    guard += 1;
  }
  return `#${rgb.map((c) => c.toString(16).padStart(2, "0")).join("")}`;
}

/** Encre QR réactive au thème et à la palette d'accent (suit `--app-primary`). */
function useQrInk(): string {
  const [ink, setInk] = useState(QR_INK_FALLBACK);
  useEffect(() => {
    const read = () => {
      const raw = getComputedStyle(document.documentElement).getPropertyValue("--app-primary");
      setInk(qrInkFromPrimary(raw || QR_INK_FALLBACK));
    };
    read();
    const observer = new MutationObserver(read);
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["data-theme", "data-accent"],
    });
    return () => observer.disconnect();
  }, []);
  return ink;
}

function ProfilPage() {
  const { locale, setLocale, t } = useI18n();
  const qrInk = useQrInk();
  const profile = useOptimus((state) => state.profile);
  const update = useOptimus((state) => state.updateProfile);
  const xp = useOptimus((state) => state.xp);
  const xpHistory = useOptimus((state) => state.xpHistory);
  const studyMs = useOptimus((state) => state.studyMs);
  const streak = useOptimus((state) => state.streak);
  const lastActiveDay = useOptimus((state) => state.lastActiveDay);
  const weeklyXp = useOptimus((state) => state.weeklyXp);
  const weeklyKey = useOptimus((state) => state.weeklyKey);
  const badges = useOptimus((state) => state.badges);
  const queue = useOptimus((state) => state.syncQueue);
  const purchases = useOptimus((state) => state.purchases);
  const reviewsSucceeded = useOptimus((state) => state.reviewsSucceeded);
  const casesCompleted = useOptimus((state) => state.casesCompleted);
  const diagnosticsCompleted = useOptimus((state) => state.diagnosticsCompleted);
  const importedDecks = useOptimus((state) => state.importedDecks);
  const allProgress = useOptimus((state) => state.progress);
  const fichesRead = useOptimus((state) => state.fichesRead);
  /**
   * Identité unique : Supabase en production, repli Better Auth sinon. Avant, le
   * bandeau « compte connecté » et le reste de la page pouvaient répondre deux
   * choses différentes (« Compte Optimus connecté » à côté d'un formulaire
   * demandant de se connecter).
   */
  const { user, isPending: authPending } = useAppUser();
  const cloudAuth = useAuth();
  const [syncReport, setSyncReport] = useState<{ ok: boolean; message: string } | null>(null);
  const [name, setName] = useState(profile.displayName);
  const [editing, setEditing] = useState(false);
  const [customCoverUrl, setCustomCoverUrl] = useState<string | null>(null);
  const [coverStorageError, setCoverStorageError] = useState<string | null>(null);
  const [cloudStatus, setCloudStatus] = useState<AuthRuntimeStatus | null>(null);
  const [referralCopied, setReferralCopied] = useState(false);
  const [openBadge, setOpenBadge] = useState<BadgeId | null>(null);
  /**
   * L'URL de parrainage dépend de `window.location.origin` : la calculer pendant
   * le rendu serveur puis dans le navigateur produisait un mismatch d'hydratation
   * sur le QR code. On part de l'origine de production (rendu serveur ET premier
   * rendu client identiques), puis l'effet bascule sur l'origine réelle.
   */
  const [referralUrl, setReferralUrl] = useState(
    FALLBACK_ORIGIN + "/?ref=" + profile.optimusId,
  );

  useEffect(() => {
    let cancelled = false;
    void getAuthRuntimeStatus()
      .then((status) => {
        if (!cancelled) setCloudStatus(status);
      })
      .catch(() => {
        /* sonde indisponible — le bouton de connexion reste masqué */
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    setReferralUrl(window.location.origin + "/?ref=" + profile.optimusId);
  }, [profile.optimusId]);

  const level = levelInfo(xp);
  /**
   * L4-2 — les compteurs persistés ne sont remis à zéro qu'à la prochaine
   * activité : on normalise ici à la lecture (semaine en cours, série encore
   * vivante) pour ne jamais afficher une semaine passée ou une série rompue.
   */
  const now = Date.now();
  const displayWeeklyXp = weeklyXpForDisplay(weeklyKey, weeklyXp, now);
  const displayStreak = effectiveStreak(lastActiveDay, streak, now);
  const allDecks = useAllDecks();
  const badgeGoalList = useMemo(
    () =>
      badgeGoals({
        badges,
        streak: displayStreak,
        reviewsSucceeded,
        casesCompleted: casesCompleted.length,
        diagnosticsCompleted: diagnosticsCompleted.length,
        importedDecks: importedDecks.length,
        progress: allProgress,
        decks: allDecks,
      }),
    [
      badges,
      displayStreak,
      reviewsSucceeded,
      casesCompleted,
      diagnosticsCompleted,
      importedDecks,
      allProgress,
      allDecks,
    ],
  );
  const badgeGoal = badgeGoalList[0] ?? null;
  const badgeGoalById = new Map(badgeGoalList.map((goal) => [goal.id, goal]));
  const league = currentLeague(displayWeeklyXp);
  const pending = queue.filter((event) => !event.synced).length;
  const pendingPurchases = purchases.filter((purchase) => purchase.status !== "delivered").length;
  const selectedCover = COVERS.find((cover) => cover.id === profile.cover);
  const coverClass = profile.cover === "custom" ? undefined : selectedCover?.className;
  const coverStyle: CSSProperties | undefined =
    profile.cover === "custom" && (customCoverUrl || profile.coverDataUrl)
      ? coverImageStyle(customCoverUrl || profile.coverDataUrl || "")
      : selectedCover?.image
        ? coverImageStyle(selectedCover.image)
        : undefined;
  const [avatarPreview, setAvatarPreview] = useState<string | null>(null);
  const avatarInputRef = useRef<HTMLInputElement>(null);
  const avatarPickerRef = useRef<HTMLInputElement>(null);
  const coverInputRef = useRef<HTMLInputElement>(null);
  const avatarSrc = avatarPreview ?? profile.avatarDataUrl ?? null;
  const studyLabel = profile.studyLevel
    ? STUDY_LEVEL_LABEL[profile.studyLevel]
    : profile.studyYear > 0
      ? `${profile.studyYear}e année`
      : "Niveau non renseigné";
  const studyHours = Math.floor(studyMs / 3_600_000);
  const studyMinutes = Math.floor((studyMs % 3_600_000) / 60_000);
  const xpRemaining = Math.max(1, level.xpForNext - level.xpInto);
  // Compteur de collection identique à la page /collection (même module pur).
  const fichesReadCount = collectionStats(fichesRead, now).total;
  const fichesReadLabel = `${fichesReadCount} fiche${fichesReadCount === 1 ? "" : "s"} lue${fichesReadCount === 1 ? "" : "s"}`;

  async function onAvatarFile(file: File) {
    try {
      const dataUrl = await compressImage(file, 256);
      setAvatarPreview(dataUrl);
      useOptimus.setState((s) => ({
        profile: { ...s.profile, avatarDataUrl: dataUrl },
      }));
    } catch (err) {
      console.error("avatar upload failed", err);
    }
  }

  /**
   * Un compte est « connecté » dès qu'une identité RÉELLE existe. `useAppUser()`
   * est la seule source : il n'y a plus de second fournisseur susceptible de
   * contredire ce bandeau. L'utilisateur de secours du bac à sable est écarté —
   * afficher « dev@example.com » à un visiteur non connecté serait un mensonge.
   */
  const connectedAccount = Boolean(user && !user.isDevFallback);
  const accountEmail = user && !user.isDevFallback ? user.primaryEmail : null;

  const [signingOut, setSigningOut] = useState(false);
  /**
   * Brouillon d'édition : le nom, la faculté et le niveau ne partent dans le
   * store qu'au clic sur « Enregistrer ». « Annuler » restaure donc vraiment
   * l'état précédent (l'avatar et la couverture, eux, s'appliquent en direct
   * puisqu'ils ont leur propre retour visuel).
   */
  const [draftFaculty, setDraftFaculty] = useState(profile.faculty);
  const [draftStudy, setDraftStudy] = useState(String(profile.studyLevel ?? profile.studyYear));
  const [dailyGoal, setDailyGoal] = useState<DailyGoalId | null>(null);
  const [notifPermission, setNotifPermission] = useState<NotificationPermission | null>(null);
  const editRef = useRef<HTMLElement>(null);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const saved = window.localStorage.getItem("optimus.dailyGoal") as DailyGoalId | null;
    if (saved && DAILY_GOALS.some((g) => g.id === saved)) setDailyGoal(saved);
    setNotifPermission(getNotificationPermission());
  }, []);

  function selectDailyGoal(id: DailyGoalId) {
    setDailyGoal(id);
    if (typeof window !== "undefined") {
      try {
        window.localStorage.setItem("optimus.dailyGoal", id);
      } catch {
        // stockage indisponible
      }
    }
    toast.success("Rythme quotidien mis à jour.");
  }

  function togglePrioritySubject(subject: string) {
    const exists = profile.prioritySubjects.includes(subject);
    const next = exists
      ? profile.prioritySubjects.filter((s) => s !== subject)
      : profile.prioritySubjects.length >= 6
        ? profile.prioritySubjects
        : [...profile.prioritySubjects, subject];
    update({ prioritySubjects: next });
  }

  async function enableNotifications() {
    const result = await requestNotificationPermission();
    setNotifPermission(result);
    if (result === "granted") {
      toast.success("Rappels quotidiens activés.");
    } else if (result === "denied") {
      toast.error("Notifications bloquées dans les réglages du navigateur.");
    }
  }

  /**
   * Le panneau d'édition arrive après la carte de progression : sur mobile il
   * peut être hors écran au moment du clic. On l'amène doucement sous les yeux,
   * sinon le bouton « Modifier » semble ne rien faire.
   */
  useEffect(() => {
    if (!editing) return;
    const timer = window.setTimeout(() => {
      editRef.current?.scrollIntoView({
        behavior: window.matchMedia?.("(prefers-reduced-motion: reduce)").matches
          ? "auto"
          : "smooth",
        block: "start",
      });
    }, 80);
    return () => window.clearTimeout(timer);
  }, [editing]);

  /**
   * Déconnexion : on referme la SESSION, pas les données.
   *
   * `resetContentSession()` purge le jeton de contenu (localStorage + cookie) et
   * l'échéance affichée — sans lui, le serveur continuerait de rendre les fiches
   * à un appareil déconnecté. La progression, les badges et le profil RESTENT
   * sur l'appareil : se déconnecter n'est pas effacer (c'est /donnees qui le
   * fait, avec confirmation).
   */
  async function handleSignOut() {
    setSigningOut(true);
    try {
      resetContentSession();
      await signOutCloud();
      toast.success("Vous êtes déconnecté de votre compte.");
    } catch (error) {
      console.warn("[profil] déconnexion incomplète", error);
      toast.error("La déconnexion n'a pas pu aboutir. Réessayez.");
    } finally {
      setSigningOut(false);
    }
  }

  useEffect(() => {
    if (profile.cover !== "custom") {
      setCustomCoverUrl((previous) => {
        if (previous) URL.revokeObjectURL(previous);
        return null;
      });
      return;
    }

    let disposed = false;
    let createdUrl: string | null = null;

    const hydrateCover = async () => {
      try {
        if (profile.coverDataUrl) {
          const legacyBlob = dataUrlToImageBlob(profile.coverDataUrl);
          await saveProfileCover(profile.optimusId, legacyBlob);
          if (!disposed) update({ coverDataUrl: null });
        }

        const blob = await loadProfileCover(profile.optimusId);
        if (!blob || disposed) return;
        createdUrl = URL.createObjectURL(blob);
        setCustomCoverUrl((previous) => {
          if (previous) URL.revokeObjectURL(previous);
          return createdUrl;
        });
        setCoverStorageError(null);
      } catch (error) {
        console.warn("[profile-cover] IndexedDB restore deferred", error);
      }
    };

    void hydrateCover();
    return () => {
      disposed = true;
      if (createdUrl) URL.revokeObjectURL(createdUrl);
    };
  }, [profile.cover, profile.coverDataUrl, profile.optimusId, update]);

  function onCoverFile(file: File) {
    setCoverStorageError(null);
    const reader = new FileReader();
    reader.onload = () => {
      const image = new Image();
      image.onload = () => {
        const canvas = document.createElement("canvas");
        canvas.width = 1200;
        canvas.height = 400;
        const context = canvas.getContext("2d");
        if (!context) return;
        const scale = Math.max(canvas.width / image.width, canvas.height / image.height);
        const width = image.width * scale;
        const height = image.height * scale;
        context.drawImage(
          image,
          (canvas.width - width) / 2,
          (canvas.height - height) / 2,
          width,
          height,
        );

        canvas.toBlob(
          (blob) => {
            if (!blob) return;
            void saveProfileCover(profile.optimusId, blob)
              .then(() => {
                const nextUrl = URL.createObjectURL(blob);
                setCustomCoverUrl((previous) => {
                  if (previous) URL.revokeObjectURL(previous);
                  return nextUrl;
                });
                setCoverStorageError(null);
                update({ cover: "custom", coverDataUrl: null });
              })
              .catch((error) => {
                console.warn("[profile-cover] IndexedDB save failed", error);
                const sessionUrl = URL.createObjectURL(blob);
                setCustomCoverUrl((previous) => {
                  if (previous) URL.revokeObjectURL(previous);
                  return sessionUrl;
                });
                update({ cover: "custom", coverDataUrl: null });
                setCoverStorageError(
                  "La photo est affichée pour cette session, mais cet appareil n’a pas pu l’enregistrer durablement.",
                );
              });
          },
          "image/jpeg",
          0.72,
        );
      };
      image.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  }

  function chooseBuiltInCover(coverId: CoverId) {
    setCoverStorageError(null);
    setCustomCoverUrl((previous) => {
      if (previous) URL.revokeObjectURL(previous);
      return null;
    });
    void deleteProfileCover(profile.optimusId).catch((error) => {
      console.warn("[profile-cover] cleanup deferred", error);
    });
    update({ cover: coverId, coverDataUrl: null });
  }

  function startEditing() {
    if (!editing) {
      setName(profile.displayName);
      setDraftFaculty(profile.faculty);
      setDraftStudy(String(profile.studyLevel ?? profile.studyYear));
    }
    setEditing(true);
  }

  function finishEditing() {
    const nextStudy = draftStudy;
    update({
      displayName: name.trim() || profile.displayName,
      faculty: draftFaculty,
      ...(/^[1-6]$/.test(nextStudy)
        ? { studyYear: Number(nextStudy), studyLevel: Number(nextStudy) as StudyLevel }
        : { studyYear: 0, studyLevel: nextStudy as StudyLevel }),
    });
    setEditing(false);
  }

  function cancelEditing() {
    setName(profile.displayName);
    setDraftFaculty(profile.faculty);
    setDraftStudy(String(profile.studyLevel ?? profile.studyYear));
    setEditing(false);
  }

  function flashCopied() {
    setReferralCopied(true);
    window.setTimeout(() => setReferralCopied(false), 4000);
  }

  async function shareReferral() {
    const url = referralUrl;
    if (typeof navigator !== "undefined" && navigator.share) {
      try {
        await navigator.share({
          title: "Optimus",
          text: "Je révise médecine avec Optimus — rejoins-moi :",
          url,
        });
        return;
      } catch {
        /* partage natif annulé par l'utilisateur — on ne copie pas par surprise */
        return;
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      flashCopied();
    } catch {
      /* presse-papiers indisponible — le code de parrainage reste affiché */
    }
  }

  async function copyReferral() {
    const url = referralUrl;
    try {
      await navigator.clipboard.writeText(url);
      flashCopied();
    } catch {
      toast.error("Le presse-papiers est indisponible sur cet appareil.");
    }
  }

  return (
    <Shell title="Profil">
      <div
        className={cn("relative h-40 overflow-hidden bg-secondary md:h-52", coverClass)}
        style={coverStyle}
      >
        <div className="absolute inset-0 bg-gradient-to-t from-bg via-bg/20 to-black/15" aria-hidden />
        <button
          type="button"
          onClick={startEditing}
          className="absolute right-4 top-4 inline-flex h-11 items-center gap-2 rounded-full bg-bg/80 px-3 text-xs font-medium text-fg shadow-[var(--shadow-border)] backdrop-blur-sm transition-colors hover:bg-bg"
        >
          <Camera className="size-4" aria-hidden />
          Modifier la couverture
        </button>
      </div>

      <Page className="relative z-10 mx-auto w-full max-w-4xl -mt-12 pt-0 md:-mt-14">
        {/* ---------------------------------------------------------------- */}
        {/* Identité — le bloc qui doit se lire en premier.                  */}
        {/* ---------------------------------------------------------------- */}
        <section aria-labelledby="profile-name" className="min-w-0">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-end">
            <div className="relative w-fit shrink-0 self-start">
              <UserAvatar
                photo={avatarSrc}
                className="size-24 ring-4 ring-bg shadow-[var(--shadow-md)] md:size-28"
                iconClassName="size-12"
              />
              <button
                type="button"
                onClick={() => avatarInputRef.current?.click()}
                aria-label="Changer la photo de profil"
                title="Changer la photo de profil"
                className="absolute -bottom-1 -right-1 flex size-11 items-center justify-center rounded-full bg-primary text-primary-fg shadow-[var(--shadow-md)] transition-transform hover:scale-105 active:scale-95"
              >
                <Camera className="size-4" aria-hidden />
              </button>
              <input
                ref={avatarInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                className="hidden"
                aria-label="Choisir une photo de profil"
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  if (file) void onAvatarFile(file);
                  event.target.value = "";
                }}
              />
            </div>

            <div className="min-w-0 flex-1 pb-0.5">
              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                <h1
                  id="profile-name"
                  className="font-display text-3xl font-medium tracking-tight text-fg md:text-4xl"
                >
                  {profile.displayName}
                </h1>
                {profile.tier === "pro" ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-primary px-2 py-0.5 text-xs font-semibold uppercase tracking-[0.12em] text-primary-fg">
                    <Crown className="size-3" aria-hidden />
                    Premium
                  </span>
                ) : null}
              </div>

              <p className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted">
                <span>{studyLabel}</span>
                {profile.faculty ? (
                  <>
                    <span aria-hidden>·</span>
                    <span className="max-w-[22rem] truncate">{profile.faculty}</span>
                  </>
                ) : (
                  <>
                    <span aria-hidden>·</span>
                    <button
                      type="button"
                      onClick={startEditing}
                      className="text-primary underline decoration-primary/40 underline-offset-2 hover:decoration-primary"
                    >
                      ajouter ma faculté
                    </button>
                  </>
                )}
                {profile.country ? (
                  <>
                    <span aria-hidden>·</span>
                    <span>{profile.country}</span>
                  </>
                ) : null}
              </p>

              {accountEmail ? (
                <p
                  className="mt-1 flex min-w-0 items-center gap-1.5 text-xs text-muted"
                  data-account-email
                >
                  <Mail className="size-3.5 shrink-0" aria-hidden />
                  <span className="truncate">{accountEmail}</span>
                </p>
              ) : null}
            </div>

            <div className="flex shrink-0 items-center gap-2 sm:pb-1">
              <button
                type="button"
                onClick={() => (editing ? finishEditing() : startEditing())}
                aria-expanded={editing}
                aria-controls={editing ? "edit-profile" : undefined}
                className="inline-flex h-11 items-center gap-2 rounded-[var(--radius-md)] bg-card px-4 text-sm font-medium text-fg shadow-[var(--shadow-border)] transition-colors hover:bg-secondary"
              >
                {editing ? (
                  <Check className="size-4" aria-hidden />
                ) : (
                  <Pencil className="size-4" aria-hidden />
                )}
                {editing ? "Terminer" : "Modifier le profil"}
              </button>
            </div>
          </div>

          <div className="mt-4 flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-card px-2.5 py-1 text-xs font-medium text-fg shadow-[var(--shadow-border)]">
              <Trophy className="size-3.5 text-primary" aria-hidden />
              Ligue {league.label}
            </span>
            <span
              className="inline-flex items-center gap-1.5 rounded-full bg-card px-2.5 py-1 text-xs text-muted shadow-[var(--shadow-border)]"
              title="Ton identifiant Optimus — utile pour le parrainage et le support."
            >
              <Fingerprint className="size-3.5 text-primary" aria-hidden />
              <span className="sr-only">Identifiant Optimus : </span>
              <span className="font-mono text-xs text-fg">{profile.optimusId}</span>
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-card px-2.5 py-1 text-xs text-muted shadow-[var(--shadow-border)]">
              <Flame className="size-3.5 text-primary" aria-hidden />
              {displayStreak > 0
                ? `${displayStreak} jour${displayStreak > 1 ? "s" : ""} de série`
                : "Lance ta série aujourd’hui"}
            </span>
          </div>
        </section>

        {/* ---------------------------------------------------------------- */}
        {/* Progression — niveau, XP et signaux d'effort.                    */}
        {/* ---------------------------------------------------------------- */}
        <section
          className="mt-6 rounded-[var(--radius-xl)] bg-card p-4 shadow-[var(--shadow-border)] md:p-5"
          aria-labelledby="progress-title"
        >
          <div className="grid gap-5 md:grid-cols-[auto_1fr] md:items-center md:gap-7">
            <div className="flex items-center gap-4">
              <LevelRing level={level.level} progress={level.progress} />
              <div className="min-w-0">
                <p className="optimus-kicker text-xs font-medium uppercase tracking-[0.16em]">
                  Ma progression
                </p>
                <h2
                  id="progress-title"
                  className="mt-0.5 font-display text-2xl font-medium tracking-tight"
                >
                  {level.title}
                </h2>
                <p className="mt-0.5 text-xs leading-relaxed text-muted">
                  {level.level >= 100
                    ? "Niveau maximum atteint."
                    : `${xpRemaining} XP avant le niveau ${level.level + 1}`}
                </p>
              </div>
            </div>

            <div className="min-w-0">
              <div className="flex items-baseline justify-between gap-3">
                <span className="text-xs font-medium uppercase tracking-[0.14em] text-muted">
                  XP total
                </span>
                <span className="font-display text-xl font-medium tabular-nums">
                  {xp.toLocaleString("fr-FR")}
                </span>
              </div>
              <Progress
                className="mt-2"
                value={level.progress}
                ariaLabel="Progression vers le niveau suivant"
              />
              <dl className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
                <ProfileStatItem icon={Flame} label="Série" value={`${displayStreak} j`} />
                <ProfileStatItem
                  icon={Award}
                  label="Badges"
                  value={`${badges.length}/${BADGE_CATALOG.length}`}
                />
                <ProfileStatItem
                  icon={Stethoscope}
                  label="Cas"
                  value={String(casesCompleted.length)}
                />
                <ProfileStatItem
                  icon={Clock}
                  label="Étude"
                  value={`${studyHours} h ${String(studyMinutes).padStart(2, "0")}`}
                />
              </dl>
              {xp === 0 ? (
                <Link
                  to="/parcours"
                  className="mt-3 inline-flex h-10 items-center gap-2 rounded-[var(--radius-md)] bg-primary px-4 text-sm font-medium text-primary-fg transition-opacity hover:opacity-90"
                >
                  Commencer ma première session
                  <ArrowUpRight className="size-4" aria-hidden />
                </Link>
              ) : null}
            </div>
          </div>
        </section>

        {/* ---------------------------------------------------------------- */}
        {/* E45 — Courbe de progression (historique quotidien d'XP).         */}
        {/* ---------------------------------------------------------------- */}
        <ProgressCurve history={xpHistory} today={todayKey(now)} />

        {/* ---------------------------------------------------------------- */}
        {/* Collection — entrée vers /collection (Lot 15).                   */}
        {/* ---------------------------------------------------------------- */}
        <Link
          to="/collection"
          className="mt-5 flex min-h-[44px] items-center gap-3 rounded-[var(--radius-xl)] bg-card p-4 shadow-[var(--shadow-border)] transition-colors hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/70"
        >
          <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-primary-soft text-primary">
            <BookOpen className="size-5" strokeWidth={1.7} aria-hidden />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-sm font-medium text-fg">
              Ma collection · {fichesReadLabel}
            </span>
            <span className="mt-0.5 block text-xs text-muted">
              Compteurs, jalons et fiches lues
            </span>
          </span>
          <ChevronRight className="size-4 shrink-0 text-subtle" aria-hidden />
        </Link>

        {/* ---------------------------------------------------------------- */}
        {/* Édition du profil                                                */}
        {/* ---------------------------------------------------------------- */}
        {editing ? (
          <section
            id="edit-profile"
            ref={editRef}
            aria-labelledby="edit-profile-title"
            className="mt-5 scroll-mt-20 rounded-[var(--radius-xl)] bg-card p-4 shadow-[var(--shadow-border)] md:p-5"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="optimus-kicker text-xs font-medium uppercase tracking-[0.16em]">
                  Personnalisation
                </p>
                <h2
                  id="edit-profile-title"
                  className="mt-0.5 font-display text-xl font-medium tracking-tight md:text-2xl"
                >
                  Modifier mon profil
                </h2>
              </div>
              <button
                type="button"
                onClick={cancelEditing}
                className="inline-flex min-h-11 items-center rounded-[var(--radius-md)] px-3 text-xs font-medium text-muted hover:bg-secondary hover:text-fg"
              >
                Fermer
              </button>
            </div>

            <div className="mt-5 grid gap-6 md:grid-cols-2">
              <div>
                <h3 className="text-xs font-medium uppercase tracking-[0.14em] text-muted">
                  Identité
                </h3>

                <p className="mt-3 text-xs text-muted">Photo ou icône</p>
                <div className="mt-2 grid grid-cols-4 gap-2 sm:grid-cols-7">
                  <button
                    type="button"
                    onClick={() => avatarPickerRef.current?.click()}
                    className="flex aspect-square flex-col items-center justify-center gap-1 rounded-full bg-secondary text-center text-xs text-muted shadow-[var(--shadow-border)] transition-colors hover:bg-secondary/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/70"
                  >
                    <ImagePlus className="size-5 text-primary" aria-hidden />
                    <span>Photo</span>
                  </button>
                  <input
                    ref={avatarPickerRef}
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    className="hidden"
                    aria-label="Importer une photo de profil"
                    onChange={(event) => {
                      const file = event.target.files?.[0];
                      if (file) void onAvatarFile(file);
                      event.target.value = "";
                    }}
                  />
                  {USER_AVATARS.map((item) => {
                    const Icon = item.icon;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        title={item.label}
                        aria-label={item.label}
                        aria-pressed={profile.avatar === item.id}
                        onClick={() => update({ avatar: item.id })}
                        className={cn(
                          "flex aspect-square items-center justify-center rounded-full bg-secondary text-primary shadow-[var(--shadow-border)] transition-colors hover:bg-secondary/70",
                          profile.avatar === item.id && "ring-2 ring-primary ring-offset-2 ring-offset-card",
                        )}
                      >
                        <Icon className="size-5" strokeWidth={1.7} aria-hidden />
                      </button>
                    );
                  })}
                </div>

                <label
                  className="mt-4 block text-xs font-medium text-muted"
                  htmlFor="display-name"
                >
                  Nom affiché
                </label>
                <Input
                  id="display-name"
                  className="mt-1.5"
                  value={name}
                  maxLength={40}
                  onChange={(event) => setName(event.target.value)}
                />

                <label className="mt-4 block text-xs font-medium text-muted" htmlFor="year">
                  Niveau actuel
                </label>
                <select
                  id="year"
                  className="mt-1.5 flex h-11 w-full rounded-[var(--radius-md)] bg-[var(--app-field-bg)] px-3 text-sm text-fg shadow-[inset_0_0_0_1px_var(--app-field-border)] outline-none transition-[box-shadow] duration-150 focus-visible:ring-2 focus-visible:ring-ring"
                  value={draftStudy}
                  onChange={(event) => setDraftStudy(event.target.value)}
                >
                  <optgroup label="Études médicales">
                    {YEARS.map((year) => (
                      <option key={year.year} value={year.year}>
                        {year.label}
                      </option>
                    ))}
                  </optgroup>
                  <optgroup label="Autres">
                    {PROFESSIONAL_LEVELS.map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.label}
                      </option>
                    ))}
                  </optgroup>
                </select>

                <label className="mt-4 block text-xs font-medium text-muted" htmlFor="faculty">
                  Faculté ou établissement
                </label>
                <Input
                  id="faculty"
                  className="mt-1.5"
                  value={draftFaculty}
                  placeholder="Ex. Faculté de Médecine d’Antananarivo"
                  onChange={(event) => setDraftFaculty(event.target.value)}
                />
              </div>

              <div>
                <h3 className="text-xs font-medium uppercase tracking-[0.14em] text-muted">
                  Couverture
                </h3>
                <div className="mt-3 grid grid-cols-2 gap-2">
                  {COVERS.map((cover) => (
                    <button
                      key={cover.id}
                      type="button"
                      onClick={() => chooseBuiltInCover(cover.id)}
                      aria-pressed={profile.cover === cover.id}
                      className={cn(
                        "relative h-20 overflow-hidden rounded-[var(--radius-md)] bg-secondary text-left text-xs text-white shadow-[var(--shadow-border)]",
                        cover.className,
                        profile.cover === cover.id &&
                          "ring-2 ring-primary ring-offset-2 ring-offset-card",
                      )}
                      style={cover.image ? coverImageStyle(cover.image) : undefined}
                    >
                      <span className="absolute inset-0 bg-gradient-to-t from-black/75 to-transparent" />
                      <span className="absolute inset-x-2 bottom-2 font-medium">{cover.label}</span>
                      {profile.cover === cover.id ? (
                        <span className="absolute right-2 top-2 flex size-5 items-center justify-center rounded-full bg-primary text-primary-fg">
                          <Check className="size-3" aria-hidden />
                        </span>
                      ) : null}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => coverInputRef.current?.click()}
                  className="mt-3 inline-flex h-11 items-center gap-2 rounded-[var(--radius-md)] bg-secondary px-4 text-sm shadow-[var(--shadow-border)] transition-colors hover:bg-secondary/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/70"
                >
                  <Camera className="size-4 text-primary" aria-hidden />
                  Ajouter ma propre photo
                </button>
                <input
                  ref={coverInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  className="hidden"
                  aria-label="Importer une photo de couverture"
                  onChange={(event) => {
                    const file = event.target.files?.[0];
                    if (file) onCoverFile(file);
                    event.target.value = "";
                  }}
                />
                {coverStorageError ? (
                  <p className="mt-2 text-xs leading-relaxed text-danger" role="status">
                    {coverStorageError}
                  </p>
                ) : null}
              </div>
            </div>

            <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <Button variant="secondary" onClick={cancelEditing} className="sm:w-auto">
                Annuler
              </Button>
              <Button onClick={finishEditing} className="sm:w-auto">
                Enregistrer les modifications
              </Button>
            </div>
          </section>
        ) : null}

        {/* ---------------------------------------------------------------- */}
        {/* Badges                                                            */}
        {/* ---------------------------------------------------------------- */}
        <section className="mt-8" aria-label="Mes badges">
          <SectionTitle
            kicker="Réussites"
            title="Mes badges"
            action={
              <span className="text-xs text-muted">
                {badges.length}/{BADGE_CATALOG.length} obtenus
              </span>
            }
          />

          {badgeGoal ? (
            <div className="mb-3 flex flex-wrap items-center gap-3 rounded-[var(--radius-lg)] bg-primary-soft p-3 text-sm shadow-[var(--shadow-border)]">
              <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-card text-primary">
                <Target className="size-4" aria-hidden />
              </span>
              <p className="min-w-0 flex-1 text-muted">
                <span className="font-medium text-fg">Prochain objectif : </span>
                {BADGE_CATALOG.find((badge) => badge.id === badgeGoal.id)?.title} —{" "}
                {badgeGoal.hint}
              </p>
            </div>
          ) : null}

          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {BADGE_CATALOG.map((badge) => {
              const earned = badges.includes(badge.id);
              const isNextGoal = !earned && badgeGoal?.id === badge.id;
              const goal = badgeGoalById.get(badge.id);
              const expanded = openBadge === badge.id;
              const BadgeIcon = BADGE_ICONS[badge.id] ?? Award;
              return (
                <button
                  key={badge.id}
                  type="button"
                  onClick={() => setOpenBadge(expanded ? null : badge.id)}
                  aria-expanded={expanded}
                  className={cn(
                    "flex min-h-[5.5rem] min-w-0 flex-col rounded-[var(--radius-lg)] p-3 text-left shadow-[var(--shadow-border)] transition-[background-color,box-shadow] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/70",
                    earned ? "bg-card" : "bg-secondary/55 hover:bg-secondary",
                    isNextGoal && "ring-1 ring-primary",
                    expanded && "col-span-2 bg-card ring-1 ring-primary sm:col-span-3",
                  )}
                >
                  <span className="flex w-full items-start gap-2.5">
                    <span
                      className={cn(
                        "flex size-9 shrink-0 items-center justify-center rounded-full",
                        earned ? "bg-primary-soft text-primary" : "bg-card text-muted",
                      )}
                      aria-hidden="true"
                    >
                      <BadgeIcon className="size-4.5" strokeWidth={1.7} />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-medium leading-snug text-fg">
                        {badge.title}
                      </span>
                      <span className="mt-0.5 block text-xs leading-snug text-muted">
                        {earned
                          ? "Obtenu"
                          : isNextGoal && badgeGoal
                            ? badgeGoal.hint
                            : "À débloquer"}
                      </span>
                    </span>
                    {earned ? (
                      <CheckCircle2 className="size-4 shrink-0 text-success" aria-hidden />
                    ) : (
                      <Lock className="size-3.5 shrink-0 text-subtle" aria-hidden />
                    )}
                  </span>
                  {expanded ? (
                    <span className="mt-3 w-full border-t border-border pt-2.5 text-xs leading-relaxed text-muted">
                      <span className="block">
                        <span className="font-medium text-fg">Condition : </span>
                        {badge.detail}
                      </span>
                      <span className="mt-1 block">
                        <span className="font-medium text-fg">Progression : </span>
                        {earned ? "Obtenu" : goal ? goal.hint : "À débloquer"}
                      </span>
                    </span>
                  ) : null}
                </button>
              );
            })}
          </div>
        </section>

        {/* ---------------------------------------------------------------- */}
        {/* Navigation groupée                                               */}
        {/* ---------------------------------------------------------------- */}
        <section className="mt-8" aria-label="Mon espace">
          <SectionTitle kicker="Raccourcis" title="Mon espace" />
          <div className="grid gap-3 sm:grid-cols-2">
            <nav
              aria-label="Apprendre"
              className="overflow-hidden rounded-[var(--radius-xl)] bg-card shadow-[var(--shadow-border)]"
            >
              <p className="border-b border-border px-4 py-2.5 text-xs font-semibold uppercase tracking-[0.16em] text-muted">
                Apprendre
              </p>
              <ProfileMenuLink
                icon={Library}
                label="Bibliothèque"
                detail="Tout le contenu, filtrable"
                to="/bibliotheque"
              />
              <ProfileMenuLink
                icon={BookOpen}
                label="Mes parcours"
                detail="Decks et progression"
                to="/parcours"
              />
              <ProfileMenuLink
                icon={Trophy}
                label="Classement"
                detail={`Ligue ${league.label}`}
                to="/classement"
              />
              <ProfileMenuLink
                icon={Download}
                label="Importer un Deck"
                detail="Ajouter un contenu protégé"
                to="/import"
              />
              <ProfileMenuLink
                icon={Star}
                label="Optimus Premium"
                detail={profile.tier === "pro" ? "Accès actif" : "Decks dès 3 000 Ar"}
                to="/pro"
                last
              />
            </nav>

            <nav
              aria-label="Compte et aide"
              className="overflow-hidden rounded-[var(--radius-xl)] bg-card shadow-[var(--shadow-border)]"
            >
              <p className="border-b border-border px-4 py-2.5 text-xs font-semibold uppercase tracking-[0.16em] text-muted">
                Compte & aide
              </p>
              <ProfileMenuLink
                icon={ClipboardList}
                label="Mes achats"
                detail={
                  purchases.length === 0
                    ? "Commandes et livraisons"
                    : pendingPurchases > 0
                      ? `${pendingPurchases} en cours`
                      : `${purchases.length} livré${purchases.length > 1 ? "s" : ""}`
                }
                to="/achats"
              />
              <ProfileMenuLink
                icon={ShieldCheck}
                label="Mes données"
                detail="Export, synchronisation et suppression"
                to="/donnees"
              />
              <ProfileMenuLink
                icon={HelpCircle}
                label="Aide et contact"
                detail="Question, idée ou correction"
                to="/contact"
              />
              <ProfileMenuLink
                icon={HeartPulse}
                label="Soutenir le projet"
                detail="Encourager le développeur"
                to="/soutenir"
              />
              <ProfileMenuLink
                icon={Info}
                label="À propos"
                detail="Optimus et ses valeurs"
                to="/a-propos"
                last
              />
            </nav>
          </div>
        </section>

        {/* ---------------------------------------------------------------- */}
        {/* Parrainage — compact, le QR reste accessible sans écraser la page. */}
        {/* ---------------------------------------------------------------- */}
        <section
          className="mt-8 rounded-[var(--radius-xl)] bg-card p-4 shadow-[var(--shadow-border)] md:p-5"
          aria-labelledby="referral-title"
        >
          <div className="flex items-start gap-3">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-primary-soft text-primary">
              <Share2 className="size-5" strokeWidth={1.7} aria-hidden />
            </span>
            <div className="min-w-0">
              <p className="optimus-kicker text-xs font-medium uppercase tracking-[0.16em]">
                Parrainage
              </p>
              <h2
                id="referral-title"
                className="mt-0.5 font-display text-xl font-medium tracking-tight"
              >
                Parrainer un ami
              </h2>
              <p className="mt-1 max-w-2xl text-sm leading-relaxed text-muted">
                Partage ton lien Optimus : pour chaque ami qui achète un deck, un deck t’est
                offert. Écris-nous ensuite via{" "}
                <Link
                  to="/contact"
                  className="font-medium text-primary underline underline-offset-2"
                >
                  la page contact
                </Link>{" "}
                en indiquant son identifiant pour valider la récompense.
              </p>
            </div>
          </div>

          <div
            className="mt-4 flex flex-col gap-4 rounded-[var(--radius-lg)] bg-secondary p-3.5 sm:flex-row sm:items-center"
            data-qr="react-qr-code-card"
          >
            <div className="mx-auto shrink-0 rounded-[var(--radius-md)] bg-white p-2 shadow-[var(--shadow-border)] sm:mx-0">
              <QRCode
                value={referralUrl}
                size={104}
                level="M"
                fgColor={qrInk}
                bgColor={QR_BG}
              />
            </div>

            <div className="min-w-0 flex-1">
              <p className="flex flex-wrap items-center gap-2 text-sm">
                <span className="text-muted">Ton code</span>
                <code className="rounded-[var(--radius-sm)] bg-card px-2 py-0.5 font-mono text-xs text-fg shadow-[var(--shadow-border)]">
                  {profile.optimusId}
                </code>
              </p>
              <p className="mt-1.5 text-xs leading-relaxed text-muted">
                Scanne le QR code avec l’appareil photo de ton téléphone, ou partage directement
                ton lien.
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                <Button onClick={shareReferral}>
                  <Share2 className="size-4" aria-hidden />
                  Partager mon lien
                </Button>
                <Button variant="secondary" onClick={() => void copyReferral()}>
                  {referralCopied ? (
                    <Check className="size-4 text-success" aria-hidden />
                  ) : (
                    <Copy className="size-4" aria-hidden />
                  )}
                  {referralCopied ? "Lien copié" : "Copier"}
                </Button>
              </div>
              {referralCopied ? (
                <p className="mt-2 text-xs text-primary" role="status">
                  Lien copié — envoie-le à ton ami.
                </p>
              ) : null}
            </div>
          </div>
        </section>

        {/* ---------------------------------------------------------------- */}
        {/* Réglages                                                         */}
        {/* ---------------------------------------------------------------- */}
        <details className="mt-8 rounded-[var(--radius-xl)] bg-card shadow-[var(--shadow-border)]">
          <summary className="flex cursor-pointer items-center gap-3 p-4">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-secondary text-primary">
              <SlidersHorizontal className="size-5" strokeWidth={1.7} aria-hidden />
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-xs font-medium uppercase tracking-[0.16em] text-muted">
                {t("profil.confort")}
              </p>
              <h2 className="mt-0.5 font-display text-xl font-medium tracking-tight">
                Réglages et confort
              </h2>
              <p className="mt-0.5 text-xs text-muted">
                Apparence, langue et retours sensoriels
              </p>
            </div>
            <ChevronRight className="accordion-chevron size-4 shrink-0 text-muted" aria-hidden />
          </summary>

          <div className="border-t border-border p-4 md:p-5">
            <div className="grid gap-6 md:grid-cols-2">
              <div>
                <h3 className="text-xs font-medium uppercase tracking-[0.14em] text-muted">
                  Apparence
                </h3>
                <div className="mt-2">
                  <ThemeSelector />
                </div>
                <p className="mt-5 text-xs font-medium uppercase tracking-[0.14em] text-muted">
                  Couleur d’accent
                </p>
                <div className="mt-2">
                  <AccentSelector />
                </div>
                <p className="mt-2 text-xs leading-relaxed text-muted">
                  La palette colore la signature dorée dans les trois thèmes — clair, sombre et
                  système.
                </p>
              </div>

              <div>
                <h3 className="text-xs font-medium uppercase tracking-[0.14em] text-muted">
                  {t("profil.language")}
                </h3>
                <div
                  className="mt-2 grid grid-cols-2 gap-2"
                  role="group"
                  aria-label={t("profil.language")}
                >
                  {LOCALES.map((code) => (
                    <button
                      key={code}
                      type="button"
                      onClick={() => {
                        setLocale(code);
                        markLocaleChosen();
                      }}
                      aria-pressed={locale === code}
                      className={cn(
                        "flex h-11 items-center justify-center rounded-[var(--radius-md)] px-3 text-sm font-medium shadow-[var(--shadow-border)] transition-colors",
                        locale === code
                          ? "bg-primary text-primary-fg"
                          : "bg-secondary text-fg hover:bg-secondary/70",
                      )}
                    >
                      {LOCALE_LABEL[code] ?? code.toUpperCase()}
                    </button>
                  ))}
                </div>
                <p className="mt-2 text-xs leading-relaxed text-muted">
                  L’interface et les consignes s’adaptent à la langue choisie.
                </p>
              </div>
            </div>

            <div className="mt-6 border-t border-border pt-5">
              <h3 className="text-xs font-medium uppercase tracking-[0.14em] text-muted">
                Expérience sensorielle
              </h3>
              <div className="mt-3">
                <ExperienceControls />
              </div>
              <p className="mt-3 text-xs leading-relaxed text-muted">
                Les sons et vibrations accompagnent seulement les actions utiles. L’ambiance focus
                est disponible uniquement pour cette session.
              </p>
            </div>
          </div>
        </details>

        {/* ---------------------------------------------------------------- */}
        {/* Préférences d'étude (rythme, matières, notifications)           */}
        {/* ---------------------------------------------------------------- */}
        <section
          id="study-preferences"
          aria-labelledby="study-prefs-title"
          className="mt-8 rounded-[var(--radius-xl)] bg-card p-4 shadow-[var(--shadow-border)] md:p-5"
        >
          <p className="optimus-kicker text-xs font-medium uppercase tracking-[0.16em]">
            Personnalisation
          </p>
          <h2
            id="study-prefs-title"
            className="mt-0.5 font-display text-xl font-medium tracking-tight"
          >
            Rythme, matières et rappels
          </h2>
          <p className="mt-1 text-xs leading-relaxed text-muted">
            Ajuste ton rythme quotidien, tes matières prioritaires et les rappels sans bloquer ta
            progression.
          </p>

          <div className="mt-5 grid gap-6 md:grid-cols-2">
            <div>
              <h3 className="text-xs font-medium uppercase tracking-[0.14em] text-muted">
                Rythme quotidien
              </h3>
              <div
                className="mt-2 grid gap-2"
                role="radiogroup"
                aria-label="Rythme quotidien"
              >
                {DAILY_GOALS.map((g) => {
                  const active = dailyGoal === g.id;
                  return (
                    <button
                      key={g.id}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      onClick={() => selectDailyGoal(g.id)}
                      className={cn(
                        "flex min-h-[44px] w-full flex-col items-start rounded-[var(--radius-md)] px-3.5 py-2.5 text-left shadow-[var(--shadow-border)] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                        active ? "bg-primary-soft ring-1 ring-primary" : "bg-bg hover:bg-secondary/60",
                      )}
                    >
                      <span className="text-sm font-medium">{g.label}</span>
                      <span className="text-xs text-muted">{g.description}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-6">
              <div>
                <h3 className="text-xs font-medium uppercase tracking-[0.14em] text-muted">
                  Rappels quotidiens
                </h3>
                <div className="mt-2 rounded-[var(--radius-md)] bg-bg p-3.5 shadow-[var(--shadow-border)]">
                  <div className="flex items-start gap-3">
                    <Bell className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-medium">
                        {notifPermission === "granted"
                          ? "Rappels activés"
                          : notifPermission === "denied"
                            ? "Notifications bloquées"
                            : "Rappel discret à 20 h"}
                      </p>
                      <p className="mt-0.5 text-xs text-muted">
                        {!isNotificationSupported()
                          ? "Non pris en charge sur ce navigateur."
                          : notifPermission === "granted"
                            ? "Tu recevras un rappel si ton objectif du jour n’est pas encore atteint."
                            : notifPermission === "denied"
                              ? "Autorise les notifications dans les réglages de ton navigateur pour activer les rappels."
                              : "Active un rappel local si tu n’as pas encore révisé en fin de journée."}
                      </p>
                    </div>
                  </div>
                  {isNotificationSupported() && notifPermission !== "granted" ? (
                    <Button
                      variant="secondary"
                      size="sm"
                      className="mt-3 min-h-[44px]"
                      onClick={() => void enableNotifications()}
                    >
                      Activer les rappels
                    </Button>
                  ) : null}
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-xs font-medium uppercase tracking-[0.14em] text-muted">
                    Matières supplémentaires
                  </h3>
                  <span className="text-xs text-muted">{profile.prioritySubjects.length}/6</span>
                </div>
                <div
                  className="mt-2 flex flex-wrap gap-2"
                  role="group"
                  aria-label="Matières prioritaires"
                >
                  {Object.values(SUBJECT_CATEGORIES)
                    .flat()
                    .map((subject) => {
                      const active = profile.prioritySubjects.includes(subject);
                      return (
                        <button
                          key={subject}
                          type="button"
                          aria-pressed={active}
                          onClick={() => togglePrioritySubject(subject)}
                          className={cn(
                            "inline-flex min-h-[44px] items-center rounded-full px-3.5 text-xs font-medium shadow-[var(--shadow-border)] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                            active
                              ? "bg-primary text-primary-fg"
                              : "bg-bg text-fg hover:bg-secondary/60",
                          )}
                        >
                          {subject}
                        </button>
                      );
                    })}
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* ---------------------------------------------------------------- */}
        {/* Compte et données                                                */}
        {/* ---------------------------------------------------------------- */}
        <section
          className="mt-8 rounded-[var(--radius-xl)] bg-card p-4 shadow-[var(--shadow-border)] md:p-5"
          aria-labelledby="account-title"
        >
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex min-w-0 items-start gap-3">
              <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-secondary text-primary shadow-[var(--shadow-border)]">
                <Cloud className="size-5" strokeWidth={1.7} aria-hidden />
              </span>
              <div className="min-w-0">
                <p className="text-xs font-medium uppercase tracking-[0.16em] text-muted">
                  Compte et données
                </p>
                <h2
                  id="account-title"
                  className="mt-0.5 font-display text-xl font-medium tracking-tight"
                >
                  {authPending
                    ? "Vérification du compte…"
                    : connectedAccount
                      ? "Compte Optimus connecté"
                      : "Profil local"}
                </h2>
                <p className="mt-1 max-w-xl text-xs leading-relaxed text-muted">
                  {authPending
                    ? "Vérification de la session cloud en cours."
                    : connectedAccount
                      ? pending > 0
                        ? `${pending} changement${pending !== 1 ? "s" : ""} en attente de synchronisation sur cet appareil — ils partiront à la prochaine connexion.`
                        : "Tous vos changements sont synchronisés depuis cet appareil."
                      : "Votre profil et votre progression restent sur cet appareil. Connectez-vous pour les retrouver partout."}
                </p>
              </div>
            </div>
            <span
              className={cn(
                "optimus-status-pill shrink-0",
                connectedAccount ? "bg-primary-soft text-primary" : "bg-secondary text-muted",
              )}
            >
              {authPending
                ? "…"
                : connectedAccount
                  ? pending > 0
                    ? `${pending} en attente`
                    : "Synchronisé"
                  : "Sur cet appareil"}
            </span>
          </div>

          {!authPending && !connectedAccount ? (
            cloudStatus?.ready ? (
              <Link
                to="/login"
                className="mt-4 flex h-11 items-center justify-center gap-2 rounded-[var(--radius-md)] bg-primary px-4 text-sm font-medium text-primary-fg transition-opacity hover:opacity-90"
              >
                <Cloud className="size-4" aria-hidden />
                Se synchroniser
              </Link>
            ) : cloudStatus ? (
              <p className="mt-4 rounded-[var(--radius-md)] bg-secondary p-3 text-xs leading-relaxed text-muted">
                {cloudStatus.message ??
                  "Le service de connexion ne répond pas pour l'instant. Votre progression reste sur cet appareil."}
              </p>
            ) : null
          ) : null}

          {!authPending && connectedAccount ? (
            <Link
              to="/donnees"
              className="mt-4 flex h-11 items-center justify-center gap-2 rounded-[var(--radius-md)] bg-secondary px-4 text-sm font-medium text-fg shadow-[var(--shadow-border)] transition-colors hover:bg-secondary/70"
            >
              <ShieldCheck className="size-4" aria-hidden />
              Gérer mes données
              <ArrowUpRight className="size-3.5 text-muted" aria-hidden />
            </Link>
          ) : null}

          {cloudAuth.status === "authenticated" ? (
            <button
              type="button"
              data-cloud-sync-now
              onClick={() => {
                void syncWithCloud().then((result) => {
                  if (result.status === "synced") {
                    setSyncReport({
                      ok: true,
                      message: `${result.pushed} changement${result.pushed !== 1 ? "s" : ""} synchronisé${result.pushed !== 1 ? "s" : ""}.`,
                    });
                  } else if (result.status === "failed") {
                    setSyncReport({ ok: false, message: result.diagnosis.message });
                  } else if (result.status === "skipped" && result.reason === "offline") {
                    setSyncReport({
                      ok: false,
                      message:
                        "Réseau indisponible : vos changements restent sur cet appareil.",
                    });
                  } else {
                    setSyncReport({ ok: true, message: "Rien à synchroniser pour le moment." });
                  }
                });
              }}
              className="mt-3 flex h-11 w-full items-center justify-center gap-2 rounded-[var(--radius-md)] bg-primary px-4 text-sm font-medium text-primary-fg transition-opacity hover:opacity-90"
            >
              <Cloud className="size-4" aria-hidden />
              Synchroniser maintenant
            </button>
          ) : null}

          {syncReport ? (
            <p
              className="mt-2 rounded-[var(--radius-md)] px-3 py-2 text-xs leading-relaxed text-fg"
              style={{
                backgroundColor: syncReport.ok
                  ? "var(--tone-success-soft)"
                  : "var(--tone-warn-soft)",
              }}
              role={syncReport.ok ? "status" : "alert"}
              data-cloud-sync-report={syncReport.ok ? "ok" : "issue"}
            >
              {syncReport.message}
            </p>
          ) : null}

          {cloudAuth.status === "authenticated" ? (
            <DsButton
              variant="danger"
              size="md"
              fullWidth
              loading={signingOut}
              loadingLabel="Déconnexion en cours"
              onClick={() => void handleSignOut()}
              className="mt-4"
              data-cloud-signout
            >
              Se déconnecter
            </DsButton>
          ) : null}
        </section>
      </Page>
    </Shell>
  );
}

/* -------------------------------------------------------------------------- */
/* Sous-composants de présentation                                            */
/* -------------------------------------------------------------------------- */

function LevelRing({ level, progress }: { level: number; progress: number }) {
  const radius = 30;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference - (progress / 100) * circumference;

  return (
    <div
      className="relative size-20 shrink-0 text-primary md:size-24"
      role="img"
      aria-label={`Niveau ${level} — ${Math.round(progress)} % vers le niveau suivant`}
    >
      <svg className="size-full -rotate-90" viewBox="0 0 72 72" aria-hidden="true">
        <circle
          cx="36"
          cy="36"
          r={radius}
          fill="none"
          stroke="currentColor"
          strokeWidth="5"
          className="opacity-15"
        />
        <circle
          cx="36"
          cy="36"
          r={radius}
          fill="none"
          stroke="currentColor"
          strokeWidth="5"
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          className="transition-[stroke-dashoffset] duration-700 ease-out"
        />
      </svg>
      <span className="absolute inset-0 flex flex-col items-center justify-center leading-none">
        <span className="text-xs font-medium uppercase tracking-[0.14em] text-muted">Niv.</span>
        <strong className="mt-1 font-display text-2xl font-medium text-fg">{level}</strong>
      </span>
    </div>
  );
}

function ProfileStatItem({
  icon: Icon,
  label,
  value,
}: {
  icon: LucideIcon;
  label: string;
  value: ReactNode;
}) {
  return (
    <div className="flex min-w-0 items-center gap-2.5 rounded-[var(--radius-md)] bg-secondary px-2.5 py-2">
      <Icon className="size-4 shrink-0 text-primary" aria-hidden />
      <div className="min-w-0">
        <dt className="truncate text-xs font-medium uppercase tracking-[0.12em] text-muted">
          {label}
        </dt>
        <dd className="truncate text-sm font-semibold text-fg">{value}</dd>
      </div>
    </div>
  );
}

function ProfileMenuLink({
  icon: Icon,
  label,
  detail,
  to,
  last = false,
}: {
  icon: LucideIcon;
  label: string;
  detail: string;
  to:
    | "/bibliotheque"
    | "/parcours"
    | "/pro"
    | "/achats"
    | "/donnees"
    | "/classement"
    | "/import"
    | "/contact"
    | "/soutenir"
    | "/a-propos";
  last?: boolean;
}) {
  return (
    <Link
      to={to}
      className={cn(
        "group flex min-h-14 items-center gap-3 px-4 py-2.5 transition-colors hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring/70",
        !last && "border-b border-border",
      )}
    >
      <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-primary-soft text-primary">
        <Icon className="size-4" strokeWidth={1.7} aria-hidden />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-medium">{label}</span>
        <span className="mt-0.5 block truncate text-xs text-muted">{detail}</span>
      </span>
      <ChevronRight
        className="size-4 shrink-0 text-subtle transition-transform group-hover:translate-x-0.5"
        aria-hidden
      />
    </Link>
  );
}

function coverImageStyle(url: string): CSSProperties {
  return {
    backgroundImage: `url(${url})`,
    backgroundPosition: "center",
    backgroundSize: "cover",
  };
}

import { createFileRoute, redirect } from "@tanstack/react-router";

/**
 * Ancienne page « ECG animé » (prototype isolé).
 *
 * Elle a été FUSIONNÉE dans l'onglet ECG : le tracé animé vit désormais sous
 * le moniteur, avec la même navigation et le même contexte pédagogique. Cette
 * route ne subsiste que pour rediriger les anciens liens (favoris, QR codes,
 * messages) vers la section correspondante — jamais de 404.
 */
export const Route = createFileRoute("/demo-ecg")({
  beforeLoad: () => {
    throw redirect({ to: "/ecg", hash: "ecg-anime", replace: true });
  },
  component: () => null,
});

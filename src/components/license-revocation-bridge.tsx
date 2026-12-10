import { useEffect } from "react";
import { isLicenseReceipt } from "@/content/license-receipt";
import type { LicenseReceipt } from "@/core/types";
import { subscribeAppRefresh } from "@/lib/app-events";
import { useOptimus } from "@/state/store";

type LicenseStatus = {
  active?: boolean;
  revoked?: boolean;
  expired?: boolean;
};

async function isRevoked(receipt: LicenseReceipt): Promise<boolean> {
  try {
    const response = await fetch("/api/licenses/status", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ receipt }),
    });
    if (!response.ok) return false;
    const result = (await response.json()) as LicenseStatus;
    return result.revoked === true;
  } catch {
    return false;
  }
}

async function refreshLicenseRevocations() {
  const state = useOptimus.getState();
  const receipts = state.licenseReceipts.filter(isLicenseReceipt);
  if (receipts.length === 0) return;

  const revoked = new Set<string>();
  await Promise.all(
    receipts.map(async (receipt) => {
      if (await isRevoked(receipt)) revoked.add(receipt.signature.value);
    }),
  );
  if (revoked.size === 0) return;

  useOptimus.setState((current) => ({
    licenseReceipts: current.licenseReceipts.filter(
      (receipt) => !revoked.has(receipt.signature.value),
    ),
  }));
  await useOptimus.getState().restoreLicenses();
}

export function LicenseRevocationBridge() {
  const hydrated = useOptimus((state) => state.hydrated);

  useEffect(() => {
    if (!hydrated) return;
    const refresh = () => {
      if (navigator.onLine) void refreshLicenseRevocations();
    };
    refresh();

    // Retour du réseau RÉEL : c'est le moment où une licence peut avoir été
    // révoquée côté serveur. Écoute explicite (contrat historique de
    // `scripts/license-integrity.test.mjs`), avec cleanup.
    // `subscribeAppRefresh` n'écoute QUE le geste utilisateur
    // (`optimus:refresh-requested`) : les deux signaux sont donc distincts et
    // un retour réseau n'appelle `refresh` qu'UNE fois.
    //   - « online »            = état réseau
    //   - « refresh-requested » = geste utilisateur (pull-to-refresh)
    const onOnline = () => refresh();
    window.addEventListener("online", onOnline);
    const unsubscribeRefresh = subscribeAppRefresh(refresh);

    return () => {
      window.removeEventListener("online", onOnline);
      unsubscribeRefresh();
    };
  }, [hydrated]);
  return null;
}

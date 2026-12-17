"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "react-hot-toast";
import { Globe, MapPin, Loader2, SlidersHorizontal } from "lucide-react";

interface Props {
  initialNationalEnabled: boolean;
  initialInternationalEnabled: boolean;
}

/**
 * Compact independent National (Algeria) / International (EUR) order channel switches
 * displayed on `/admin/orders` for ADMIN users alongside `/admin/settings/delivery`.
 */
export default function OrderChannelToggles({
  initialNationalEnabled,
  initialInternationalEnabled,
}: Props) {
  const router = useRouter();
  const [natlEnabled, setNatlEnabled] = useState(initialNationalEnabled);
  const [intlEnabled, setIntlEnabled] = useState(initialInternationalEnabled);
  const [savingNatl, setSavingNatl] = useState(false);
  const [savingIntl, setSavingIntl] = useState(false);

  async function toggleChannel(scope: "national" | "international", next: boolean) {
    const isNatl = scope === "national";
    const setSaving = isNatl ? setSavingNatl : setSavingIntl;
    const setState = isNatl ? setNatlEnabled : setIntlEnabled;

    setSaving(true);
    setState(next);
    try {
      const res = await fetch("/api/admin/delivery-settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          isNatl ? { nationalOrdersEnabled: next } : { internationalOrdersEnabled: next }
        ),
      });
      const data = await res.json();
      if (!data.success) {
        setState(!next);
        toast.error(data.error || "Erreur lors de la mise à jour");
        return;
      }
      toast.success(
        isNatl
          ? next
            ? "🇩🇿 Commandes Nationales (Algérie) activées"
            : "🔒 Commandes Nationales (Algérie) désactivées"
          : next
          ? "🌍 Commandes Internationales (EUR) activées"
          : "🔒 Commandes Internationales (EUR) désactivées"
      );
      router.refresh();
    } catch {
      setState(!next);
      toast.error("Erreur réseau");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="bg-white border border-gray-200 rounded-2xl p-4 shadow-sm flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
      <div className="flex flex-col sm:flex-row sm:items-center gap-3 flex-1">
        {/* National Algeria Switch */}
        <div
          className={`flex items-center justify-between gap-4 px-4 py-2.5 rounded-xl border flex-1 ${
            natlEnabled
              ? "bg-emerald-50/70 border-emerald-200"
              : "bg-rose-50/70 border-rose-200"
          }`}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <MapPin
              className={`w-4 h-4 shrink-0 ${
                natlEnabled ? "text-emerald-700" : "text-rose-700"
              }`}
            />
            <div className="min-w-0">
              <p className="text-xs font-bold text-slate-900 truncate">
                Commandes Nationales (Algérie)
              </p>
              <p
                className={`text-[11px] font-semibold ${
                  natlEnabled ? "text-emerald-700" : "text-rose-700"
                }`}
              >
                {natlEnabled ? "Activées (DZ)" : "Désactivées (clients DZ bloqués)"}
              </p>
            </div>
          </div>

          <button
            type="button"
            role="switch"
            aria-checked={natlEnabled}
            aria-label="Activer ou désactiver les commandes nationales en Algérie"
            disabled={savingNatl}
            onClick={() => toggleChannel("national", !natlEnabled)}
            className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 focus:outline-none ${
              natlEnabled ? "bg-emerald-600" : "bg-slate-300"
            } ${savingNatl ? "opacity-60 cursor-wait" : ""}`}
          >
            <span
              className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow ring-0 transition duration-200 ${
                natlEnabled ? "translate-x-5" : "translate-x-0"
              }`}
            >
              {savingNatl && (
                <Loader2 className="w-3 h-3 text-slate-500 animate-spin m-auto mt-1" />
              )}
            </span>
          </button>
        </div>

        {/* International EUR Switch */}
        <div
          className={`flex items-center justify-between gap-4 px-4 py-2.5 rounded-xl border flex-1 ${
            intlEnabled
              ? "bg-indigo-50/70 border-indigo-200"
              : "bg-rose-50/70 border-rose-200"
          }`}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <Globe
              className={`w-4 h-4 shrink-0 ${
                intlEnabled ? "text-indigo-700" : "text-rose-700"
              }`}
            />
            <div className="min-w-0">
              <p className="text-xs font-bold text-slate-900 truncate">
                Commandes Internationales (EUR)
              </p>
              <p
                className={`text-[11px] font-semibold ${
                  intlEnabled ? "text-indigo-700" : "text-rose-700"
                }`}
              >
                {intlEnabled ? "Activées (EUR)" : "Désactivées (clients EUR bloqués)"}
              </p>
            </div>
          </div>

          <button
            type="button"
            role="switch"
            aria-checked={intlEnabled}
            aria-label="Activer ou désactiver les commandes internationales"
            disabled={savingIntl}
            onClick={() => toggleChannel("international", !intlEnabled)}
            className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 focus:outline-none ${
              intlEnabled ? "bg-indigo-600" : "bg-slate-300"
            } ${savingIntl ? "opacity-60 cursor-wait" : ""}`}
          >
            <span
              className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow ring-0 transition duration-200 ${
                intlEnabled ? "translate-x-5" : "translate-x-0"
              }`}
            >
              {savingIntl && (
                <Loader2 className="w-3 h-3 text-slate-500 animate-spin m-auto mt-1" />
              )}
            </span>
          </button>
        </div>
      </div>

      <Link
        href="/admin/settings/delivery"
        className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-semibold text-slate-700 transition-colors shrink-0"
      >
        <SlidersHorizontal className="w-3.5 h-3.5" />
        <span>Réglages &amp; Taux EUR</span>
      </Link>
    </div>
  );
}

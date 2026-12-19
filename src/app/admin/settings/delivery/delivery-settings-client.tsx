"use client";

import { useState, useEffect } from "react";
import { toast } from "react-hot-toast";
import {
  CheckCircle2,
  XCircle,
  Loader2,
  Eye,
  EyeOff,
  Wifi,
  WifiOff,
  Key,
  ExternalLink,
  Copy,
  Info,
  ShieldCheck,
  Truck,
  HelpCircle,
  Globe,
  MapPin,
  Coins,
  Save,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { calculateInternationalShipping } from "@/lib/international-shipping";
import { INTERNATIONAL_COUNTRIES } from "@/lib/countries";

interface Props {
  initialConfigured: boolean;
  initialTenantId: string;
  initialInternationalOrdersEnabled?: boolean;
  initialNationalOrdersEnabled?: boolean;
  initialEurExchangeRate?: number;
}

export default function DeliverySettingsClient({
  initialConfigured,
  initialTenantId,
  initialInternationalOrdersEnabled = true,
  initialNationalOrdersEnabled = true,
  initialEurExchangeRate = 270,
}: Props) {
  const [mounted, setMounted] = useState(false);
  useEffect(() => {
    setMounted(true);
  }, []);

  const [secretKey, setSecretKey] = useState("");
  const [tenantId, setTenantId] = useState(initialTenantId);
  const [showKey, setShowKey] = useState(false);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [configured, setConfigured] = useState(initialConfigured);
  const [connected, setConnected] = useState<boolean | null>(null);

  const [intlEnabled, setIntlEnabled] = useState(initialInternationalOrdersEnabled);
  const [savingIntl, setSavingIntl] = useState(false);

  const [natlEnabled, setNatlEnabled] = useState(initialNationalOrdersEnabled);
  const [savingNatl, setSavingNatl] = useState(false);

  const [eurRate, setEurRate] = useState<number>(initialEurExchangeRate);
  const [savingRate, setSavingRate] = useState(false);

  const [simCountry, setSimCountry] = useState("France");
  const [simWeight, setSimWeight] = useState<number>(1.2);

  let simResult: ReturnType<typeof calculateInternationalShipping> | null = null;
  try {
    if (simCountry && simWeight > 0) {
      simResult = calculateInternationalShipping({
        country: simCountry,
        weight: simWeight,
        targetCurrency: "EUR",
        exchangeRate: eurRate > 0 ? eurRate : 270,
      });
    }
  } catch {
    simResult = null;
  }

  async function handleSaveRate() {
    if (isNaN(eurRate) || eurRate <= 0) {
      toast.error("Veuillez saisir un taux de change valide (ex: 270)");
      return;
    }
    setSavingRate(true);
    try {
      const res = await fetch("/api/admin/delivery-settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ eurExchangeRate: eurRate }),
      });
      const data = await res.json();
      if (data.success) {
        toast.success(`💱 Taux de change mis à jour : 1 € = ${eurRate} DA`);
      } else {
        toast.error(data.error || "Erreur lors de l'enregistrement du taux");
      }
    } catch {
      toast.error("Erreur réseau");
    } finally {
      setSavingRate(false);
    }
  }

  async function handleToggleRegionOrders(scope: "national" | "international", enabled: boolean) {
    const isNational = scope === "national";
    const setSavingFlag = isNational ? setSavingNatl : setSavingIntl;
    const setEnabledFlag = isNational ? setNatlEnabled : setIntlEnabled;

    setSavingFlag(true);
    setEnabledFlag(enabled);
    try {
      const res = await fetch("/api/admin/delivery-settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          isNational
            ? { nationalOrdersEnabled: enabled }
            : { internationalOrdersEnabled: enabled }
        ),
      });
      const data = await res.json();
      if (data.success) {
        if (isNational) {
          toast.success(
            enabled
              ? "🇩🇿 Commandes nationales (Algérie) activées !"
              : "🔒 Commandes nationales (Algérie) bloquées temporairement !"
          );
        } else {
          toast.success(
            enabled
              ? "🌍 Commandes internationales activées !"
              : "🔒 Commandes internationales désactivées !"
          );
        }
      } else {
        toast.error(data.error || "Erreur lors de la mise à jour");
        setEnabledFlag(!enabled);
      }
    } catch {
      toast.error("Erreur réseau");
      setEnabledFlag(!enabled);
    } finally {
      setSavingFlag(false);
    }
  }

  async function handleSave() {
    if (!secretKey.trim() && !configured) {
      toast.error("La clé secrète est requise pour une nouvelle configuration");
      return;
    }
    if (!tenantId.trim()) {
      toast.error("L'identifiant boutique (Tenant ID) est requis");
      return;
    }

    setSaving(true);
    try {
      const res = await fetch("/api/admin/delivery-settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          secretKey: secretKey.trim() || "__KEEP__",
          tenantId: tenantId.trim()
        }),
      });
      const data = await res.json();
      if (!data.success) {
        toast.error(data.error ?? "Erreur lors de la sauvegarde");
        return;
      }

      setConfigured(true);
      setConnected(data.data.connected);

      if (data.data.connected) {
        toast.success("Connexion établie avec ZR Express !");
      } else {
        toast.success("Paramètres enregistrés !");
      }
    } catch (err) {
      toast.error("Une erreur réseau est survenue");
    } finally {
      setSaving(false);
    }
  }

  async function handleTest() {
    setTesting(true);
    setConnected(null);
    try {
      const res = await fetch("/api/admin/delivery-settings");
      const data = await res.json();
      if (!data.success || !data.data.configured) {
        toast.error("Aucune configuration trouvée.");
        return;
      }
      const testRes = await fetch("/api/admin/delivery-settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ 
          secretKey: secretKey.trim() || "__KEEP__", 
          tenantId: tenantId.trim() 
        }),
      });
      const testData = await testRes.json();
      setConnected(testData.data?.connected ?? false);
      if (testData.data?.connected) {
        toast.success("La connexion avec ZR Express fonctionne parfaitement ✓");
      } else {
        toast.error("Échec de connexion : vérifiez vos clés chez ZR Express");
      }
    } catch (err) {
      toast.error("Impossible de joindre le service de test");
    } finally {
      setTesting(false);
    }
  }

  return (
    <div className="max-w-6xl mx-auto space-y-6">
      
      {/* ── 🚦 Activation / Blocage des Commandes (National & International) ── */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {/* National (Algérie) Toggle Switch Card */}
        <div className="bg-white border border-slate-200 shadow-sm rounded-2xl p-6 space-y-4">
          <div className="flex items-start justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center border border-emerald-200 shrink-0">
                <MapPin className="w-5 h-5" />
              </div>
              <div>
                <h2 className="font-display text-base font-bold text-slate-900">
                  Commandes Nationales (Algérie)
                </h2>
                <p className="text-slate-500 text-xs mt-0.5">
                  Autoriser ou bloquer temporairement les commandes en Algérie (58 wilayas, DZD).
                </p>
              </div>
            </div>

            <div className="flex flex-col items-end gap-1.5 shrink-0">
              <button
                type="button"
                role="switch"
                aria-checked={natlEnabled}
                aria-label="Activer ou bloquer les commandes nationales en Algérie"
                disabled={savingNatl}
                onClick={() => handleToggleRegionOrders("national", !natlEnabled)}
                className={`relative inline-flex h-7 w-14 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none disabled:opacity-60 ${
                  natlEnabled ? "bg-emerald-600" : "bg-red-500"
                }`}
              >
                <span
                  className={`pointer-events-none inline-block h-6 w-6 transform rounded-full bg-white shadow-md ring-0 transition duration-200 ease-in-out ${
                    natlEnabled ? "translate-x-7" : "translate-x-0"
                  }`}
                />
              </button>
              <span className={`text-[11px] font-bold uppercase tracking-wider ${
                natlEnabled ? "text-emerald-700" : "text-red-600"
              }`}>
                {natlEnabled ? "Ouvert" : "Bloqué"}
              </span>
            </div>
          </div>

          <div className={`p-3.5 rounded-xl border text-xs font-medium flex items-center gap-2.5 transition-colors ${
            natlEnabled
              ? "bg-emerald-50/70 border-emerald-200 text-emerald-800"
              : "bg-red-50/80 border-red-200 text-red-800"
          }`}>
            {natlEnabled ? (
              <>
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>
                  <strong>Actif :</strong> Les clients en Algérie (DZD) peuvent passer commande normalement.
                </span>
              </>
            ) : (
              <>
                <XCircle className="w-4 h-4 text-red-600 shrink-0" />
                <span>
                  <strong>Bloqué :</strong> Aucune commande en Algérie (DZD) n&apos;est acceptée temporairement.
                </span>
              </>
            )}
          </div>
        </div>

        {/* International (EUR) Toggle Switch Card */}
        <div className="bg-white border border-slate-200 shadow-sm rounded-2xl p-6 space-y-4">
          <div className="flex items-start justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-indigo-50 text-indigo-700 flex items-center justify-center border border-indigo-150 shrink-0">
                <Globe className="w-5 h-5" />
              </div>
              <div>
                <h2 className="font-display text-base font-bold text-slate-900">
                  Commandes Internationales (EUR)
                </h2>
                <p className="text-slate-500 text-xs mt-0.5">
                  Autoriser ou bloquer les commandes depuis l&apos;étranger et l&apos;affichage des prix en EUR.
                </p>
              </div>
            </div>

            <div className="flex flex-col items-end gap-1.5 shrink-0">
              <button
                type="button"
                role="switch"
                aria-checked={intlEnabled}
                aria-label="Activer ou bloquer les commandes internationales"
                disabled={savingIntl}
                onClick={() => handleToggleRegionOrders("international", !intlEnabled)}
                className={`relative inline-flex h-7 w-14 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none disabled:opacity-60 ${
                  intlEnabled ? "bg-emerald-600" : "bg-red-500"
                }`}
              >
                <span
                  className={`pointer-events-none inline-block h-6 w-6 transform rounded-full bg-white shadow-md ring-0 transition duration-200 ease-in-out ${
                    intlEnabled ? "translate-x-7" : "translate-x-0"
                  }`}
                />
              </button>
              <span className={`text-[11px] font-bold uppercase tracking-wider ${
                intlEnabled ? "text-emerald-700" : "text-red-600"
              }`}>
                {intlEnabled ? "Ouvert" : "Bloqué"}
              </span>
            </div>
          </div>

          <div className={`p-3.5 rounded-xl border text-xs font-medium flex items-center gap-2.5 transition-colors ${
            intlEnabled
              ? "bg-emerald-50/70 border-emerald-200 text-emerald-800"
              : "bg-red-50/80 border-red-200 text-red-800"
          }`}>
            {intlEnabled ? (
              <>
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>
                  <strong>Actif :</strong> Le sélecteur EUR et la livraison internationale sont ouverts sur la boutique.
                </span>
              </>
            ) : (
              <>
                <XCircle className="w-4 h-4 text-red-600 shrink-0" />
                <span>
                  <strong>Bloqué :</strong> Les options/prix EUR et commandes internationales sont suspendus.
                </span>
              </>
            )}
          </div>
        </div>
      </div>

      {!natlEnabled && !intlEnabled && (
        <div className="bg-red-50 border border-red-300 text-red-900 rounded-2xl p-4 text-xs font-medium flex items-center gap-3">
          <XCircle className="w-5 h-5 text-red-600 shrink-0" />
          <span>
            <strong>Attention :</strong> Les commandes <strong>Nationales ET Internationales</strong> sont toutes les deux bloquées. Le passage de commande sur la boutique est actuellement entièrement suspendu.
          </span>
        </div>
      )}

      {/* ── 💱 Taux de Change Dynamique (EUR -> DZD) Card ─────────────────── */}
      <div className="bg-white border border-slate-200 shadow-sm rounded-2xl p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-amber-50 text-amber-700 flex items-center justify-center border border-amber-200 shrink-0">
              <Coins className="w-5 h-5" />
            </div>
            <div>
              <h2 className="font-display text-base font-bold text-slate-900">
                Taux de Change Square / Marché (EUR ➔ DZD)
              </h2>
              <p className="text-slate-500 text-xs mt-0.5">
                Utilisé pour calculer automatiquement le coût de livraison internationale en Euros (€) selon le poids du panier et la grille tarifaire EMS 2026.
              </p>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-center bg-slate-50 p-4 rounded-xl border border-slate-200/80">
          <div className="md:col-span-6 space-y-1.5">
            <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-700">
              Taux de conversion : 1 EUR = ? DZD
            </label>
            <div className="relative flex items-center">
              <span className="absolute left-3.5 text-xs font-bold text-slate-400">1 € =</span>
              <input
                type="number"
                step="0.5"
                min="1"
                value={eurRate}
                onChange={(e) => setEurRate(parseFloat(e.target.value) || 0)}
                placeholder="270"
                className="w-full border border-gray-200 rounded-xl pl-12 pr-12 py-2 text-sm font-bold font-mono text-slate-900 bg-white focus:outline-none focus:ring-2 focus:ring-amber-500/20 focus:border-amber-600 transition-all h-10"
              />
              <span className="absolute right-3 text-xs font-bold text-slate-500">DA</span>
            </div>
            <p className="text-[11px] text-slate-500">
              Taux par défaut : <strong className="text-slate-800">270 DA</strong> (Taux du Square). Modifiable en temps réel selon les fluctuations.
            </p>
          </div>

          <div className="md:col-span-6 flex flex-col justify-between h-full space-y-3">
            <div className="text-[11px] bg-white p-3 rounded-lg border border-slate-200 text-slate-600 space-y-1">
              <span className="font-bold text-slate-800 block text-[10px] uppercase tracking-wider">
                💡 Exemples selon la Grille EMS 2026 :
              </span>
              <p>
                Colis <strong>1.0 kg</strong> vers la France / Europe (Zone 2 = 6 262 DA) :{" "}
                <strong className="text-amber-700 font-mono">
                  {eurRate > 0 ? (6262 / eurRate).toFixed(2) : "0.00"} €
                </strong>
              </p>
              <p>
                Colis <strong>2.0 kg</strong> vers les Émirats / Golfe (Zone 4 = 7 575 DA) :{" "}
                <strong className="text-amber-700 font-mono">
                  {eurRate > 0 ? (7575 / eurRate).toFixed(2) : "0.00"} €
                </strong>
              </p>
            </div>

            <div className="flex justify-end">
              <Button
                type="button"
                onClick={handleSaveRate}
                disabled={savingRate}
                className="bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold px-4 py-2 rounded-xl flex items-center gap-2 h-9"
              >
                {savingRate ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" /> Enregistrement...
                  </>
                ) : (
                  <>
                    <Save className="w-3.5 h-3.5" /> Enregistrer le Taux
                  </>
                )}
              </Button>
            </div>
          </div>
        </div>

        {/* ── 🧪 Simulateur Interactif Grille EMS 2026 TTC ─────────────────── */}
        <div className="mt-4 pt-4 border-t border-slate-100">
          <div className="flex items-center gap-2 mb-3">
            <span className="text-sm">📦</span>
            <h3 className="font-display text-xs font-bold uppercase tracking-wider text-slate-800">
              Simulateur Officiel EMS Champion Post Algeria (Grille 2026 TTC)
            </h3>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 bg-amber-50/40 p-4 rounded-xl border border-amber-200/60 items-center">
            <div className="sm:col-span-5 space-y-1">
              <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-600">
                Pays de destination
              </label>
              <select
                value={simCountry}
                onChange={(e) => setSimCountry(e.target.value)}
                className="w-full border border-slate-200 rounded-lg px-3 py-2 text-xs font-semibold text-slate-800 bg-white focus:outline-none focus:border-amber-600 h-9"
              >
                {INTERNATIONAL_COUNTRIES.map((c) => (
                  <option key={c.name} value={c.name}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="sm:col-span-3 space-y-1">
              <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-600">
                Poids du colis (kg)
              </label>
              <input
                type="number"
                step="0.1"
                min="0.1"
                max="43"
                value={simWeight}
                onChange={(e) => setSimWeight(parseFloat(e.target.value) || 0)}
                className="w-full border border-slate-200 rounded-lg px-3 py-2 text-xs font-bold font-mono text-slate-800 bg-white focus:outline-none focus:border-amber-600 h-9"
              />
            </div>

            <div className="sm:col-span-4 bg-white p-2.5 rounded-lg border border-amber-200 shadow-2xs text-[11px] space-y-0.5">
              {simResult ? (
                <>
                  <div className="flex justify-between items-center text-slate-500 text-[10px]">
                    <span className="font-bold text-slate-700">{simResult.zoneName}</span>
                    <span>Palier : <strong>{simResult.billedWeight} kg</strong></span>
                  </div>
                  <div className="flex justify-between items-baseline pt-1 border-t border-slate-100">
                    <span className="text-slate-500 text-[10px]">Tarif DZD TTC :</span>
                    <strong className="font-mono text-slate-800">{simResult.priceDZD.toLocaleString()} DA</strong>
                  </div>
                  <div className="flex justify-between items-baseline">
                    <span className="text-slate-500 text-[10px]">Coût Client (€) :</span>
                    <strong className="font-mono text-amber-700 text-sm font-extrabold">{simResult.finalPrice.toFixed(2)} €</strong>
                  </div>
                </>
              ) : (
                <p className="text-red-500 text-[10px] font-medium py-1">Pays non desservi ou poids invalide</p>
              )}
            </div>
          </div>
        </div>
      </div>
      
      {/* ── Slim Header with Integrated Status ────────────────────────────────── */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-gray-200 pb-5">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-slate-800 font-bold text-xs tracking-wider uppercase">
            <Truck className="w-4 h-4 text-slate-800 shrink-0" /> Partenaire Livraison Officiel
          </div>
          <h1 className="font-display text-2xl text-slate-900 font-bold tracking-tight">
            Suivi automatique des colis avec ZR Express
          </h1>
          <p className="text-slate-600 text-xs font-medium max-w-2xl leading-relaxed">
            Connectez votre boutique en 3 étapes simples pour permettre à vos clients de suivre leur colis en temps réel directement depuis votre site, sans aucune action manuelle requise de votre part.
          </p>
        </div>
        
        {/* Slim Status Badge */}
        <div className={`flex items-center gap-3 p-2.5 px-4 rounded-2xl border shrink-0 bg-white shadow-sm ${
          configured ? "border-emerald-200" : "border-amber-200"
        }`}>
          <div className={`w-2.5 h-2.5 rounded-full ${configured ? "bg-emerald-500 animate-pulse" : "bg-amber-500"}`} />
          <span className="text-xs font-bold text-slate-800">
            {configured ? "ZR Express Activé" : "Connexion en attente"}
          </span>
          {connected !== null && (
            <span className={`text-[10px] uppercase font-bold px-2 py-0.5 rounded-lg border ${
              connected 
                ? "bg-emerald-50 text-emerald-700 border-emerald-200" 
                : "bg-rose-50 text-rose-700 border-rose-200"
            }`}>
              {connected ? "Liaison OK" : "Erreur"}
            </span>
          )}
        </div>
      </div>

      {/* ── Compact Dashboard Grid ────────────────────────────────────────────── */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        
        {/* Left Side: Activation and Inputs (lg:col-span-7) */}
        <div className="lg:col-span-7 bg-white border border-gray-200 rounded-3xl p-6 shadow-sm space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-gray-100 pb-3">
            <div>
              <h2 className="font-display text-base font-bold text-slate-900">
                🔑 Activation de la Connexion
              </h2>
              <p className="text-[11px] text-slate-500 mt-0.5">
                Saisissez les informations de votre compte professionnel ZR Express.
              </p>
            </div>
            <a 
              href="https://client.zrexpress.dz" 
              target="_blank" 
              rel="noopener noreferrer"
              className="inline-flex items-center justify-center gap-1 text-[11px] text-slate-600 hover:text-black font-semibold bg-gray-50 border border-gray-200 rounded-xl px-3 py-1.5 transition-all w-full sm:w-auto"
            >
              ZR Express <ExternalLink className="w-3 h-3" />
            </a>
          </div>

          <form onSubmit={(e) => { e.preventDefault(); handleSave(); }} className="space-y-4">
            {/* Secret Key Input */}
            <div className="space-y-1.5">
              <div className="flex justify-between items-center">
                <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-700">
                  Clé secrète (Secret Key) *
                </label>
                <span className="text-[10px] text-slate-500 font-medium">À copier depuis ZR Express</span>
              </div>
              <div className="relative">
                <input
                  type={showKey ? "text" : "password"}
                  value={secretKey}
                  onChange={(e) => setSecretKey(e.target.value)}
                  placeholder={configured ? "●●●●●●●● (Clé déjà configurée avec succès)" : "Exemple: yCEKo00Rh5BTs8Lf..."}
                  className="w-full border border-gray-200 rounded-2xl px-4 py-2.5 text-xs font-mono text-slate-800 bg-white focus:outline-none focus:ring-2 focus:ring-slate-900/5 focus:border-slate-800 transition-all pr-12 h-11"
                />
                <button
                  type="button"
                  onClick={() => setShowKey((v) => !v)}
                  className="absolute right-4 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-800 transition-colors"
                >
                  {showKey ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {/* Tenant ID Input */}
            <div className="space-y-1.5">
              <div className="flex justify-between items-center">
                <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-700">
                  Identifiant Boutique (Tenant ID) *
                </label>
                <span className="text-[10px] text-slate-500 font-medium">Requis pour l&apos;authentification</span>
              </div>
              <input
                type="text"
                value={tenantId}
                onChange={(e) => setTenantId(e.target.value)}
                placeholder="Exemple: ceb3efb2-31af-417f-a505-c3235ed9c875"
                className="w-full border border-gray-200 rounded-2xl px-4 py-2.5 text-xs font-mono text-slate-800 bg-white focus:outline-none focus:ring-2 focus:ring-slate-900/5 focus:border-slate-800 transition-all h-11"
              />
            </div>

            {/* Button Row */}
            <div className="flex flex-col sm:flex-row gap-3 pt-2">
              <Button 
                variant="luxury" 
                type="submit"
                loading={saving} 
                className="w-full sm:flex-1 rounded-2xl text-xs font-semibold h-11 shadow-sm transition-all"
              >
                Enregistrer la configuration
              </Button>
              {configured && (
                <Button
                  variant="outline"
                  type="button"
                  onClick={handleTest}
                  disabled={testing}
                  className="w-full sm:flex-1 rounded-2xl text-xs font-semibold h-11 border border-gray-200 hover:bg-gray-50 flex items-center justify-center gap-1.5 px-5"
                >
                  {testing ? <Loader2 className="w-3.5 h-3.5 animate-spin text-slate-500" /> : <Wifi className="w-3.5 h-3.5 text-slate-600" />}
                  Tester la connexion
                </Button>
              )}
            </div>
          </form>

          <div className="pt-2 border-t border-gray-100 flex items-start gap-3">
            <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
            <p className="text-[11px] text-slate-500 leading-relaxed">
              <strong>Sécurité :</strong> Vos clés de connexion sont chiffrées dans votre base de données et ne sont jamais partagées à des tiers.
            </p>
          </div>
        </div>

        {/* Right Side: Webhook & Quick Guide (lg:col-span-5) */}
        <div className="lg:col-span-5 space-y-6">
          
          {/* Webhook URL Box */}
          <div className="bg-white border border-gray-200 rounded-3xl p-6 shadow-sm space-y-4">
            <div>
              <h3 className="font-display text-base font-bold text-slate-900 flex items-center gap-1.5">
                ⚡ Synchronisation Automatique
              </h3>
              <p className="text-[11px] text-slate-500 mt-0.5 leading-relaxed">
                Permettez à ZR Express de mettre à jour le statut des colis automatiquement à chaque étape de la livraison.
              </p>
            </div>

            <div className="space-y-2">
              <div className="flex flex-col sm:flex-row sm:items-center gap-2 bg-slate-50 border border-gray-100 rounded-2xl p-2.5">
                <code className="text-[10px] font-mono text-slate-700 flex-1 truncate select-all py-1 sm:py-0 text-center sm:text-left">
                  {(mounted && typeof window !== "undefined"
                    ? window.location.origin.replace("://elhuyam.com", "://www.elhuyam.com")
                    : "https://www.elhuyam.com")}/api/webhooks/zrexpress
                </code>
                <button
                  type="button"
                  onClick={() => {
                    const origin =
                      typeof window !== "undefined"
                        ? window.location.origin.replace("://elhuyam.com", "://www.elhuyam.com")
                        : "https://www.elhuyam.com";
                    const url = `${origin}/api/webhooks/zrexpress`;
                    navigator.clipboard.writeText(url);
                    toast.success("Lien de synchronisation copié ✓");
                  }}
                  className="flex items-center justify-center gap-1 text-[10px] text-slate-800 hover:text-black font-bold uppercase w-full sm:w-auto shrink-0 transition-colors bg-white px-3 py-2 rounded-xl border border-gray-200 shadow-sm"
                >
                  <Copy className="w-3 h-3" /> Copier
                </button>
              </div>
            </div>

            <div className="flex gap-2.5 bg-blue-50/50 p-3 rounded-2xl">
              <Info className="w-4 h-4 text-blue-600 shrink-0 mt-0.5" />
              <p className="text-[10px] text-blue-900 leading-relaxed">
                <strong>Où coller ce lien ?</strong> Dans votre espace ZR Express → <strong>Paramètres</strong> → <strong>Webhook</strong>. Utilisez obligatoirement l&apos;URL exacte <strong>avec <code>www.</code></strong> (<code className="font-mono">https://www.elhuyam.com/api/webhooks/zrexpress</code>) et ne cochez que l&apos;événement <code className="font-mono">parcel.state.updated</code> (pour économiser le quota Vercel Hobby et éviter les échecs <code>308</code> sans <code>www.</code>).
              </p>
            </div>
          </div>

          {/* Quick Guide Card */}
          <div className="bg-white border border-gray-200 rounded-3xl p-6 shadow-sm space-y-4">
            <div className="flex items-center gap-2 border-b border-gray-100 pb-2">
              <HelpCircle className="w-4.5 h-4.5 text-slate-800 shrink-0" />
              <h3 className="font-display text-sm font-bold text-slate-900">
                Guide de Démarrage Rapide
              </h3>
            </div>

            <div className="space-y-3.5">
              <div className="flex items-start gap-2.5">
                <span className="w-5 h-5 rounded-full bg-slate-900 text-white flex items-center justify-center font-bold text-[10px] shrink-0 mt-0.5">
                  1
                </span>
                <p className="text-[11px] text-slate-600 leading-relaxed">
                  Copiez vos clés depuis votre compte client <span className="font-semibold text-slate-900">ZR Express</span> (rubrique API).
                </p>
              </div>

              <div className="flex items-start gap-2.5">
                <span className="w-5 h-5 rounded-full bg-slate-900 text-white flex items-center justify-center font-bold text-[10px] shrink-0 mt-0.5">
                  2
                </span>
                <p className="text-[11px] text-slate-600 leading-relaxed">
                  Collez-les et enregistrez dans le formulaire de gauche, puis validez avec <span className="font-semibold text-slate-900">Tester la connexion</span>.
                </p>
              </div>

              <div className="flex items-start gap-2.5">
                <span className="w-5 h-5 rounded-full bg-slate-900 text-white flex items-center justify-center font-bold text-[10px] shrink-0 mt-0.5">
                  3
                </span>
                <p className="text-[11px] text-slate-600 leading-relaxed">
                  Lors de l&apos;expédition d&apos;une commande, renseignez son <strong>N° de suivi ZR Express</strong> sur sa fiche pour activer le suivi en direct.
                </p>
              </div>
            </div>
          </div>

        </div>

      </div>

    </div>
  );
}

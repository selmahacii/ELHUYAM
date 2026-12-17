import { auth } from "@/auth";
import { redirect } from "next/navigation";
import { getZRSettings } from "@/lib/zrexpress";
import {
  getInternationalOrdersEnabled,
  getNationalOrdersEnabled,
  getEurExchangeRate,
} from "@/lib/settings";
import DeliverySettingsClient from "./delivery-settings-client";

export const dynamic = "force-dynamic";
export const metadata = { title: "Livraison & Commandes — Admin" };

export default async function DeliverySettingsPage() {
  const session = await auth();
  if (session?.user?.role !== "ADMIN") redirect("/admin");

  const [settings, internationalOrdersEnabled, nationalOrdersEnabled, eurExchangeRate] = await Promise.all([
    getZRSettings(),
    getInternationalOrdersEnabled(),
    getNationalOrdersEnabled(),
    getEurExchangeRate(),
  ]);

  return (
    <div className="max-w-4xl space-y-6">
      <div>
        <h1 className="font-display text-2xl text-gray-900">Paramètres de Livraison & Commandes</h1>
        <p className="text-gray-400 text-sm mt-1">
          Activez ou bloquez temporairement les <strong className="text-gray-700">commandes nationales (Algérie)</strong> et <strong className="text-gray-700">internationales (EUR)</strong>, le taux de change et la connexion <strong className="text-gray-700">ZR Express</strong>.
        </p>
      </div>

      <DeliverySettingsClient
        initialConfigured={!!settings}
        initialTenantId={settings?.tenantId ?? ""}
        initialInternationalOrdersEnabled={internationalOrdersEnabled}
        initialNationalOrdersEnabled={nationalOrdersEnabled}
        initialEurExchangeRate={eurExchangeRate}
      />
    </div>
  );
}

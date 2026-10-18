import { NextRequest } from "next/server";
import { successResponse, errorResponse } from "@/lib/api-response";
import {
  calculateInternationalShipping,
  getCountryZone,
  EMS_ZONES_COUNTRIES_MAP,
} from "@/lib/international-shipping";
import { getEurExchangeRate } from "@/lib/settings";

/**
 * GET /api/shipping/calculate
 * Query params: country, weight, targetCurrency, exchangeRate
 * Ou GET /api/shipping/calculate?zones=true pour lister la répartition des pays par zone
 */
export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);

    if (searchParams.get("zones") === "true") {
      return successResponse({
        zones: EMS_ZONES_COUNTRIES_MAP,
      });
    }

    const country = searchParams.get("country");
    const weightRaw = searchParams.get("weight");
    const targetCurrency = searchParams.get("targetCurrency") || "EUR";
    const exchangeRateRaw = searchParams.get("exchangeRate");

    if (!country) {
      return errorResponse("Le paramètre 'country' est obligatoire.", 400);
    }
    if (!weightRaw) {
      return errorResponse("Le paramètre 'weight' (en kg) est obligatoire.", 400);
    }

    const weight = parseFloat(weightRaw);
    if (isNaN(weight) || weight <= 0) {
      return errorResponse("Le poids du colis doit être un nombre supérieur à 0 kg.", 400);
    }

    let exchangeRate = exchangeRateRaw ? parseFloat(exchangeRateRaw) : undefined;
    if (!exchangeRate || isNaN(exchangeRate)) {
      if (targetCurrency.toUpperCase() === "EUR") {
        exchangeRate = await getEurExchangeRate();
      } else if (targetCurrency.toUpperCase() === "DZD") {
        exchangeRate = 1;
      }
    }

    const result = calculateInternationalShipping({
      country,
      weight,
      targetCurrency,
      exchangeRate,
    });

    return successResponse(result);
  } catch (err: any) {
    return errorResponse(err?.message || "Erreur lors du calcul de livraison", 400);
  }
}

/**
 * POST /api/shipping/calculate
 * Body: { country: string, weight: number, targetCurrency?: string, exchangeRate?: number }
 */
export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { country, weight: weightRaw, targetCurrency = "EUR", exchangeRate: exchangeRateRaw } = body;

    if (!country || typeof country !== "string") {
      return errorResponse("Le champ 'country' est obligatoire.", 400);
    }

    const weight = typeof weightRaw === "number" ? weightRaw : parseFloat(weightRaw);
    if (isNaN(weight) || weight <= 0) {
      return errorResponse("Le champ 'weight' doit être un nombre supérieur à 0 kg.", 400);
    }

    let exchangeRate = typeof exchangeRateRaw === "number" ? exchangeRateRaw : (exchangeRateRaw ? parseFloat(exchangeRateRaw) : undefined);
    if (!exchangeRate || isNaN(exchangeRate)) {
      if (targetCurrency.toUpperCase() === "EUR") {
        exchangeRate = await getEurExchangeRate();
      } else if (targetCurrency.toUpperCase() === "DZD") {
        exchangeRate = 1;
      }
    }

    const result = calculateInternationalShipping({
      country,
      weight,
      targetCurrency,
      exchangeRate,
    });

    return successResponse(result);
  } catch (err: any) {
    return errorResponse(err?.message || "Erreur lors du calcul de livraison", 400);
  }
}

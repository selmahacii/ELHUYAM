import { db } from "@/lib/db";
import { unstable_cache, revalidateTag, revalidatePath } from "next/cache";

function getCachedBoolSetting(key: string, defaultValue: boolean) {
  return unstable_cache(
    async () => {
      try {
        const setting = await db.setting.findUnique({ where: { key } });
        if (!setting) return defaultValue;
        return setting.value === "true";
      } catch (error) {
        console.error(`Failed to read ${key} setting:`, error);
        return defaultValue;
      }
    },
    [key],
    { revalidate: 86400, tags: ["settings"] }
  );
}

async function setBoolSetting(key: string, enabled: boolean): Promise<void> {
  await db.setting.upsert({
    where: { key },
    update: { value: enabled ? "true" : "false" },
    create: { key, value: enabled ? "true" : "false" },
  });
  try {
    revalidateTag("settings", "default");
    revalidatePath("/", "layout");
    revalidatePath("/checkout");
    revalidatePath("/cart");
    revalidatePath("/admin/settings/delivery");
    revalidatePath("/admin/orders");
  } catch {}
}

const getCachedInternationalOrders = getCachedBoolSetting("international_orders_enabled", true);
const getCachedNationalOrders = getCachedBoolSetting("national_orders_enabled", true);

export async function getInternationalOrdersEnabled(): Promise<boolean> {
  return getCachedInternationalOrders();
}

export async function setInternationalOrdersEnabled(enabled: boolean): Promise<void> {
  return setBoolSetting("international_orders_enabled", enabled);
}

export async function getNationalOrdersEnabled(): Promise<boolean> {
  return getCachedNationalOrders();
}

export async function setNationalOrdersEnabled(enabled: boolean): Promise<void> {
  return setBoolSetting("national_orders_enabled", enabled);
}

const getCachedExchangeRate = unstable_cache(
  async () => {
    try {
      const setting = await db.setting.findUnique({
        where: { key: "eur_exchange_rate" },
      });
      if (!setting) return 270;
      const parsed = parseFloat(setting.value);
      return isNaN(parsed) || parsed <= 0 ? 270 : parsed;
    } catch (error) {
      console.error("Failed to read eur_exchange_rate setting:", error);
      return 270;
    }
  },
  ["eur_exchange_rate"],
  { revalidate: 3600, tags: ["settings"] }
);

export async function getEurExchangeRate(): Promise<number> {
  return getCachedExchangeRate();
}

export async function setEurExchangeRate(rate: number): Promise<void> {
  await db.setting.upsert({
    where: { key: "eur_exchange_rate" },
    update: { value: rate.toString() },
    create: {
      key: "eur_exchange_rate",
      value: rate.toString(),
    },
  });
  try {
    revalidateTag("settings", "default");
    revalidatePath("/admin/products");
    revalidatePath("/admin/settings/delivery");
    revalidatePath("/admin/orders");
  } catch {}
}

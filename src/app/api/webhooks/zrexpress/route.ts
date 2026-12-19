import { NextRequest } from "next/server";
import { db, withDbRetry } from "@/lib/db";
import { successResponse, errorResponse } from "@/lib/api-response";
import { updateOrderAdmin } from "@/lib/orders";
import { sendOrderShippedEmail } from "@/lib/email";

// ZR Express state → our OrderStatus mapping
const ZR_STATE_MAP: Record<string, string> = {
  // French variants from ZR Express dashboard
  "prêt à expédier":     "CONFIRMED",
  "prêt a expédier":     "CONFIRMED",
  "pret a expedier":     "CONFIRMED",
  "commande reçue":      "CONFIRMED",
  "commande recue":      "CONFIRMED",
  "au bureau":           "PROCESSING",
  "confirmée au bureau": "PROCESSING",
  "confirmee au bureau": "PROCESSING",
  "confirmé au bureau":  "PROCESSING",
  "confirme au bureau":  "PROCESSING",
  "dispatch":            "PROCESSING",
  "vers wilaya":         "SHIPPED",
  "en livraison":        "OUT_FOR_DELIVERY",
  "sortie en livraison": "OUT_FOR_DELIVERY",
  "sorti en livraison":  "OUT_FOR_DELIVERY",
  "en cours de livraison": "OUT_FOR_DELIVERY",
  "livré":               "DELIVERED",
  "livre":               "DELIVERED",
  "livrée":              "DELIVERED",
  "livree":              "DELIVERED",
  "encaissé":            "DELIVERED",
  "encaisse":            "DELIVERED",
  "recouvert":           "DELIVERED",
  "retourné":            "REFUNDED",
  "retourne":            "REFUNDED",
  "retournée":           "REFUNDED",
  "retournee":           "REFUNDED",
  "retour":              "REFUNDED",
  "annulé":              "CANCELLED",
  "annule":              "CANCELLED",
  "annulée":             "CANCELLED",
  "annulee":             "CANCELLED",
  "échoué":              "CANCELLED",
  "echoue":              "CANCELLED",
  "échouée":             "CANCELLED",
  "echouee":             "CANCELLED",
  "en attente":          "PENDING",
  "en preparation":      "PROCESSING",
  "en préparation":      "PROCESSING",
  "pret pour expedition": "CONFIRMED",
  "prêt pour expédition": "CONFIRMED",
  "confirmé":            "CONFIRMED",
  "confirme":            "CONFIRMED",
  "confirmée":           "CONFIRMED",
  "confirmee":           "CONFIRMED",
  "récupéré":            "PROCESSING",
  "recupere":            "PROCESSING",
  "ramassé":             "PROCESSING",
  "ramasse":             "PROCESSING",
  "expédié":             "SHIPPED",
  "expedie":             "SHIPPED",
  "expédiée":            "SHIPPED",
  "expediee":            "SHIPPED",
  "en transit":          "SHIPPED",

  // English variants
  "pending":             "PENDING",
  "confirmed":           "CONFIRMED",
  "picked up":           "PROCESSING",
  "in transit":          "SHIPPED",
  "out for delivery":    "OUT_FOR_DELIVERY",
  "delivered":           "DELIVERED",
  "returned":            "REFUNDED",
  "cancelled":           "CANCELLED",
};

function mapZRState(stateName: string): string | null {
  const trimmed = stateName.trim().toLowerCase();
  if (ZR_STATE_MAP[trimmed]) return ZR_STATE_MAP[trimmed];
  const unaccented = trimmed.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  return ZR_STATE_MAP[unaccented] ?? null;
}

function extractString(val: unknown): string | undefined {
  if (typeof val === "number" && Number.isFinite(val)) return String(val);
  return typeof val === "string" && val.trim() ? val.trim() : undefined;
}

export async function GET() {
  return successResponse({ status: "ok", endpoint: "zrexpress-webhook" });
}

export async function POST(req: NextRequest) {
  try {
    const rawText = await req.text();
    if (!rawText || !rawText.trim()) {
      return successResponse({ message: "Empty ping received" });
    }

    let body: any;
    try {
      body = JSON.parse(rawText);
    } catch {
      return errorResponse("Invalid JSON payload", 400);
    }

    // Short-circuit non-status events (e.g. parcel.state.situation.created) immediately with 0 DB calls
    const eventType = extractString(body?.type);
    if (
      eventType &&
      eventType !== "parcel.state.updated" &&
      !eventType.includes("ping") &&
      !eventType.includes("test")
    ) {
      return successResponse({ received: true, ignored: eventType });
    }

    // Svix dispatches events wrapped in a 'data' object. Fallback to raw body if not present.
    const payload = (body && typeof body === "object" && body.data && typeof body.data === "object")
      ? body.data
      : body;

    const trackingNumber =
      extractString(payload?.trackingNumber) ??
      extractString(payload?.tracking_number) ??
      extractString(payload?.parcel?.trackingNumber);

    const parcelId =
      extractString(payload?.parcelId) ??
      extractString(payload?.parcel_id) ??
      extractString(payload?.id) ??
      extractString(payload?.parcel?.id);

    const stateName =
      extractString(payload?.newStateName) ??
      extractString(payload?.new_state_name) ??
      extractString(payload?.stateName) ??
      extractString(payload?.state_name) ??
      extractString(payload?.state?.name) ??
      extractString(payload?.newState?.name) ??
      extractString(payload?.status);

    // Return 200 OK for test pings or empty payloads from Svix/ZR Express
    if (!trackingNumber && !parcelId) {
      console.log("[ZR Express Webhook] Received test ping or payload without tracking/parcel ID.");
      return successResponse({ message: "Ping received successfully" });
    }

    // Map ZR state first before querying DB so unmapped/no-op events cost 0 DB queries on Vercel Hobby
    const newStatus = stateName ? mapZRState(stateName) : null;
    if (!newStatus) {
      return successResponse({ received: true, ignored: "unmapped_or_empty_state" });
    }

    const orFilters: Array<Record<string, string>> = [];
    if (trackingNumber) orFilters.push({ trackingNumber });
    if (parcelId) orFilters.push({ zrParcelId: parcelId });

    // Find the matching order (minimal projection to keep Hobby CPU & DB egress minimal)
    const order = await withDbRetry(() =>
      db.order.findFirst({
        where: { OR: orFilters },
        select: {
          id: true,
          orderNumber: true,
          status: true,
          trackingNumber: true,
          user: { select: { email: true, name: true } },
        },
      })
    ) as any;

    if (!order) return successResponse({ message: "Order not found — ignored" });

    if (newStatus !== order.status) {
      let updatedOrder: any;
      try {
        updatedOrder = await updateOrderAdmin(order.id, {
          status: newStatus,
          note: `ZR Express: ${stateName}`
        });
      } catch (updateErr: any) {
        if (typeof updateErr?.message === "string" && updateErr.message.startsWith("STOCK_DEPLETED:")) {
          console.warn("[ZR Express Webhook] Stock depleted while transitioning order", order.orderNumber, updateErr.message);
          return successResponse({ received: true, skipped: "stock_depleted" });
        }
        throw updateErr;
      }

      // Send email if order status changed to SHIPPED
      if (newStatus === "SHIPPED") {
        const userEmail = updatedOrder.user?.email || order.user?.email;
        const trackingToUse = updatedOrder.trackingNumber || order.trackingNumber;

        if (userEmail && trackingToUse) {
          const customerName = `${updatedOrder.shippingFirstName ?? ""} ${updatedOrder.shippingLastName ?? ""}`.trim() || updatedOrder.user?.name || "Customer";
          sendOrderShippedEmail(
            userEmail,
            customerName,
            updatedOrder.orderNumber,
            trackingToUse,
            updatedOrder.totalAmount,
            updatedOrder.isInternational,
            updatedOrder.items.map((i: any) => ({
              productTitle: i.productTitle,
              quantity: i.quantity,
              price: i.price,
              size: i.size || null,
              color: i.color || null,
            })),
            updatedOrder.shippingFee,
            updatedOrder.subtotal,
            updatedOrder.discount,
            {
              firstName: updatedOrder.shippingFirstName,
              lastName: updatedOrder.shippingLastName,
              phone: updatedOrder.shippingPhone,
              street: updatedOrder.shippingStreet,
              city: updatedOrder.shippingCity,
              state: updatedOrder.shippingState,
              wilayaCode: updatedOrder.wilayaCode,
              deliveryType: updatedOrder.deliveryType,
            }
          ).catch((err) => console.error("[email/shipped/webhook]", err));
        }
      }
    }

    return successResponse({ received: true });
  } catch (err) {
    console.error("[ZR Express Webhook Error]", err);
    return errorResponse("Webhook processing failed", 500);
  }
}

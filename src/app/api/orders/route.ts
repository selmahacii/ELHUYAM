import { NextRequest } from "next/server";
import { Prisma, DeliveryType } from "@prisma/client";
import { db } from "@/lib/db";
import { checkoutSchema, validatePhoneNumber, cleanPhoneNumber } from "@/lib/validations";
import { successResponse, errorResponse } from "@/lib/api-response";
import { generateOrderNumber } from "@/lib/utils";
import { sendOrderConfirmationEmail } from "@/lib/email";
import { auth } from "@/auth";
import { getShippingCost, getWilayaByCode } from "@/lib/wilayas";
import { getInternationalShippingFeeEUR } from "@/lib/international-shipping";
import { getEurExchangeRate, getInternationalOrdersEnabled, getNationalOrdersEnabled } from "@/lib/settings";
import { isAlgeriaCountry } from "@/lib/countries";
import { rateLimit, getClientIp } from "@/lib/rate-limit";
import { revalidateTag, revalidatePath } from "next/cache";

export async function POST(req: NextRequest) {
  try {
    const ip = getClientIp(req);
    if (!rateLimit(ip, "orders", 10, 60 * 1000)) {
      return errorResponse("Trop de tentatives de commande. Veuillez réessayer plus tard.", 429);
    }

    const session = await auth();
    const body = await req.json();

    // 1. Validate customer billing/shipping details
    const parsed = checkoutSchema.safeParse(body);
    if (!parsed.success) {
      return errorResponse(parsed.error.errors[0].message);
    }

    const {
      firstName, lastName, phone: rawPhone, email, wilayaCode, deliveryType,
      street, city, couponCode, paymentMethod, notes,
      isInternational, country,
    } = parsed.data;

    // Enforce admin regional order availability (cached via unstable_cache — 0 extra Vercel DB/CPU hit)
    const [nationalEnabled, internationalEnabled] = await Promise.all([
      getNationalOrdersEnabled(),
      getInternationalOrdersEnabled(),
    ]);
    if (!nationalEnabled && !internationalEnabled) {
      return errorResponse("Les commandes sont temporairement suspendues. Veuillez réessayer plus tard.", 403);
    }
    if (isInternational && !internationalEnabled) {
      return errorResponse("Les commandes internationales sont temporairement désactivées.", 403);
    }
    if (!isInternational && !nationalEnabled) {
      return errorResponse("Les commandes nationales en Algérie sont temporairement suspendues.", 403);
    }
    if (isInternational && isAlgeriaCountry(country)) {
      return errorResponse(
        !nationalEnabled
          ? "Les commandes nationales en Algérie sont temporairement suspendues."
          : "Veuillez sélectionner la livraison nationale pour commander en Algérie.",
        !nationalEnabled ? 403 : 400
      );
    }
    if (isInternational && !nationalEnabled) {
      const cleaned = cleanPhoneNumber(rawPhone);
      if (/^(\+213|00213|213)/.test(cleaned) || /^0[567]\d{8}$/.test(cleaned)) {
        return errorResponse(
          "Les commandes nationales en Algérie sont temporairement suspendues (numéro +213 non accepté lorsque l'Algérie est désactivée).",
          403
        );
      }
    }

    // Validate and standardize phone number
    const phoneValidation = validatePhoneNumber(rawPhone, isInternational);
    if (!phoneValidation.isValid) {
      return errorResponse(phoneValidation.error || "Numéro de téléphone invalide.", 400);
    }
    const phone = phoneValidation.normalized || cleanPhoneNumber(rawPhone);

    // 2. Identify or Auto-Create Customer Account (satisfies DB foreign key constraint)
    let userId: string;
    let dbUser = null;
    if (session?.user?.id) {
      dbUser = await db.user.findUnique({ where: { id: session.user.id } });
    }

    if (dbUser) {
      userId = dbUser.id;
      if (email && email.trim()) {
        const cleanEmail = email.trim().toLowerCase();
        if (dbUser.email !== cleanEmail) {
          const emailUser = await db.user.findFirst({
            where: { email: { equals: cleanEmail, mode: "insensitive" } },
          });
          if (!emailUser) {
            await db.user.update({
              where: { id: userId },
              data: { email: cleanEmail },
            }).catch(() => null);
          }
        }
      }
    } else {
      const cleanEmail = email && email.trim() ? email.trim().toLowerCase() : null;
      let existingUser = null;

      if (cleanEmail) {
        existingUser = await db.user.findFirst({
          where: { email: { equals: cleanEmail, mode: "insensitive" } },
        });
      }

      if (!existingUser && phone && phone.trim()) {
        existingUser = await db.user.findFirst({
          where: { phone: phone.trim() },
        });
      }

      if (existingUser) {
        userId = existingUser.id;
        
        // 1. Update email if empty or changed
        if (cleanEmail && existingUser.email !== cleanEmail) {
          const emailUser = await db.user.findFirst({
            where: { email: { equals: cleanEmail, mode: "insensitive" } },
          });
          if (!emailUser) {
            await db.user.update({
              where: { id: userId },
              data: { email: cleanEmail },
            }).catch(() => null);
          }
        }

        // 2. Update phone if empty or changed
        if (phone && phone.trim() && existingUser.phone !== phone.trim()) {
          await db.user.update({
            where: { id: userId },
            data: { phone: phone.trim() },
          }).catch(() => null);
        }
      } else {
        // Automatically provision a guest account (passwordless)
        try {
          const guestUser = await db.user.create({
            data: {
              name: `${firstName.trim()} ${lastName.trim()}`,
              phone: phone.trim() || null,
              email: cleanEmail,
              role: "CUSTOMER",
            },
          });
          userId = guestUser.id;
        } catch (createErr) {
          // Fallback in case of race condition or duplicate key
          const fallbackUser = await db.user.findFirst({
            where: cleanEmail
              ? { email: { equals: cleanEmail, mode: "insensitive" } }
              : { phone: phone.trim() },
          });
          if (fallbackUser) {
            userId = fallbackUser.id;
          } else {
            // Provision without email if email collided
            const guestUser = await db.user.create({
              data: {
                name: `${firstName.trim()} ${lastName.trim()}`,
                phone: phone.trim() || null,
                email: null,
                role: "CUSTOMER",
              },
            });
            userId = guestUser.id;
          }
        }
      }
    }

    // 3. Resolve cart items from body (guest cart stored in Zustand) or DB (logged-in fallback)
    let cartItems: {
      productId: string;
      quantity: number;
      variantId?: string | null;
      size?: string | null;
      color?: string | null;
      weight: number;
      product: {
        id: string;
        slug?: string;
        title: string;
        price: number;
        discountPrice: number | null;
        stock: number;
        images: string[];
        weight?: number;
      };
      price: number;
      variantImage?: string | null;
    }[] = [];

    const reqItems = body.items as {
      productId: string;
      quantity: number;
      variantId?: string | null;
      size?: string | null;
      color?: string | null;
    }[];

    if (!reqItems || reqItems.length === 0) {
      // If no items in body, fall back to DB cart for authenticated users
      if (session?.user?.id) {
        const dbItems = await db.cartItem.findMany({
          where: { userId: session.user.id },
          include: { product: true },
        });

        if (dbItems.length > 0) {
          const variantIds = dbItems.map((i: any) => i.variantId).filter(Boolean) as string[];
          const variants = variantIds.length > 0 
            ? await db.productVariant.findMany({ where: { id: { in: variantIds } } })
            : [];

          cartItems = dbItems.map((item: any) => {
            const variant = item.variantId ? variants.find((v: any) => v.id === item.variantId) : null;
            const price = isInternational
              ? (variant?.priceEur ?? item.product.discountPriceEur ?? item.product.priceEur ?? 0)
              : (variant?.price ?? item.product.discountPrice ?? item.product.price);
            const weight = variant?.weight ?? item.product.weight ?? 0.5;
            return {
              productId: item.productId,
              quantity: item.quantity,
              variantId: item.variantId,
              size: item.size,
              color: item.color,
              weight,
              product: {
                id: item.product.id,
                slug: item.product.slug,
                title: item.product.title,
                price: item.product.price,
                discountPrice: item.product.discountPrice,
                stock: variant?.stock ?? item.product.stock,
                images: item.product.images,
                weight: item.product.weight ?? 0.5,
              },
              price,
              variantImage: variant?.image ?? null,
            };
          });
        }
      }
    } else {
      // Securely fetch catalog info for body items
      const productIds = reqItems.map((i: any) => i.productId);
      const products = await db.product.findMany({
        where: { id: { in: productIds } },
        include: { variants: true },
      });

      for (const item of reqItems) {
        const product = products.find((p: any) => p.id === item.productId);
        if (!product) return errorResponse(`Produit non trouvé : ${item.productId}`, 404);

        let price = isInternational 
          ? (product.discountPriceEur ?? product.priceEur ?? 0)
          : (product.discountPrice ?? product.price);
        let stock = product.stock;
        let weight = product.weight ?? 0.5;
        let variantImage: string | null = null;

        if (item.variantId) {
          const variant = product.variants.find((v: any) => v.id === item.variantId);
          if (variant) {
            price = isInternational ? (variant.priceEur ?? price) : (variant.price ?? price);
            stock = variant.stock;
            if (variant.weight) weight = variant.weight;
            variantImage = variant.image ?? null;
          }
        }

        cartItems.push({
          productId: item.productId,
          quantity: item.quantity,
          variantId: item.variantId,
          size: item.size,
          color: item.color,
          weight,
          product: {
            id: product.id,
            slug: product.slug,
            title: product.title,
            price: product.price,
            discountPrice: product.discountPrice,
            stock,
            images: product.images,
            weight: product.weight ?? 0.5,
          },
          price,
          variantImage,
        });
      }
    }

    if (cartItems.length === 0) {
      return errorResponse("Votre panier est vide.", 400);
    }

    // 4. Pre-flight stock validation
    for (const item of cartItems) {
      if (item.product.stock < item.quantity) {
        return errorResponse(`"${item.product.title}" n'est plus disponible en quantité suffisante.`, 400);
      }
    }

    // 5. Shipping fees and Wilaya calculations
    const subtotal = cartItems.reduce((sum: number, item: any) => sum + item.price * item.quantity, 0);
    let shippingFee = 0;
    let wilaya: any;

    if (isInternational) {
      if (!country) return errorResponse("Pays sélectionné invalide.", 400);
      const eurExchangeRate = await getEurExchangeRate();
      const totalWeightKg = cartItems.reduce(
        (sum: number, item: any) => sum + (item.weight || 0.5) * item.quantity,
        0
      );
      shippingFee = getInternationalShippingFeeEUR(country, totalWeightKg, eurExchangeRate);
    } else {
      wilaya = getWilayaByCode(wilayaCode ?? "");
      if (!wilaya) return errorResponse("Wilaya sélectionnée invalide.", 400);
      shippingFee = getShippingCost(wilayaCode ?? "", deliveryType as DeliveryType, subtotal);
    }
    const taxAmount = 0;
    let discount = 0;
    let couponId: string | undefined;

    // 6. Validate promo coupon
    if (couponCode) {
      const coupon = await db.coupon.findUnique({ where: { code: couponCode.toUpperCase() } });
      if (!coupon || !coupon.isActive) return errorResponse("Code coupon invalide.", 400);
      if (coupon.expiresAt && coupon.expiresAt < new Date()) return errorResponse("Ce coupon a expiré.", 400);
      if (coupon.maxUses && coupon.usedCount >= coupon.maxUses) {
        return errorResponse("Ce coupon a atteint sa limite d'utilisation.", 400);
      }
      if (coupon.minPurchase && subtotal < coupon.minPurchase) {
        return errorResponse(`Achat minimum de ${coupon.minPurchase} DZD requis pour ce coupon.`, 400);
      }

      const couponProductIds = (coupon as unknown as { productIds: string[] }).productIds ?? [];
      let eligibleSubtotal = subtotal;
      if (couponProductIds.length > 0) {
        const matchingItems = cartItems.filter((item: any) => couponProductIds.includes(item.productId));
        if (matchingItems.length === 0) {
          return errorResponse("Ce coupon ne s'applique pas aux produits de votre panier.", 400);
        }
        eligibleSubtotal = matchingItems.reduce((sum: number, item: any) => sum + item.price * item.quantity, 0);
      }

      discount = coupon.discountType === "PERCENTAGE"
        ? (eligibleSubtotal * coupon.discountValue) / 100
        : Math.min(coupon.discountValue, eligibleSubtotal);
      couponId = coupon.id;
    }

    const totalAmount = Math.max(0, subtotal + shippingFee + taxAmount - discount);

    // 7. Atomic DB Transaction to secure inventory & checkout
    const order = await db.$transaction(async (tx: Prisma.TransactionClient) => {
      const ord = await tx.order.create({
        data: {
          orderNumber: generateOrderNumber(),
          userId,
          subtotal,
          shippingFee,
          taxAmount,
          discount,
          totalAmount,
          paymentMethod,
          isInternational,
          deliveryType: (deliveryType as DeliveryType) ?? "DOMICILE",
          wilayaCode: wilayaCode ?? null,
          notes: notes ?? null,
          couponId: couponId ?? null,
          couponCode: couponCode ?? null,
          shippingFirstName: firstName,
          shippingLastName: lastName,
          shippingStreet: street ?? null,
          shippingCity: city ?? (wilaya?.name || country),
          shippingState: wilaya?.name ?? null,
          shippingPostalCode: wilayaCode ?? null,
          shippingCountry: isInternational ? (country ?? "International") : "Algérie",
          shippingPhone: phone,
          items: {
            create: cartItems.map((item: any) => ({
              productId: item.productId,
              quantity: item.quantity,
              price: item.price,
              size: item.size ?? null,
              color: item.color ?? null,
              productTitle: item.product.title,
              productImage: item.variantImage ?? item.product.images[0] ?? null,
            })),
          },
          statusHistory: { create: { status: "PENDING", note: "Commande enregistrée" } },
        },
        include: { items: true },
      });

      // Deduct inventory atomically (general or variant-specific)
      for (const item of cartItems) {
        if (item.variantId) {
          const updatedVariant = await tx.productVariant.updateMany({
            where: { id: item.variantId, stock: { gte: item.quantity } },
            data: { stock: { decrement: item.quantity } },
          });
          if (updatedVariant.count === 0) {
            throw new Error(`STOCK_DEPLETED:${item.product.title}`);
          }
          // Also sync aggregate product stock
          await tx.product.updateMany({
            where: { id: item.productId, stock: { gte: item.quantity } },
            data: { stock: { decrement: item.quantity } },
          });
        } else {
          const updated = await tx.product.updateMany({
            where: { id: item.productId, stock: { gte: item.quantity } },
            data: { stock: { decrement: item.quantity } },
          });
          if (updated.count === 0) {
            throw new Error(`STOCK_DEPLETED:${item.product.title}`);
          }
        }
      }

      // Re-verify coupon limit to prevent concurrency bypass
      if (couponId) {
        const freshCoupon = await tx.coupon.findUnique({
          where: { id: couponId },
          select: { maxUses: true, usedCount: true },
        });
        if (freshCoupon?.maxUses && freshCoupon.usedCount >= freshCoupon.maxUses) {
          throw new Error("COUPON_EXHAUSTED");
        }
        await tx.coupon.update({
          where: { id: couponId },
          data: { usedCount: { increment: 1 } },
        });
      }

      // Clear user database cart if logged in
      if (session?.user?.id) {
        await tx.cartItem.deleteMany({ where: { userId: session.user.id } });
      }

      return ord;
    }, {
      isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
    });

    // 8. Order notification email
    const customer = await db.user.findUnique({
      where: { id: userId },
      select: { name: true, email: true },
    });
    if (customer?.email) {
      const customerName = `${order.shippingFirstName ?? ""} ${order.shippingLastName ?? ""}`.trim() || customer.name || "Client";
      sendOrderConfirmationEmail(
        customer.email,
        customerName,
        order.orderNumber,
        order.totalAmount,
        order.isInternational,
        order.items.map((i: any) => ({
          productTitle: i.productTitle,
          quantity: i.quantity,
          price: i.price,
          size: i.size || null,
          color: i.color || null,
        })),
        order.shippingFee,
        order.subtotal,
        order.discount,
        {
          firstName: order.shippingFirstName,
          lastName: order.shippingLastName,
          phone: order.shippingPhone,
          street: order.shippingStreet,
          city: order.shippingCity,
          state: order.shippingState,
          wilayaCode: order.wilayaCode,
          deliveryType: order.deliveryType,
        },
        order.createdAt
      ).catch((err) => console.error("[email/orders/POST]", err));
    }

    // Revalidate purchased product pages immediately; only purge global catalog/ISR when stock hits 0
    try {
      const anyDepleted = cartItems.some((item) => item.product.stock - item.quantity <= 0);
      if (anyDepleted) {
        revalidateTag("products", "default");
        revalidatePath("/", "page");
        revalidatePath("/shop", "page");
      }
      for (const item of cartItems) {
        if (item.product?.slug) {
          revalidatePath(`/shop/${item.product.slug}`, "page");
        }
      }
    } catch (e) {
      console.warn("[orders/POST] Revalidation notice:", e);
    }

    const response = successResponse(order, 201);
    response.cookies.set("last_placed_order", order.orderNumber, { maxAge: 60 * 60 * 24, path: "/" });
    return response;
  } catch (err) {
    const msg = err instanceof Error ? err.message : "";
    if (msg.startsWith("STOCK_DEPLETED:")) {
      return errorResponse(`Rupture de stock: "${msg.replace("STOCK_DEPLETED:", "")}"`, 409);
    }
    if (msg === "COUPON_EXHAUSTED") {
      return errorResponse("Ce coupon vient d'atteindre sa limite d'utilisation.", 409);
    }
    console.error("[orders/POST]", err);
    return errorResponse("Échec de la commande. Veuillez réessayer.", 500);
  }
}

export async function GET(req: NextRequest) {
  try {
    const session = await auth();
    if (!session?.user?.id) {
      return errorResponse("Unauthorized", 401);
    }

    const url = new URL(req.url);
    const limit = Number(url.searchParams.get("limit") ?? "10");

    const orders = await db.order.findMany({
      where: { userId: session.user.id },
      orderBy: { createdAt: "desc" },
      take: limit,
      include: {
        items: {
          select: {
            quantity: true,
          },
        },
      },
    });

    return successResponse(orders);
  } catch (error) {
    console.error("[orders/GET]", error);
    return errorResponse("Failed to fetch orders.", 500);
  }
}

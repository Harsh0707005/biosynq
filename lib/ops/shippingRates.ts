/**
 * Ops helpers: resolve order inputs and fetch estimated shipping charges
 * from RapidShyp / NimbusPost rate APIs for display on the Ops page.
 */

import { prisma } from '@/lib/prisma/db';
import { getLatestThyrocareAddress } from '@/lib/ops/thyrocareAddress';
import {
  SUGGESTED_PACKAGE as RAPIDSHYP_PACKAGE,
  extractPincode as extractRapidShypPincode,
  fetchRapidShypRates,
  type RapidShypRateQuote,
} from '@/lib/shipping/rapidshyp';
import {
  SUGGESTED_PACKAGE as NIMBUS_PACKAGE,
  extractPincode as extractNimbusPincode,
  fetchNimbusPostRates,
  listNimbusPostWarehouses,
  pincodeFromWarehouseAddress,
  type NimbusPostRateQuote,
} from '@/lib/shipping/nimbuspost';

export interface ShippingChargeDisplay {
  available: boolean;
  /** Estimated seller shipping charge in INR (cheapest serviceable courier). */
  chargeInr: number | null;
  courierName: string | null;
  courierCount: number;
  pickupPincode: string | null;
  deliveryPincode: string | null;
  /** Package assumptions used for the quote. */
  package: {
    weightGrams: number;
    lengthCm: number;
    breadthCm: number;
    heightCm: number;
  };
  /** Human reason when unavailable — safe to show in UI. */
  unavailableReason: string | null;
}

async function resolveDeliveryPincode(order: {
  shippingPincode: string | null;
  shippingAddress: string | null;
  userId: string;
}): Promise<string | null> {
  if (order.shippingPincode && /^\d{6}$/.test(order.shippingPincode)) {
    return order.shippingPincode;
  }
  const fromAddress =
    extractRapidShypPincode(order.shippingAddress) || extractNimbusPincode(order.shippingAddress);
  if (fromAddress) return fromAddress;
  const thyrocare = await getLatestThyrocareAddress(order.userId);
  return thyrocare?.pincode ?? null;
}

function emptyCharge(
  partial: Partial<ShippingChargeDisplay> & { unavailableReason: string },
): ShippingChargeDisplay {
  return {
    available: false,
    chargeInr: null,
    courierName: null,
    courierCount: 0,
    pickupPincode: partial.pickupPincode ?? null,
    deliveryPincode: partial.deliveryPincode ?? null,
    package: partial.package ?? {
      weightGrams: RAPIDSHYP_PACKAGE.packageWeight,
      lengthCm: RAPIDSHYP_PACKAGE.packageLength,
      breadthCm: RAPIDSHYP_PACKAGE.packageBreadth,
      heightCm: RAPIDSHYP_PACKAGE.packageHeight,
    },
    unavailableReason: partial.unavailableReason,
  };
}

async function loadOrderBasics(orderId: string) {
  return prisma.order.findUnique({
    where: { id: orderId },
    select: {
      id: true,
      amount: true,
      userId: true,
      shippingPincode: true,
      shippingAddress: true,
    },
  });
}

function fromRapidShypQuote(q: RapidShypRateQuote): Pick<ShippingChargeDisplay, 'chargeInr' | 'courierName'> {
  return { chargeInr: q.totalFreightInr, courierName: q.courierName };
}

function fromNimbusQuote(q: NimbusPostRateQuote): Pick<ShippingChargeDisplay, 'chargeInr' | 'courierName'> {
  return { chargeInr: q.totalInr, courierName: q.courierName };
}

/** Estimated RapidShyp shipping charge for an ops order (cheapest serviceable courier). */
export async function getRapidShypShippingCharge(orderId: string): Promise<ShippingChargeDisplay> {
  const pkg = {
    weightGrams: RAPIDSHYP_PACKAGE.packageWeight,
    lengthCm: RAPIDSHYP_PACKAGE.packageLength,
    breadthCm: RAPIDSHYP_PACKAGE.packageBreadth,
    heightCm: RAPIDSHYP_PACKAGE.packageHeight,
  };

  const order = await loadOrderBasics(orderId);
  if (!order) return emptyCharge({ package: pkg, unavailableReason: 'Order not found' });

  const deliveryPincode = await resolveDeliveryPincode(order);
  if (!deliveryPincode) {
    return emptyCharge({
      package: pkg,
      unavailableReason: 'Delivery pincode missing — add one in the shipping address fields.',
    });
  }

  const pickupSettings = await prisma.rapidShypPickupSettings.findUnique({ where: { id: 'singleton' } });
  const pickupPincode = pickupSettings?.pincode && /^\d{6}$/.test(pickupSettings.pincode)
    ? pickupSettings.pincode
    : null;
  if (!pickupPincode) {
    return emptyCharge({
      package: pkg,
      deliveryPincode,
      unavailableReason: 'Pickup pincode missing — configure pickup location in Admin → Settings.',
    });
  }

  const rates = await fetchRapidShypRates({
    pickupPincode,
    deliveryPincode,
    totalOrderValue: order.amount,
    weightKg: pkg.weightGrams / 1000,
    cod: false,
  });

  if (!rates.ok || !rates.cheapest) {
    return emptyCharge({
      package: pkg,
      pickupPincode,
      deliveryPincode,
      unavailableReason: rates.error || 'Shipping charge unavailable',
    });
  }

  const { chargeInr, courierName } = fromRapidShypQuote(rates.cheapest);
  return {
    available: true,
    chargeInr,
    courierName,
    courierCount: rates.quotes.length,
    pickupPincode,
    deliveryPincode,
    package: pkg,
    unavailableReason: null,
  };
}

/**
 * Resolves NimbusPost warehouse pickup pincode: selected warehouse address first,
 * then RapidShyp pickup settings (same physical origin in practice).
 */
async function resolveNimbusPickupPincode(warehouseId: string | null | undefined): Promise<string | null> {
  if (warehouseId) {
    try {
      const warehouses = await listNimbusPostWarehouses();
      const match = warehouses.find((w) => w.warehouseId === warehouseId);
      const fromWarehouse = pincodeFromWarehouseAddress(match?.address ?? null);
      if (fromWarehouse) return fromWarehouse;
    } catch {
      // Fall through to RapidShyp pickup pincode.
    }
  }

  const pickupSettings = await prisma.rapidShypPickupSettings.findUnique({
    where: { id: 'singleton' },
    select: { pincode: true },
  });
  if (pickupSettings?.pincode && /^\d{6}$/.test(pickupSettings.pincode)) {
    return pickupSettings.pincode;
  }
  return null;
}

/** Estimated NimbusPost shipping charge for an ops order (cheapest serviceable courier). */
export async function getNimbusPostShippingCharge(orderId: string): Promise<ShippingChargeDisplay> {
  const pkg = {
    weightGrams: NIMBUS_PACKAGE.packageWeight,
    lengthCm: NIMBUS_PACKAGE.packageLength,
    breadthCm: NIMBUS_PACKAGE.packageBreadth,
    heightCm: NIMBUS_PACKAGE.packageHeight,
  };

  const order = await loadOrderBasics(orderId);
  if (!order) return emptyCharge({ package: pkg, unavailableReason: 'Order not found' });

  const deliveryPincode = await resolveDeliveryPincode(order);
  if (!deliveryPincode) {
    return emptyCharge({
      package: pkg,
      unavailableReason: 'Delivery pincode missing — add one in the shipping address fields.',
    });
  }

  const warehouseSettings = await prisma.nimbusPostWarehouseSettings.findUnique({
    where: { id: 'singleton' },
  });
  const pickupPincode = await resolveNimbusPickupPincode(warehouseSettings?.warehouseId);
  if (!pickupPincode) {
    return emptyCharge({
      package: pkg,
      deliveryPincode,
      unavailableReason:
        'Pickup pincode missing — select a NimbusPost warehouse (with address) or configure RapidShyp pickup pincode in Settings.',
    });
  }

  const rates = await fetchNimbusPostRates({
    pickupPincode,
    deliveryPincode,
    paymentMode: 'prepaid',
    packageWeightGrams: pkg.weightGrams,
    packageLengthCm: pkg.lengthCm,
    packageWidthCm: pkg.breadthCm,
    packageHeightCm: pkg.heightCm,
    orderValueInr: order.amount,
  });

  if (!rates.ok || !rates.cheapest) {
    return emptyCharge({
      package: pkg,
      pickupPincode,
      deliveryPincode,
      unavailableReason: rates.error || 'Shipping charge unavailable',
    });
  }

  const { chargeInr, courierName } = fromNimbusQuote(rates.cheapest);
  return {
    available: true,
    chargeInr,
    courierName,
    courierCount: rates.quotes.length,
    pickupPincode,
    deliveryPincode,
    package: pkg,
    unavailableReason: null,
  };
}

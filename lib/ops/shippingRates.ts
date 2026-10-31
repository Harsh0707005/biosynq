/**
 * Ops helpers: resolve order inputs and fetch estimated shipping charges
 * from RapidShyp / NimbusPost rate APIs for display on the Ops page.
 */

import { prisma } from '@/lib/prisma/db';
import { getLatestThyrocareAddress } from '@/lib/ops/thyrocareAddress';
import {
  SUGGESTED_PACKAGE as RAPIDSHYP_PACKAGE,
  chargeableWeightKg,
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
import {
  SUGGESTED_PACKAGE as SHIPROCKET_PACKAGE,
  fetchShiprocketRates,
} from '@/lib/shipping/shiprocket';

/** One serviceable courier option for the Ops courier selector. */
export interface ShippingCourierOption {
  /** Provider pin id: RapidShyp `courier_code` or NimbusPost `courierId`. */
  id: string;
  courierName: string | null;
  parentCourierName?: string | null;
  courierCode?: string | null;
  chargeInr: number;
  edd?: string | null;
  tatDays?: number | null;
  freightMode?: string | null;
}

export interface ShippingChargeDisplay {
  available: boolean;
  /** Estimated seller shipping charge in INR (cheapest serviceable courier). */
  chargeInr: number | null;
  courierName: string | null;
  courierCount: number;
  /** Cheapest option id (same as quotes[0].id when available). */
  cheapestId: string | null;
  /** All serviceable couriers sorted cheapest-first. */
  quotes: ShippingCourierOption[];
  pickupPincode: string | null;
  deliveryPincode: string | null;
  /** Package assumptions used for the quote. */
  package: {
    weightGrams: number;
    lengthCm: number;
    breadthCm: number;
    heightCm: number;
    /** What the courier bills on: max(actual, volumetric). Null for providers given real dimensions. */
    chargeableWeightKg?: number | null;
  };
  /** Human reason when unavailable — safe to show in UI. */
  unavailableReason: string | null;
}

export interface ShippingRatesPackageOverride {
  packageWeight?: number;
  packageLength?: number;
  packageBreadth?: number;
  packageHeight?: number;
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
    cheapestId: null,
    quotes: [],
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

function resolvePackage(
  defaults: { packageWeight: number; packageLength: number; packageBreadth: number; packageHeight: number },
  override?: ShippingRatesPackageOverride,
) {
  const weightGrams = override?.packageWeight && override.packageWeight > 0
    ? override.packageWeight
    : defaults.packageWeight;
  const lengthCm = override?.packageLength && override.packageLength > 0
    ? override.packageLength
    : defaults.packageLength;
  const breadthCm = override?.packageBreadth && override.packageBreadth > 0
    ? override.packageBreadth
    : defaults.packageBreadth;
  const heightCm = override?.packageHeight && override.packageHeight > 0
    ? override.packageHeight
    : defaults.packageHeight;
  return { weightGrams, lengthCm, breadthCm, heightCm };
}

function fromRapidShypQuote(q: RapidShypRateQuote): ShippingCourierOption | null {
  const id = q.courierCode?.trim();
  if (!id) return null;
  return {
    id,
    courierName: q.courierName,
    parentCourierName: q.parentCourierName,
    courierCode: q.courierCode,
    chargeInr: q.totalFreightInr,
    edd: q.edd,
    freightMode: q.freightMode,
  };
}

function fromNimbusQuote(q: NimbusPostRateQuote): ShippingCourierOption | null {
  const id = q.courierId?.trim();
  if (!id) return null;
  return {
    id,
    courierName: q.courierName,
    courierCode: q.courierCode,
    chargeInr: q.totalInr,
    tatDays: q.tatDays,
  };
}

/** Estimated RapidShyp shipping charge for an ops order (cheapest serviceable courier). */
export async function getRapidShypShippingCharge(
  orderId: string,
  packageOverride?: ShippingRatesPackageOverride,
): Promise<ShippingChargeDisplay> {
  const dims = resolvePackage(RAPIDSHYP_PACKAGE, packageOverride);
  // This API takes a weight and no dimensions, so the volumetric weight has to be folded in
  // here or the quote is for a lighter slab than the courier will actually bill.
  const billedKg = chargeableWeightKg({
    packageWeight: dims.weightGrams,
    packageLength: dims.lengthCm,
    packageBreadth: dims.breadthCm,
    packageHeight: dims.heightCm,
  });
  const pkg = {
    weightGrams: dims.weightGrams,
    lengthCm: dims.lengthCm,
    breadthCm: dims.breadthCm,
    heightCm: dims.heightCm,
    chargeableWeightKg: billedKg,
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
    weightKg: billedKg,
    cod: false,
  });

  const quotes = rates.quotes
    .map(fromRapidShypQuote)
    .filter((q): q is ShippingCourierOption => q != null);

  if (!rates.ok || quotes.length === 0) {
    return emptyCharge({
      package: pkg,
      pickupPincode,
      deliveryPincode,
      unavailableReason: rates.error || 'Shipping charge unavailable',
    });
  }

  const cheapest = quotes[0];
  return {
    available: true,
    chargeInr: cheapest.chargeInr,
    courierName: cheapest.courierName,
    courierCount: quotes.length,
    cheapestId: cheapest.id,
    quotes,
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
/** Shiprocket quotes freight in rupees already, so there is no paise conversion here. */
function fromShiprocketQuote(quote: {
  courierId: string;
  courierName: string;
  totalFreightInr: number;
  etd: string;
  estimatedDeliveryDays: string;
}): ShippingCourierOption | null {
  if (!quote.courierId) return null;
  const tatDays = Number(quote.estimatedDeliveryDays);
  return {
    id: quote.courierId,
    courierName: quote.courierName,
    chargeInr: quote.totalFreightInr,
    edd: quote.etd || undefined,
    tatDays: Number.isFinite(tatDays) ? tatDays : undefined,
  };
}

export async function getShiprocketShippingCharge(
  orderId: string,
  packageOverride?: ShippingRatesPackageOverride,
): Promise<ShippingChargeDisplay> {
  const dims = resolvePackage(SHIPROCKET_PACKAGE, packageOverride);
  // This API takes a weight and no dimensions, so the volumetric weight has to be folded in
  // here or the quote is for a lighter slab than the courier will actually bill.
  const billedKg = chargeableWeightKg({
    packageWeight: dims.weightGrams,
    packageLength: dims.lengthCm,
    packageBreadth: dims.breadthCm,
    packageHeight: dims.heightCm,
  });
  const pkg = {
    weightGrams: dims.weightGrams,
    lengthCm: dims.lengthCm,
    breadthCm: dims.breadthCm,
    heightCm: dims.heightCm,
    chargeableWeightKg: billedKg,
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

  const settings = await prisma.shiprocketPickupSettings.findUnique({ where: { id: 'singleton' } });
  const pickupPincode = settings?.pincode?.trim() || null;
  if (!pickupPincode) {
    return emptyCharge({
      package: pkg,
      deliveryPincode,
      unavailableReason:
        'Pickup pincode missing — choose a Shiprocket pickup location in Admin → Settings.',
    });
  }

  const rates = await fetchShiprocketRates({
    pickupPincode,
    deliveryPincode,
    weightKg: billedKg,
    declaredValue: order.amount,
  });

  const quotes = rates.quotes
    .map(fromShiprocketQuote)
    .filter((q): q is ShippingCourierOption => q != null);

  if (!rates.ok || quotes.length === 0) {
    return emptyCharge({
      package: pkg,
      pickupPincode,
      deliveryPincode,
      unavailableReason: rates.error || 'Shipping charge unavailable',
    });
  }

  const cheapest = quotes[0];
  return {
    available: true,
    chargeInr: cheapest.chargeInr,
    courierName: cheapest.courierName,
    courierCount: quotes.length,
    cheapestId: cheapest.id,
    quotes,
    pickupPincode,
    deliveryPincode,
    package: pkg,
    unavailableReason: null,
  };
}

export async function getNimbusPostShippingCharge(
  orderId: string,
  packageOverride?: ShippingRatesPackageOverride,
): Promise<ShippingChargeDisplay> {
  const dims = resolvePackage(NIMBUS_PACKAGE, packageOverride);
  // NimbusPost receives the real dimensions below and applies volumetric weight itself.
  const pkg = {
    weightGrams: dims.weightGrams,
    lengthCm: dims.lengthCm,
    breadthCm: dims.breadthCm,
    heightCm: dims.heightCm,
    chargeableWeightKg: null,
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

  const quotes = rates.quotes
    .map(fromNimbusQuote)
    .filter((q): q is ShippingCourierOption => q != null);

  if (!rates.ok || quotes.length === 0) {
    return emptyCharge({
      package: pkg,
      pickupPincode,
      deliveryPincode,
      unavailableReason: rates.error || 'Shipping charge unavailable',
    });
  }

  const cheapest = quotes[0];
  return {
    available: true,
    chargeInr: cheapest.chargeInr,
    courierName: cheapest.courierName,
    courierCount: quotes.length,
    cheapestId: cheapest.id,
    quotes,
    pickupPincode,
    deliveryPincode,
    package: pkg,
    unavailableReason: null,
  };
}

-- AlterTable
ALTER TABLE "Order" ADD COLUMN     "rapidshypBookingError" TEXT,
ADD COLUMN     "rapidshypOrderId" TEXT,
ADD COLUMN     "rapidshypShipment" JSONB,
ADD COLUMN     "shippingPincode" TEXT;

-- Tax on orders (decision D95). Existing orders keep zero tax through the default values.

-- AlterTable
ALTER TABLE "SalesOrder" ADD COLUMN     "taxAmount" DECIMAL(20,2) NOT NULL DEFAULT 0,
ADD COLUMN     "taxRatePercent" DECIMAL(5,2) NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "PurchaseOrder" ADD COLUMN     "taxAmount" DECIMAL(20,2) NOT NULL DEFAULT 0,
ADD COLUMN     "taxRatePercent" DECIMAL(5,2) NOT NULL DEFAULT 0;

-- US-19.2: the database refuses a negative stock even if a code path forgets the conditional decrement.
-- Hand-written: Prisma has no syntax for CHECK constraints.
ALTER TABLE "ProductVariant" ADD CONSTRAINT "ProductVariant_stock_nonnegative" CHECK ("stock" >= 0);

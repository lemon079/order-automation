-- Add financial fields to orders table
ALTER TABLE orders
ADD COLUMN IF NOT EXISTS delivery_fee numeric DEFAULT 0 NOT NULL,
ADD COLUMN IF NOT EXISTS total_amount numeric DEFAULT 0 NOT NULL;

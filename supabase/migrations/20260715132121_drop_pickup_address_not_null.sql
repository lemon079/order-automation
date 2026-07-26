-- Drop NOT NULL constraint on pickup_address
ALTER TABLE orders ALTER COLUMN pickup_address DROP NOT NULL;

-- Drop customer_email from orders table
ALTER TABLE orders
DROP COLUMN IF EXISTS customer_email;

-- Grant USAGE and SELECT on the sequence to necessary roles
GRANT USAGE, SELECT ON SEQUENCE orders_order_number_seq TO anon, authenticated, service_role;

import pg from 'pg';
import path from 'path';
import dotenv from 'dotenv';

dotenv.config({ path: path.resolve(process.cwd(), '.env.local') });

const { Client } = pg;

async function clearOrders() {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    console.error('❌ DATABASE_URL missing from .env.local');
    process.exit(1);
  }

  const client = new Client({
    connectionString,
    ssl: { rejectUnauthorized: false }
  });

  const businessId = 'f09d3a84-9aa9-47c1-bc5f-b1abaf86a1c4';

  try {
    await client.connect();
    console.log('🔌 Connected to database');

    // Count existing orders
    const countRes = await client.query('SELECT count(*) FROM public.orders WHERE business_id = $1', [businessId]);
    console.log(`📊 Found ${countRes.rows[0].count} orders for business ${businessId}`);

    const totalCountRes = await client.query('SELECT count(*) FROM public.orders');
    console.log(`📊 Total orders across all businesses: ${totalCountRes.rows[0].count}`);

    // Delete dependent tables first to avoid FK constraint issues
    console.log('🧹 Clearing order_offers...');
    await client.query('DELETE FROM public.order_offers WHERE order_id IN (SELECT id FROM public.orders WHERE business_id = $1)', [businessId]);

    console.log('🧹 Clearing order_items...');
    await client.query('DELETE FROM public.order_items WHERE order_id IN (SELECT id FROM public.orders WHERE business_id = $1)', [businessId]);

    console.log('🧹 Clearing order_assignments (if table exists)...');
    try {
      await client.query('DELETE FROM public.order_assignments WHERE order_id IN (SELECT id FROM public.orders WHERE business_id = $1)', [businessId]);
    } catch (e) {
      // Table might not exist or be structured differently
    }

    console.log('🧹 Clearing orders table for business...');
    const deleteOrdersRes = await client.query('DELETE FROM public.orders WHERE business_id = $1', [businessId]);
    console.log(`✅ Deleted ${deleteOrdersRes.rowCount} orders from orders table.`);

    console.log('🧹 Clearing order_drafts table for business...');
    const deleteDraftsRes = await client.query('DELETE FROM public.order_drafts WHERE business_id = $1', [businessId]);
    console.log(`✅ Deleted ${deleteDraftsRes.rowCount} drafts from order_drafts table.`);

    // Reset active_order_count for drivers of this business
    console.log('🔄 Resetting driver active_order_count to 0...');
    await client.query('UPDATE public.drivers SET active_order_count = 0 WHERE business_id = $1', [businessId]);

    console.log('🎉 Clean-up complete! Orders table and kanban board are now clean.');
  } catch (err) {
    console.error('❌ Error during clean-up:', err);
  } finally {
    await client.end();
  }
}

clearOrders();

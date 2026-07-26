import { createClient } from '@supabase/supabase-js';
import * as dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';

// Load .env.local
const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, '.env.local') });

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL;
const supabaseKey = process.env.SUPABASE_SERVICE_KEY;

if (!supabaseUrl || !supabaseKey) {
  console.error("Missing Supabase credentials in .env.local");
  process.exit(1);
}

const supabase = createClient(supabaseUrl, supabaseKey);

async function deleteAllOrders(orgId) {
  console.log(`Deleting all orders and drafts for org: ${orgId}...`);
  
  const { error: draftsError } = await supabase
    .from('order_drafts')
    .delete()
    .eq('business_id', orgId);
    
  if (draftsError) console.error("Error deleting drafts:", draftsError.message);
  else console.log("Deleted drafts.");

  const { error: ordersError } = await supabase
    .from('orders')
    .delete()
    .eq('business_id', orgId);
    
  if (ordersError) console.error("Error deleting orders:", ordersError.message);
  else console.log("Deleted orders.");
}

async function createManualOrders(orgId, count = 5) {
  console.log(`Creating ${count} manual orders for org: ${orgId}...`);
  
  const statuses = ['pending', 'confirmed', 'assigned', 'picked_up', 'in_transit', 'delivered', 'cancelled'];
  
  for (let i = 0; i < count; i++) {
    const status = statuses[i % statuses.length];
    
    const { error } = await supabase
      .from('orders')
      .insert({
        business_id: orgId,
        customer_name: `Manual Customer ${i + 1}`,
        customer_phone: `+92300000000${i}`,
        dropoff_address: `House ${i + 1}, Street ${i + 1}, Test City`,
        status: status,
        items: [{ name: `Test Item ${i + 1}`, quantity: 2, price: 50 }],
        total_amount: 100,
        delivery_fee: 10,
        payment_method: 'cod',
        payment_status: 'unpaid',
      });
      
    if (error) {
      console.error(`Error creating order ${i}:`, error.message);
    } else {
      console.log(`Created order ${i + 1} with status: ${status}`);
    }
  }
}

async function createDraftOrders(orgId, count = 3) {
  console.log(`Creating ${count} draft orders for org: ${orgId}...`);
  
  for (let i = 0; i < count; i++) {
    const { error } = await supabase
      .from('order_drafts')
      .insert({
        business_id: orgId,
        customer_name: `Draft Customer ${i + 1}`,
        customer_phone: `+92300000000${i}`,
        dropoff_address: `Apt ${i + 1}, Draft Road, Draft City`,
        items: [{ name: `Draft Item ${i + 1}`, quantity: 1, price: 150 }],
        status: 'pending',
        confidence_score: 0.95
      });
      
    if (error) {
      console.error(`Error creating draft ${i}:`, error.message);
    } else {
      console.log(`Created draft ${i + 1}`);
    }
  }
}

async function main() {
  const args = process.argv.slice(2);
  const command = args[0];
  const orgId = args[1];
  const count = args[2] ? parseInt(args[2]) : undefined;
  
  if (!command || !orgId) {
    console.log(`
Usage: node manage-orders.mjs <command> <orgId> [count]

Commands:
  delete-all     - Deletes all orders and drafts for the org
  create-manual  - Creates sample orders (default 5)
  create-drafts  - Creates sample draft orders (default 3)
    `);
    process.exit(1);
  }

  if (command === 'delete-all') {
    await deleteAllOrders(orgId);
  } else if (command === 'create-manual') {
    await createManualOrders(orgId, count);
  } else if (command === 'create-drafts') {
    await createDraftOrders(orgId, count);
  } else {
    console.error("Unknown command:", command);
  }
}

main().catch(console.error);

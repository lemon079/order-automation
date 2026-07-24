import { createClient } from '@supabase/supabase-js';
import dotenv from 'dotenv';
import path from 'path';

dotenv.config({ path: path.resolve(process.cwd(), '.env.local') });

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const supabaseServiceKey = process.env.SUPABASE_SERVICE_KEY;

if (!supabaseUrl || !supabaseServiceKey) {
    console.error("❌ Missing required environment variables in .env.local");
    process.exit(1);
}

const supabase = createClient(supabaseUrl, supabaseServiceKey);

async function runDriverActiveCountTest() {
    console.log("=======================================================");
    console.log("🚀 Starting Driver Active Order Count Trigger Test Flow\n");

    // 1. Get a driver
    const { data: driver } = await supabase.from('drivers').select('*').eq('is_active', true).limit(1).single();
    if (!driver) {
        console.error("❌ No active drivers found.");
        return;
    }

    const initialCount = driver.active_order_count || 0;
    console.log(`✅ Found Driver: ${driver.name} (Current active orders: ${initialCount})`);

    // 2. Create an order and assign it
    console.log("📦 Creating and assigning a new order to the driver...");
    const { data: order } = await supabase.from('orders').insert({
        business_id: driver.business_id,
        customer_name: 'Trigger Tester',
        customer_phone: '+923000000000',
        dropoff_address: '111 Trigger St',
        status: 'assigned',
        assigned_driver_id: driver.id,
        total_amount: 1000
    }).select('id').single();

    // 3. Verify count incremented
    const { data: driverAfterAssign } = await supabase.from('drivers').select('active_order_count').eq('id', driver.id).single();
    console.log(`🔍 Driver active order count after assignment: ${driverAfterAssign.active_order_count} (Expected: ${initialCount + 1})`);

    if (driverAfterAssign.active_order_count !== initialCount + 1) {
        console.error("❌ FAILED! active_order_count did not increment.");
        return;
    }

    // 4. Update order to delivered
    console.log("🚚 Marking order as delivered...");
    await supabase.from('orders').update({ status: 'delivered' }).eq('id', order.id);

    // 5. Verify count decremented
    const { data: driverAfterDeliver } = await supabase.from('drivers').select('active_order_count').eq('id', driver.id).single();
    console.log(`🔍 Driver active order count after delivery: ${driverAfterDeliver.active_order_count} (Expected: ${initialCount})`);

    if (driverAfterDeliver.active_order_count === initialCount) {
        console.log("🎉 SUCCESS! Driver active_order_count trigger works perfectly.");
    } else {
        console.error("❌ FAILED! active_order_count did not decrement.");
    }
}

runDriverActiveCountTest();

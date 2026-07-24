import { createClient } from '@supabase/supabase-js';
import dotenv from 'dotenv';
import path from 'path';

dotenv.config({ path: path.resolve(process.cwd(), '.env.local') });

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const supabaseServiceKey = process.env.SUPABASE_SERVICE_KEY;

const supabase = createClient(supabaseUrl, supabaseServiceKey);

async function run() {
    console.log("=======================================================");
    console.log("🚀 Starting Status Consistencies Test Suite");
    console.log("=======================================================\n");

    // Get an active driver
    const { data: driver } = await supabase.from('drivers').select('*').eq('is_active', true).limit(1).single();
    if (!driver) {
        console.error("❌ No active drivers found.");
        return;
    }

    console.log(`✅ Found Driver: ${driver.name} (Initial Active Order Count: ${driver.active_order_count})`);

    // Create a mock order
    const { data: order } = await supabase.from('orders').insert({
        business_id: driver.business_id, 
        customer_name: 'Test Customer', 
        customer_phone: '+923000000000', 
        dropoff_address: '111 St',
        status: 'pending', 
        total_amount: 1000
    }).select('id').single();

    console.log(`📦 Created Pending Order: ${order.id}`);

    // ---------------------------------------------------------
    // TEST 1: Driver active_order_count increment on assignment
    // ---------------------------------------------------------
    await supabase.from('orders').update({
        status: 'assigned',
        assigned_driver_id: driver.id
    }).eq('id', order.id);

    const { data: d1 } = await supabase.from('drivers').select('active_order_count').eq('id', driver.id).single();
    console.log(`\nTest 1 (Assignment):`);
    console.log(`Expected Count: ${driver.active_order_count + 1}`);
    console.log(`Actual Count: ${d1.active_order_count}`);
    if (d1.active_order_count === driver.active_order_count + 1) console.log("✅ PASSED");
    else console.error("❌ FAILED");

    // ---------------------------------------------------------
    // TEST 2: report_problem triggers unassignment and decrements count
    // ---------------------------------------------------------
    // Simulate the exact API mutation for report_problem
    await supabase.from('orders').update({
        status: 'pending',
        assigned_driver_id: null,
        internal_notes: '[Simulated Report Problem]'
    }).eq('id', order.id);

    const { data: d2 } = await supabase.from('drivers').select('active_order_count').eq('id', driver.id).single();
    console.log(`\nTest 2 (Report Problem Count Decrement):`);
    console.log(`Expected Count: ${driver.active_order_count}`);
    console.log(`Actual Count: ${d2.active_order_count}`);
    if (d2.active_order_count === driver.active_order_count) console.log("✅ PASSED");
    else console.error("❌ FAILED");

    // ---------------------------------------------------------
    // TEST 3: Re-dispatch (offer_next_driver) cascade execution
    // ---------------------------------------------------------
    console.log(`\nTest 3 (Re-dispatch Cascade):`);
    console.log(`Simulating API call to offer_next_driver...`);
    await supabase.rpc('offer_next_driver', { p_order_id: order.id });

    // Check if an offer was created
    const { data: offers } = await supabase.from('order_offers').select('*').eq('order_id', order.id);
    if (offers && offers.length > 0) {
        console.log(`✅ PASSED: Generated ${offers.length} new offer(s) for the unassigned order.`);
    } else {
        console.error(`❌ FAILED: No offers generated. (This might be normal if there are no other active drivers).`);
    }

    console.log("\n✅ All Tests Complete!");
}

run();

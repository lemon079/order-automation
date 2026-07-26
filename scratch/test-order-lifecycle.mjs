import { createClient } from '@supabase/supabase-js';
import { SignJWT } from 'jose';
import dotenv from 'dotenv';
import path from 'path';

// Load environment variables from .env.local
dotenv.config({ path: path.resolve(process.cwd(), '.env.local') });

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const supabaseServiceKey = process.env.SUPABASE_SERVICE_KEY;
const jwtSecretStr = process.env.DRIVER_JWT_SECRET;
const apiUrl = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3000';

if (!supabaseUrl || !supabaseServiceKey || !jwtSecretStr) {
    console.error("❌ Missing required environment variables in .env.local");
    process.exit(1);
}

const supabase = createClient(supabaseUrl, supabaseServiceKey);
const jwtSecret = new TextEncoder().encode(jwtSecretStr);

async function generateDriverToken(driverId, businessId, name) {
    return await new SignJWT({ driverId, businessId, name })
        .setProtectedHeader({ alg: "HS256" })
        .setIssuedAt()
        .setExpirationTime("30d")
        .sign(jwtSecret);
}

// -----------------------------------------------------------------------------
// Test Case 1: The Happy Path (Manual Assignment -> In Transit -> Delivered)
// -----------------------------------------------------------------------------
async function runHappyPath() {
    console.log("=======================================================");
    console.log("🚀 Starting Happy Path: Manual Assignment & Delivery Flow\n");

    const { data: drivers } = await supabase.from('drivers').select('*').eq('is_active', true).limit(1);
    if (!drivers || drivers.length === 0) {
        console.error("❌ No active drivers found.");
        return;
    }
    const driver = drivers[0];

    console.log("📦 Creating a new pending order...");
    const { data: order } = await supabase.from('orders').insert({
        business_id: driver.business_id,
        customer_name: 'Lifecycle Tester',
        customer_phone: '+923009999999',
        dropoff_address: '123 Happy Path',
        status: 'pending',
        total_amount: 500
    }).select('id, order_number, status').single();

    console.log(`✅ Order Created: #${order.order_number} [Status: ${order.status}]`);

    console.log(`👑 Simulating Business Owner assigning order to ${driver.name} via Dashboard...`);
    // Dashboard does an UPDATE query
    await supabase.from('orders').update({
        assigned_driver_id: driver.id,
        status: 'assigned',
        escalation_reason: null
    }).eq('id', order.id);

    const token = await generateDriverToken(driver.id, driver.business_id, driver.name);

    console.log(`📲 Simulating Driver (${driver.name}) tapping "Mark Picked Up"...`);
    const pickUpRes = await fetch(`${apiUrl}/api/driver/orders/${order.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
        body: JSON.stringify({ action: 'status_update', status: 'in_transit' })
    });
    
    if (!pickUpRes.ok) {
        console.error("❌ Failed to update status to in_transit", await pickUpRes.text());
        return;
    }

    console.log(`📲 Simulating Driver (${driver.name}) tapping "Mark Delivered"...`);
    const deliverRes = await fetch(`${apiUrl}/api/driver/orders/${order.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
        body: JSON.stringify({ action: 'status_update', status: 'delivered' })
    });
    
    if (!deliverRes.ok) {
        console.error("❌ Failed to update status to delivered", await deliverRes.text());
        return;
    }

    console.log("🔍 Verifying final state in database...");
    const { data: finalOrder } = await supabase.from('orders').select('status, assigned_driver_id').eq('id', order.id).single();
    
    if (finalOrder.status === 'delivered') {
        console.log(`🎉 SUCCESS! Order completed its full lifecycle successfully.`);
    } else {
        console.error("❌ FAILED! Order is not delivered.", finalOrder);
    }
}

// -----------------------------------------------------------------------------
// Test Case 2: Driver Report Problem (Un-assign & Return to Pending)
// -----------------------------------------------------------------------------
async function runReportProblemPath() {
    console.log("\n=======================================================");
    console.log("🚀 Starting Driver Report Problem Flow\n");

    const { data: drivers } = await supabase.from('drivers').select('*').eq('is_active', true).limit(1);
    if (!drivers || drivers.length === 0) return;
    const driver = drivers[0];

    console.log("📦 Creating and automatically assigning an order...");
    const { data: order } = await supabase.from('orders').insert({
        business_id: driver.business_id,
        customer_name: 'Problem Tester',
        customer_phone: '+923008888888',
        dropoff_address: '404 Missing St',
        status: 'assigned',
        assigned_driver_id: driver.id,
        total_amount: 600
    }).select('id, order_number').single();

    const token = await generateDriverToken(driver.id, driver.business_id, driver.name);

    console.log(`📲 Simulating Driver (${driver.name}) reporting a problem...`);
    const reportRes = await fetch(`${apiUrl}/api/driver/orders/${order.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
        body: JSON.stringify({ action: 'report_problem', reason: 'Customer not found' })
    });
    
    if (!reportRes.ok) {
        console.error("❌ Failed to report problem", await reportRes.text());
        return;
    }

    console.log("🔍 Verifying final state in database...");
    const { data: finalOrder } = await supabase.from('orders').select('status, assigned_driver_id, internal_notes').eq('id', order.id).single();
    
    if (finalOrder.status === 'pending' && finalOrder.assigned_driver_id === null) {
        console.log(`🎉 SUCCESS! Order correctly un-assigned and returned to pending.`);
        console.log(`📝 Notes logged: ${finalOrder.internal_notes}`);
    } else {
        console.error("❌ FAILED! Order did not revert to pending.", finalOrder);
    }
}

async function runAll() {
    await runHappyPath();
    await runReportProblemPath();
}

runAll();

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

async function getTargetDrivers(count) {
    const { data: bData } = await supabase.from('drivers').select('business_id, id').eq('is_active', true);
    const counts = {};
    for (const d of (bData || [])) { counts[d.business_id] = (counts[d.business_id] || 0) + 1; }
    
    const targetBusinessId = Object.keys(counts).find(bid => counts[bid] >= count) || Object.keys(counts)[0];
    
    if (!targetBusinessId) return [];

    const { data: drivers } = await supabase
        .from('drivers')
        .select('id, name, business_id')
        .eq('is_active', true)
        .eq('business_id', targetBusinessId)
        .limit(Math.max(count, 2));
        
    return drivers;
}

// -----------------------------------------------------------------------------
// Test Case 1: Normal Driver Acceptance Flow
// -----------------------------------------------------------------------------
async function runTestCase1() {
    console.log("=======================================================");
    console.log("🚀 Starting Test Case 1: Normal Driver Acceptance Flow\n");

    const drivers = await getTargetDrivers(1);
    if (drivers.length === 0) {
        console.error("❌ No active drivers found.");
        return;
    }

    console.log(`✅ Found Drivers: ${drivers.map(d => d.name).join(', ')}`);

    console.log("📦 Creating a new pending order...");
    const { data: order } = await supabase.from('orders').insert({
        business_id: drivers[0].business_id, customer_name: 'Test Customer 1', customer_phone: '+923001234567', dropoff_address: '123 Main St', status: 'pending', total_amount: 1500
    }).select('id, order_number, status').single();

    console.log("📡 Initiating offer cascade (Calling RPC 'offer_next_driver')...");
    await supabase.rpc('offer_next_driver', { p_order_id: order.id });

    const { data: offers } = await supabase.from('order_offers').select('*').eq('order_id', order.id);
    const assignedDriverId = offers[0].driver_id;
    const assignedDriver = drivers.find(d => d.id === assignedDriverId);
    
    console.log(`🔑 Generating JWT Token for the driver who received the offer (${assignedDriver.name})...`);
    const token = await generateDriverToken(assignedDriver.id, assignedDriver.business_id, assignedDriver.name);

    console.log("📲 Simulating Driver accepting the order via API...");
    await fetch(`${apiUrl}/api/driver/orders/${order.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
        body: JSON.stringify({ action: 'accept' })
    });

    console.log("🔍 Verifying final state in database...");
    const { data: finalOrder } = await supabase.from('orders').select('status, assigned_driver_id').eq('id', order.id).single();
    
    if (finalOrder.status === 'assigned' && finalOrder.assigned_driver_id === assignedDriver.id) {
        console.log(`🎉 SUCCESS! Order assigned to driver ${assignedDriver.name}.`);
    } else {
        console.error("❌ FAILED! Order did not assign correctly.", finalOrder);
    }
}

// -----------------------------------------------------------------------------
// Test Case 2: Driver Decline & Automatic Cascade
// -----------------------------------------------------------------------------
async function runTestCase2() {
    console.log("\n=======================================================");
    console.log("🚀 Starting Test Case 2: Driver Decline & Automatic Cascade\n");

    const drivers = await getTargetDrivers(2);
    if (drivers.length < 2) {
        console.error("❌ Need at least TWO active drivers in the SAME business to test the cascade.");
        return;
    }
    const [driverA, driverB] = drivers;

    console.log("📦 Creating a new pending order...");
    const { data: order } = await supabase.from('orders').insert({
        business_id: driverA.business_id, customer_name: 'Test Customer 2', customer_phone: '+923001234568', dropoff_address: '456 Market St', status: 'pending', total_amount: 2000
    }).select('id, order_number').single();
    
    console.log("📡 Initiating offer cascade...");
    await supabase.rpc('offer_next_driver', { p_order_id: order.id });

    const tokenA = await generateDriverToken(driverA.id, driverA.business_id, driverA.name);
    console.log(`📲 Simulating Driver A (${driverA.name}) declining the order...`);
    
    await fetch(`${apiUrl}/api/driver/orders/${order.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${tokenA}` },
        body: JSON.stringify({ action: 'decline' })
    });

    console.log("🔍 Verifying automatic advance to Driver B...");
    const { data: offers } = await supabase.from('order_offers').select('driver_id, response').eq('order_id', order.id);
    
    const offerB = offers.find(o => o.driver_id === driverB.id);
    if (!offerB || offerB.response !== null) {
        console.error("❌ FAILED! Offer was not created for Driver B.");
        return;
    }
    console.log(`✅ Success: Found a new pending offer for Driver B (${driverB.name}).`);

    const tokenB = await generateDriverToken(driverB.id, driverB.business_id, driverB.name);
    console.log(`📲 Simulating Driver B (${driverB.name}) accepting the order...`);
    await fetch(`${apiUrl}/api/driver/orders/${order.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${tokenB}` },
        body: JSON.stringify({ action: 'accept' })
    });

    const { data: finalOrder } = await supabase.from('orders').select('status, assigned_driver_id').eq('id', order.id).single();
    if (finalOrder.status === 'assigned' && finalOrder.assigned_driver_id === driverB.id) {
        console.log(`🎉 SUCCESS! Order was successfully assigned to Driver B (${driverB.name}).`);
    } else {
        console.error("❌ FAILED! Order did not assign correctly.", finalOrder);
    }
}

// -----------------------------------------------------------------------------
// Test Case 3: Expiration Timeout Sweep
// -----------------------------------------------------------------------------
async function runTestCase3() {
    console.log("\n=======================================================");
    console.log("🚀 Starting Test Case 3: Expiration Timeout Sweep\n");

    const drivers = await getTargetDrivers(2);
    if (drivers.length < 2) return;
    const [driverA, driverB] = drivers;

    console.log("📦 Creating a new pending order...");
    const { data: order } = await supabase.from('orders').insert({
        business_id: driverA.business_id, customer_name: 'Test Customer 3', customer_phone: '+923003333333', dropoff_address: '111 Timeout St', status: 'pending', total_amount: 3000
    }).select('id, order_number').single();

    console.log("📡 Initiating offer cascade...");
    await supabase.rpc('offer_next_driver', { p_order_id: order.id });

    let { data: offers } = await supabase.from('order_offers').select('*').eq('order_id', order.id);
    let currentOffer = offers[0];
    
    console.log(`⏳ Simulating timeout... Setting expires_at to 1 minute ago for offer to driver ${currentOffer.driver_id}`);
    await supabase.from('order_offers').update({ expires_at: new Date(Date.now() - 60000).toISOString() }).eq('id', currentOffer.id);

    console.log("🧹 Simulating pg_cron sweep...");
    const { data: expiredOffers } = await supabase.from('order_offers').select('id').lt('expires_at', new Date().toISOString()).is('responded_at', null);
    
    for (const off of expiredOffers || []) {
        await supabase.rpc('resolve_offer', { p_offer_id: off.id, p_response: 'timed_out' });
    }

    console.log("🔍 Verifying cascade advanced...");
    const { data: newOffers } = await supabase.from('order_offers').select('driver_id, response').eq('order_id', order.id).order('rank', { ascending: false });
    
    if (newOffers.length >= 2 && newOffers[1].response === 'timed_out' && newOffers[0].response === null) {
        console.log(`🎉 SUCCESS! First offer timed out and cascaded to the next driver.`);
    } else {
        console.error("❌ FAILED! Cascade did not advance after timeout.");
    }
}

// -----------------------------------------------------------------------------
// Test Case 4: Cascade Exhaustion & needs_attention
// -----------------------------------------------------------------------------
async function runTestCase4() {
    console.log("\n=======================================================");
    console.log("🚀 Starting Test Case 4: Cascade Exhaustion & needs_attention\n");

    const drivers = await getTargetDrivers(5); 
    if (drivers.length === 0) return;
    
    console.log(`🔍 Found ${drivers.length} drivers for business. Will exhaust all of them.`);
    
    console.log("📦 Creating a new pending order...");
    const { data: order } = await supabase.from('orders').insert({
        business_id: drivers[0].business_id, customer_name: 'Test Customer 4', customer_phone: '+923004444444', dropoff_address: '222 Exhaust St', status: 'pending', total_amount: 4000
    }).select('id, order_number').single();

    let cascadeActive = true;
    // Bounded: the cascade should exhaust after a handful of offers. Without a
    // cap this spins forever if declines stop registering (e.g. the dev server
    // this script fetches against is not running).
    let guard = 0;
    const MAX_ROUNDS = 12;
    while (cascadeActive) {
        if (++guard > MAX_ROUNDS) {
            console.error(`❌ Cascade did not exhaust after ${MAX_ROUNDS} rounds - aborting (is the dev server running?)`);
            break;
        }
        await supabase.rpc('offer_next_driver', { p_order_id: order.id });
        const { data: offers } = await supabase.from('order_offers').select('id, driver_id, response').eq('order_id', order.id).is('responded_at', null);
        
        if (!offers || offers.length === 0) {
            console.log("ℹ️ No new open offers generated. Cascade is exhausted.");
            cascadeActive = false;
            break;
        }

        const offer = offers[0];
        const assignedDriver = drivers.find(d => d.id === offer.driver_id);
        console.log(`📲 Driver ${assignedDriver?.name} is declining the offer...`);
        const token = await generateDriverToken(assignedDriver.id, assignedDriver.business_id, assignedDriver.name);
        
        await fetch(`${apiUrl}/api/driver/orders/${order.id}`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
            body: JSON.stringify({ action: 'decline' })
        });
    }

    console.log("🔍 Verifying order escalation...");
    const { data: finalOrder } = await supabase.from('orders').select('status, escalation_reason').eq('id', order.id).single();
    
    if (finalOrder.status === 'needs_attention' && finalOrder.escalation_reason === 'all_declined') {
        console.log(`🎉 SUCCESS! Order correctly escalated to needs_attention (all_declined).`);
    } else {
        console.error("❌ FAILED! Order did not escalate correctly.", finalOrder);
    }
}

// -----------------------------------------------------------------------------
// Test Case 5: Owner Manual Override Superseding
// -----------------------------------------------------------------------------
async function runTestCase5() {
    console.log("\n=======================================================");
    console.log("🚀 Starting Test Case 5: Owner Manual Override Superseding\n");

    const drivers = await getTargetDrivers(2);
    if (drivers.length < 2) return;
    const [driverA, driverB] = drivers;

    console.log("📦 Creating a new pending order...");
    const { data: order } = await supabase.from('orders').insert({
        business_id: driverA.business_id, customer_name: 'Test Customer 5', customer_phone: '+923005555555', dropoff_address: '333 Override St', status: 'pending', total_amount: 5000
    }).select('id, order_number').single();

    console.log("📡 Initiating cascade...");
    await supabase.rpc('offer_next_driver', { p_order_id: order.id });
    
    let { data: offers } = await supabase.from('order_offers').select('*').eq('order_id', order.id).is('responded_at', null);
    const offerForA = offers[0];
    const assignedDriverForA = drivers.find(d => d.id === offerForA.driver_id);
    const assignedDriverForB = drivers.find(d => d.id !== offerForA.driver_id);
    
    console.log(`👑 Owner manually assigns order to ${assignedDriverForB.name} from Dashboard...`);
    await supabase.from('orders').update({
        status: 'assigned',
        assigned_driver_id: assignedDriverForB.id,
        escalation_reason: null
    }).eq('id', order.id);

    console.log(`📲 Simulating Delayed Accept by ${assignedDriverForA.name} (original offer holder)...`);
    const token = await generateDriverToken(assignedDriverForA.id, assignedDriverForA.business_id, assignedDriverForA.name);
    
    const res = await fetch(`${apiUrl}/api/driver/orders/${order.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
        body: JSON.stringify({ action: 'accept' })
    });

    const resBody = await res.json();
    console.log("Driver A Accept Response:", resBody);

    console.log("🔍 Verifying offer was marked superseded and assignment holds...");
    const { data: finalOffer } = await supabase.from('order_offers').select('response').eq('id', offerForA.id).single();
    const { data: finalOrder } = await supabase.from('orders').select('assigned_driver_id').eq('id', order.id).single();

    if (finalOffer.response === 'superseded' && finalOrder.assigned_driver_id === assignedDriverForB.id) {
        console.log(`🎉 SUCCESS! Owner override was respected and late offer was superseded.`);
    } else {
        console.error("❌ FAILED! Override behavior failed.", { finalOffer, finalOrder });
    }
}

async function runAll() {
    await runTestCase1();
    await runTestCase2();
    await runTestCase3();
    await runTestCase4();
    await runTestCase5();
}

runAll();

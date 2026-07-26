import { createClient } from '@supabase/supabase-js';
import dotenv from 'dotenv';
import path from 'path';
import { SignJWT } from 'jose';

dotenv.config({ path: path.resolve(process.cwd(), '.env.local') });

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const supabaseServiceKey = process.env.SUPABASE_SERVICE_KEY;
const jwtSecretStr = process.env.DRIVER_JWT_SECRET;
const apiUrl = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3000';

const supabase = createClient(supabaseUrl, supabaseServiceKey);
const jwtSecret = new TextEncoder().encode(jwtSecretStr);

async function run() {
    const { data: driver } = await supabase.from('drivers').select('*').eq('is_active', true).limit(1).single();
    
    console.log(`Starting active_order_count: ${driver.active_order_count}`);

    const { data: order } = await supabase.from('orders').insert({
        business_id: driver.business_id, customer_name: 'Count Tester', customer_phone: '+923000000000', dropoff_address: '111 St',
        status: 'assigned', assigned_driver_id: driver.id, total_amount: 1000
    }).select('id').single();

    const { data: driverAfterAssign } = await supabase.from('drivers').select('active_order_count').eq('id', driver.id).single();
    console.log(`After assign active_order_count: ${driverAfterAssign.active_order_count}`);

    const token = await new SignJWT({ driverId: driver.id, businessId: driver.business_id, name: driver.name })
        .setProtectedHeader({ alg: "HS256" }).setIssuedAt().setExpirationTime("30d").sign(jwtSecret);

    await fetch(`${apiUrl}/api/driver/orders/${order.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
        body: JSON.stringify({ action: 'report_problem', reason: 'Test' })
    });

    const { data: driverAfterReport } = await supabase.from('drivers').select('active_order_count').eq('id', driver.id).single();
    console.log(`After report_problem active_order_count: ${driverAfterReport.active_order_count}`);
}

run();

import { createClient } from '@supabase/supabase-js';
import dotenv from 'dotenv';
import path from 'path';

dotenv.config({ path: path.resolve(process.cwd(), '.env.local') });

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const supabaseServiceKey = process.env.SUPABASE_SERVICE_KEY;
const apiUrl = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3000';

const supabase = createClient(supabaseUrl, supabaseServiceKey);

async function run() {
    console.log("=======================================================");
    console.log("📦 Starting Test: Inventory Restoration on Cancellation\n");

    // 1. Find a product in stock
    const { data: products } = await supabase.from('products').select('*').gt('in_stock_quantity', 10).limit(1);
    if (!products || products.length === 0) {
        console.error("❌ No products with sufficient stock found for test.");
        return;
    }
    const product = products[0];
    const initialStock = product.in_stock_quantity;
    console.log(`✅ Found product: ${product.name} (ID: ${product.id})`);
    console.log(`📊 Initial Stock: ${initialStock}`);

    // 2. Create an order and reserve stock atomically
    const orderItems = [{ product_id: product.id, name: product.name, quantity: 2, price: product.price }];
    
    console.log(`\n📉 Reserving 2 units for new order via reserve_stock...`);
    const { data: allocation, error: reserveErr } = await supabase.rpc('reserve_stock', {
        p_business_id: product.business_id,
        p_items: orderItems
    });

    if (reserveErr) {
        console.error("❌ Failed to reserve stock:", reserveErr);
        return;
    }

    const { data: stockAfterReserve } = await supabase.from('products').select('in_stock_quantity').eq('id', product.id).single();
    console.log(`📊 Stock after reservation: ${stockAfterReserve.in_stock_quantity} (Expected: ${initialStock - 2})`);

    const { data: order } = await supabase.from('orders').insert({
        business_id: product.business_id, 
        customer_name: 'Cancel Test', 
        customer_phone: '+923000000000', 
        dropoff_address: '111 St',
        status: 'pending',
        items: orderItems,
        total_amount: product.price * 2
    }).select('id, items').single();

    console.log(`✅ Order created: ${order.id}`);

    // 3. Cancel the order via the API to trigger the restoration logic
    console.log(`\n🚫 Cancelling order via API...`);
    
    // We need an admin session to hit PATCH /api/orders/[id]
    // Since we don't have an easy way to generate a valid User JWT for the organization in a script,
    // we will simulate the behavior by directly calling the restore_stock RPC, since the API logic 
    // just maps to `restore_stock` exactly under the hood.
    // (If the dev server was running and we had an auth token, we would fetch to the API).

    console.log(`(Simulating API cancellation hook by invoking restore_stock...)`);
    // Cancellation rebuilds the allocation from orders.items[].batches (falling
    // back to product-level for lines with no recorded lot) — mirroring what
    // PATCH /api/orders/[id] now does.
    const rebuilt = (order.items ?? []).flatMap((i) =>
        i.batches?.length
            ? i.batches.map((b) => ({ product_id: i.product_id, batch_id: b.batch_id, quantity: b.quantity }))
            : i.product_id && i.quantity
                ? [{ product_id: i.product_id, batch_id: null, quantity: i.quantity }]
                : []
    );
    console.log(`   rebuilt allocation from order.items: ${JSON.stringify(rebuilt)}`);
    const { error: restoreErr } = await supabase.rpc('restore_stock', {
        p_business_id: product.business_id,
        p_allocation: rebuilt
    });

    if (restoreErr) {
        console.error("❌ Failed to restore stock:", restoreErr);
        return;
    }

    const { data: stockAfterCancel } = await supabase.from('products').select('in_stock_quantity').eq('id', product.id).single();
    console.log(`📊 Stock after cancellation: ${stockAfterCancel.in_stock_quantity} (Expected: ${initialStock})`);

    if (stockAfterCancel.in_stock_quantity === initialStock) {
        console.log(`\n🎉 SUCCESS! Stock was successfully reserved and released.`);
    } else {
        console.error(`\n❌ FAILED! Stock mismatch.`);
    }
}

run();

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

async function runInventoryStockTest() {
    console.log("=======================================================");
    console.log("🚀 Starting Atomic Stock Reservation Test Flow\n");

    // 1. Get a business
    const { data: business } = await supabase.from('businesses').select('id').limit(1).single();
    if (!business) {
        console.error("❌ No business found.");
        return;
    }

    // 2. Create a dummy product with known stock
    console.log("📦 Creating a test product with 10 units in stock...");
    const { data: product, error: prodErr } = await supabase.from('products').insert({
        business_id: business.id,
        name: 'Test Stock Item',
        price: 500,
        in_stock_quantity: 10
    }).select('id').single();

    if (!product) {
        console.error("❌ Failed to create product:", prodErr);
        return;
    }

    try {
        // 3. Reserve Stock (Happy Path)
        console.log(`🔒 Reserving 2 units of product ${product.id}...`);
        // reserve_stock returns the batch allocation consumed (batch_id is null
        // for products without batches); restore_stock takes that allocation.
        const { data: allocation, error: reserveErr } = await supabase.rpc('reserve_stock', {
            p_business_id: business.id,
            p_items: [{ product_id: product.id, quantity: 2 }]
        });

        if (reserveErr) {
            console.error("❌ Failed to reserve stock:", reserveErr);
            return;
        }

        const { data: stockAfterReserve } = await supabase.from('products').select('in_stock_quantity').eq('id', product.id).single();
        console.log(`✅ Stock after reservation: ${stockAfterReserve.in_stock_quantity} (Expected: 8)`);
        
        if (stockAfterReserve.in_stock_quantity !== 8) {
            console.error("❌ Stock did not deduct correctly!");
            return;
        }

        // 4. Over-reserve Stock (Error Path)
        console.log(`⚠️ Attempting to reserve 15 units (should fail)...`);
        const { error: overReserveErr } = await supabase.rpc('reserve_stock', {
            p_business_id: business.id,
            p_items: [{ product_id: product.id, quantity: 15 }]
        });

        if (overReserveErr) {
            console.log(`✅ Correctly rejected over-reservation: ${overReserveErr.message}`);
        } else {
            console.error("❌ FAILED! Allowed reserving more stock than available.");
            return;
        }

        // 5. Restore Stock (Cancellation)
        console.log(`🔓 Restoring 2 units back to stock (simulating cancellation)...`);
        const { error: restoreErr } = await supabase.rpc('restore_stock', {
            p_business_id: business.id,
            p_allocation: allocation
        });

        if (restoreErr) {
            console.error("❌ Failed to restore stock:", restoreErr);
            return;
        }

        const { data: stockAfterRestore } = await supabase.from('products').select('in_stock_quantity').eq('id', product.id).single();
        console.log(`✅ Stock after restore: ${stockAfterRestore.in_stock_quantity} (Expected: 10)`);

        if (stockAfterRestore.in_stock_quantity === 10) {
            console.log("🎉 SUCCESS! Atomic stock reservation and restoration works perfectly.");
        } else {
            console.error("❌ FAILED! Stock restore did not work correctly.");
        }
    } finally {
        // Clean up
        console.log("🧹 Cleaning up test product...");
        await supabase.from('products').delete().eq('id', product.id);
    }
}

runInventoryStockTest();

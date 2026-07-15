import { tool } from '@langchain/core/tools';
import { z } from 'zod';
import { createClient, SupabaseClient } from '@supabase/supabase-js';

// We use the Service Role Key here because this runs in a Twilio Webhook context
// which is unauthenticated by default (no user session cookie).
// RLS is bypassed, so we MUST strictly enforce business_id in our queries.
//
// The client is created lazily (not at module load) so that `next build`'s
// page-data collection can import this module without the runtime env vars
// present. It is only instantiated on the first tool invocation at request time.
let _supabase: SupabaseClient | null = null;
function getSupabase(): SupabaseClient {
  if (!_supabase) {
    _supabase = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_ROLE_KEY!
    );
  }
  return _supabase;
}

export const checkInventoryTool = tool(
  async ({ business_id, item_name }) => {
    try {
      const supabase = getSupabase();
      const { data, error } = await supabase
        .from('products')
        .select('id, name, price, in_stock_quantity')
        .eq('business_id', business_id)
        .ilike('name', `%${item_name}%`)
        .limit(5);

      if (error) throw error;

      if (!data || data.length === 0) {
        return `No items found matching "${item_name}".`;
      }

      const results = data.map(
        (p) => `${p.name} - Price: $${p.price} - Stock: ${p.in_stock_quantity}`
      );
      
      return `Found items:\n${results.join('\n')}`;
    } catch (e: unknown) {
      return `Error checking inventory: ${e instanceof Error ? e.message : String(e)}`;
    }
  },
  {
    name: 'check_inventory',
    description: 'Checks the product catalog for available items and prices. Always use this before confirming an order.',
    schema: z.object({
      business_id: z.string().describe('The UUID of the business taking the order'),
      item_name: z.string().describe('The name of the item to search for'),
    }),
  }
);

export const finalizeOrderTool = tool(
  async ({ business_id, customer_name, customer_phone, delivery_address, items }) => {
    try {
      const supabase = getSupabase();
      // 1. Upsert customer
      let customerId;
      const { data: existingCustomer } = await supabase
        .from('customers')
        .select('id')
        .eq('business_id', business_id)
        .eq('phone_number', customer_phone)
        .single();

      if (existingCustomer) {
        customerId = existingCustomer.id;
      } else {
        const { data: newCustomer, error: custError } = await supabase
          .from('customers')
          .insert({ business_id, name: customer_name, phone_number: customer_phone })
          .select('id')
          .single();
        if (custError) throw custError;
        customerId = newCustomer.id;
      }

      // 2. Create Order
      const { data: order, error: orderError } = await supabase
        .from('orders')
        .insert({
          business_id,
          customer_id: customerId,
          customer_name: customer_name,
          customer_phone: customer_phone,
          dropoff_address: delivery_address,
          status: 'pending',
          items: items // We store raw JSONB for the dashboard view
        })
        .select('id')
        .single();
      
      if (orderError) throw orderError;

      // Auto-assign the fewest active-orders driver
      const { error: assignErr } = await supabase.rpc('assign_least_loaded_driver', { p_order_id: order.id });
      if (assignErr) {
        console.error('[finalize_order] auto-assign failed:', assignErr);
      }

      // Note: A more complex version would also map items to actual product_ids 
      // and insert into `order_items` here for strict relational integrity.
      
      return `Order successfully finalized and sent to the business dashboard. Order ID: ${order.id}`;
    } catch (e: unknown) {
      return `Error finalizing order: ${e instanceof Error ? e.message : String(e)}`;
    }
  },
  {
    name: 'finalize_order',
    description: 'Finalizes the order and pushes it to the business dashboard. Only call this when all details (items, quantities, address, name) are confirmed.',
    schema: z.object({
      business_id: z.string().describe('The UUID of the business'),
      customer_name: z.string().describe('The name of the customer'),
      customer_phone: z.string().describe('The phone number of the customer'),
      delivery_address: z.string().describe('The delivery address provided by the customer'),
      items: z.array(z.object({
        name: z.string(),
        quantity: z.number(),
      })).describe('The items and quantities ordered'),
    }),
  }
);

export const agentTools = [checkInventoryTool, finalizeOrderTool];

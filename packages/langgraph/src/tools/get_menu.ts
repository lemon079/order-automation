import { DynamicStructuredTool } from "@langchain/core/tools";
import { z } from "zod";
import { getSupabaseAdmin } from "../supabase";

export const getMenuTool = (businessId: string) => {
  return new DynamicStructuredTool({
    name: "get_menu",
    description: "Get the menu/catalog of products available for this business. Use this when the user asks what they can order, wants to see the menu, or asks about prices.",
    schema: z.object({
      category: z.string().optional().describe("Optional category to filter the menu by (e.g. 'drinks', 'burgers')"),
    }),
    func: async (input) => {
      try {
        const supabase = getSupabaseAdmin();
        
        let query = supabase
          .from("products")
          .select("id, name, description, price, in_stock_quantity")
          .eq("business_id", businessId)
          .eq("is_active", true);

        // We don't have categories in the DB schema right now, but we could add a simple ilike text search.
        if (input.category) {
            query = query.ilike("name", `%${input.category}%`);
        }

        const { data, error } = await query;

        if (error) throw new Error(error.message);

        if (!data || data.length === 0) {
          return "Sorry, there are no products currently available on the menu.";
        }

        let menuText = "Here is our menu:\n\n";
        data.forEach(product => {
            menuText += `- *${product.name}* (Rs. ${product.price})\n`;
            if (product.description) {
                menuText += `  _${product.description}_\n`;
            }
        });

        return menuText;
      } catch (err: any) {
        console.error("Tool execution error:", err);
        return `Failed to fetch the menu due to an error: ${err.message}.`;
      }
    }
  });
};

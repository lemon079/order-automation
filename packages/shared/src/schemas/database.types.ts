export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "13.0.5"
  }
  public: {
    Tables: {
      assignments: {
        Row: {
          id: string
          order_id: string
          driver_id: string
          assigned_at: string
          picked_up_at: string | null
          delivered_at: string | null
        }
        Insert: {
          id?: string
          order_id: string
          driver_id: string
          assigned_at?: string
          picked_up_at?: string | null
          delivered_at?: string | null
        }
        Update: {
          id?: string
          order_id?: string
          driver_id?: string
          assigned_at?: string
          picked_up_at?: string | null
          delivered_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "assignments_driver_id_fkey"
            columns: ["driver_id"]
            isOneToOne: false
            referencedRelation: "drivers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "assignments_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          }
        ]
      }
      business_knowledge: {
        Row: {
          id: string
          business_id: string
          title: string | null
          content: string
          metadata: Json
          created_at: string
          updated_at: string
          embedding: string | null
        }
        Insert: {
          id?: string
          business_id: string
          title?: string | null
          content: string
          metadata?: Json
          created_at?: string
          updated_at?: string
          embedding?: string | null
        }
        Update: {
          id?: string
          business_id?: string
          title?: string | null
          content?: string
          metadata?: Json
          created_at?: string
          updated_at?: string
          embedding?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "business_knowledge_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "businesses"
            referencedColumns: ["id"]
          }
        ]
      }
      businesses: {
        Row: {
          id: string
          organization_id: string
          name: string
          twilio_number: string
          business_type: string
          created_at: string
          updated_at: string
          jazzcash_number: string | null
          phone: string | null
          address: string | null
          logo_url: string | null
          address_lat: number | null
          address_lng: number | null
          address_place_id: string | null
          address_precision: string | null
          phone_verified: boolean
          support_phones: string[]
          support_whatsapp_enabled: boolean
        }
        Insert: {
          id?: string
          organization_id: string
          name: string
          twilio_number: string
          business_type?: string
          created_at?: string
          updated_at?: string
          jazzcash_number?: string | null
          phone?: string | null
          address?: string | null
          logo_url?: string | null
          address_lat?: number | null
          address_lng?: number | null
          address_place_id?: string | null
          address_precision?: string | null
          phone_verified?: boolean
          support_phones?: string[]
          support_whatsapp_enabled?: boolean
        }
        Update: {
          id?: string
          organization_id?: string
          name?: string
          twilio_number?: string
          business_type?: string
          created_at?: string
          updated_at?: string
          jazzcash_number?: string | null
          phone?: string | null
          address?: string | null
          logo_url?: string | null
          address_lat?: number | null
          address_lng?: number | null
          address_place_id?: string | null
          address_precision?: string | null
          phone_verified?: boolean
          support_phones?: string[]
          support_whatsapp_enabled?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "businesses_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          }
        ]
      }
      customers: {
        Row: {
          id: string
          business_id: string
          phone_number: string
          name: string | null
          order_count: number
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          business_id: string
          phone_number: string
          name?: string | null
          order_count?: number
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          business_id?: string
          phone_number?: string
          name?: string | null
          order_count?: number
          created_at?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "customers_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "businesses"
            referencedColumns: ["id"]
          }
        ]
      }
      drivers: {
        Row: {
          id: string
          business_id: string
          name: string
          phone_number: string
          whatsapp_number: string
          pin_hash: string | null
          is_active: boolean
          is_disabled: boolean
          token_version: number
          active_order_count: number
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          business_id: string
          name: string
          phone_number: string
          whatsapp_number: string
          pin_hash?: string | null
          is_active?: boolean
          is_disabled?: boolean
          token_version?: number
          active_order_count?: number
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          business_id?: string
          name?: string
          phone_number?: string
          whatsapp_number?: string
          pin_hash?: string | null
          is_active?: boolean
          is_disabled?: boolean
          token_version?: number
          active_order_count?: number
          created_at?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "drivers_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "businesses"
            referencedColumns: ["id"]
          }
        ]
      }
      order_offers: {
        Row: {
          id: string
          order_id: string
          driver_id: string
          rank: number
          offered_at: string
          expires_at: string
          responded_at: string | null
          response: Database["public"]["Enums"]["offer_response"] | null
        }
        Insert: {
          id?: string
          order_id: string
          driver_id: string
          rank: number
          offered_at?: string
          expires_at: string
          responded_at?: string | null
          response?: Database["public"]["Enums"]["offer_response"] | null
        }
        Update: {
          id?: string
          order_id?: string
          driver_id?: string
          rank?: number
          offered_at?: string
          expires_at?: string
          responded_at?: string | null
          response?: Database["public"]["Enums"]["offer_response"] | null
        }
        Relationships: [
          {
            foreignKeyName: "order_offers_driver_id_fkey"
            columns: ["driver_id"]
            isOneToOne: false
            referencedRelation: "drivers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "order_offers_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          }
        ]
      }
      orders: {
        Row: {
          id: string
          order_number: number
          created_at: string
          updated_at: string
          status: Database["public"]["Enums"]["order_status"]
          customer_name: string
          customer_phone: string
          pickup_address: string | null
          pickup_lat: number | null
          pickup_lng: number | null
          pickup_contact_name: string | null
          pickup_contact_phone: string | null
          dropoff_address: string
          dropoff_lat: number | null
          dropoff_lng: number | null
          dropoff_contact_name: string | null
          dropoff_contact_phone: string | null
          items: Json
          pickup_time_window_start: string | null
          pickup_time_window_end: string | null
          dropoff_time_window_start: string | null
          dropoff_time_window_end: string | null
          special_instructions: string | null
          internal_notes: string | null
          assigned_driver_id: string | null
          business_id: string | null
          customer_id: string | null
          payment_method: Database["public"]["Enums"]["payment_method"]
          payment_status: Database["public"]["Enums"]["payment_status"]
          delivery_fee: number
          total_amount: number
          escalation_reason: Database["public"]["Enums"]["escalation_reason"] | null
          dropoff_place_id: string | null
          dropoff_source: Database["public"]["Enums"]["location_source"] | null
          dropoff_precision: string | null
          pickup_place_id: string | null
          pickup_source: Database["public"]["Enums"]["location_source"] | null
          pickup_precision: string | null
          idempotency_key: string | null
        }
        Insert: {
          id?: string
          order_number?: number
          created_at?: string
          updated_at?: string
          status?: Database["public"]["Enums"]["order_status"]
          customer_name: string
          customer_phone: string
          pickup_address?: string | null
          pickup_lat?: number | null
          pickup_lng?: number | null
          pickup_contact_name?: string | null
          pickup_contact_phone?: string | null
          dropoff_address: string
          dropoff_lat?: number | null
          dropoff_lng?: number | null
          dropoff_contact_name?: string | null
          dropoff_contact_phone?: string | null
          items?: Json
          pickup_time_window_start?: string | null
          pickup_time_window_end?: string | null
          dropoff_time_window_start?: string | null
          dropoff_time_window_end?: string | null
          special_instructions?: string | null
          internal_notes?: string | null
          assigned_driver_id?: string | null
          business_id?: string | null
          customer_id?: string | null
          payment_method?: Database["public"]["Enums"]["payment_method"]
          payment_status?: Database["public"]["Enums"]["payment_status"]
          delivery_fee?: number
          total_amount?: number
          escalation_reason?: Database["public"]["Enums"]["escalation_reason"] | null
          dropoff_place_id?: string | null
          dropoff_source?: Database["public"]["Enums"]["location_source"] | null
          dropoff_precision?: string | null
          pickup_place_id?: string | null
          pickup_source?: Database["public"]["Enums"]["location_source"] | null
          pickup_precision?: string | null
          idempotency_key?: string | null
        }
        Update: {
          id?: string
          order_number?: number
          created_at?: string
          updated_at?: string
          status?: Database["public"]["Enums"]["order_status"]
          customer_name?: string
          customer_phone?: string
          pickup_address?: string | null
          pickup_lat?: number | null
          pickup_lng?: number | null
          pickup_contact_name?: string | null
          pickup_contact_phone?: string | null
          dropoff_address?: string
          dropoff_lat?: number | null
          dropoff_lng?: number | null
          dropoff_contact_name?: string | null
          dropoff_contact_phone?: string | null
          items?: Json
          pickup_time_window_start?: string | null
          pickup_time_window_end?: string | null
          dropoff_time_window_start?: string | null
          dropoff_time_window_end?: string | null
          special_instructions?: string | null
          internal_notes?: string | null
          assigned_driver_id?: string | null
          business_id?: string | null
          customer_id?: string | null
          payment_method?: Database["public"]["Enums"]["payment_method"]
          payment_status?: Database["public"]["Enums"]["payment_status"]
          delivery_fee?: number
          total_amount?: number
          escalation_reason?: Database["public"]["Enums"]["escalation_reason"] | null
          dropoff_place_id?: string | null
          dropoff_source?: Database["public"]["Enums"]["location_source"] | null
          dropoff_precision?: string | null
          pickup_place_id?: string | null
          pickup_source?: Database["public"]["Enums"]["location_source"] | null
          pickup_precision?: string | null
          idempotency_key?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "orders_assigned_driver_id_fkey"
            columns: ["assigned_driver_id"]
            isOneToOne: false
            referencedRelation: "drivers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "orders_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "businesses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "orders_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id"]
          }
        ]
      }
      organization_members: {
        Row: {
          organization_id: string
          user_id: string
          role: Database["public"]["Enums"]["org_member_role"]
          created_at: string
        }
        Insert: {
          organization_id: string
          user_id: string
          role?: Database["public"]["Enums"]["org_member_role"]
          created_at?: string
        }
        Update: {
          organization_id?: string
          user_id?: string
          role?: Database["public"]["Enums"]["org_member_role"]
          created_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "organization_members_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          }
        ]
      }
      organizations: {
        Row: {
          id: string
          name: string
          slug: string
          logo_url: string | null
          created_at: string
        }
        Insert: {
          id?: string
          name: string
          slug: string
          logo_url?: string | null
          created_at?: string
        }
        Update: {
          id?: string
          name?: string
          slug?: string
          logo_url?: string | null
          created_at?: string
        }
        Relationships: []
      }
      product_batches: {
        Row: {
          id: string
          product_id: string
          business_id: string
          batch_number: string
          expiry_date: string
          quantity: number
          received_at: string
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          product_id: string
          business_id: string
          batch_number: string
          expiry_date: string
          quantity?: number
          received_at?: string
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          product_id?: string
          business_id?: string
          batch_number?: string
          expiry_date?: string
          quantity?: number
          received_at?: string
          created_at?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "product_batches_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "businesses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "product_batches_product_id_business_id_fkey"
            columns: ["product_id", "business_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id", "business_id"]
          }
        ]
      }
      products: {
        Row: {
          id: string
          business_id: string
          name: string
          price: number
          in_stock_quantity: number
          created_at: string
          updated_at: string
          metadata: Json
          generic_name: string | null
          strength: string | null
          dosage_form: string | null
          pack_size: string | null
          manufacturer: string | null
          drap_reg_no: string | null
          drug_schedule: Database["public"]["Enums"]["drug_schedule"] | null
          prescription_required: boolean
          search_text: string | null
        }
        Insert: {
          id?: string
          business_id: string
          name: string
          price?: number
          in_stock_quantity?: number
          created_at?: string
          updated_at?: string
          metadata?: Json
          generic_name?: string | null
          strength?: string | null
          dosage_form?: string | null
          pack_size?: string | null
          manufacturer?: string | null
          drap_reg_no?: string | null
          drug_schedule?: Database["public"]["Enums"]["drug_schedule"] | null
          prescription_required?: boolean
        }
        Update: {
          id?: string
          business_id?: string
          name?: string
          price?: number
          in_stock_quantity?: number
          created_at?: string
          updated_at?: string
          metadata?: Json
          generic_name?: string | null
          strength?: string | null
          dosage_form?: string | null
          pack_size?: string | null
          manufacturer?: string | null
          drap_reg_no?: string | null
          drug_schedule?: Database["public"]["Enums"]["drug_schedule"] | null
          prescription_required?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "products_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "businesses"
            referencedColumns: ["id"]
          }
        ]
      }
      support_requests: {
        Row: {
          id: string
          business_id: string
          customer_phone: string | null
          customer_name: string | null
          reason: string | null
          status: Database["public"]["Enums"]["support_request_status"]
          created_at: string
          resolved_at: string | null
          callback_phone: string | null
        }
        Insert: {
          id?: string
          business_id: string
          customer_phone?: string | null
          customer_name?: string | null
          reason?: string | null
          status?: Database["public"]["Enums"]["support_request_status"]
          created_at?: string
          resolved_at?: string | null
          callback_phone?: string | null
        }
        Update: {
          id?: string
          business_id?: string
          customer_phone?: string | null
          customer_name?: string | null
          reason?: string | null
          status?: Database["public"]["Enums"]["support_request_status"]
          created_at?: string
          resolved_at?: string | null
          callback_phone?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "support_requests_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "businesses"
            referencedColumns: ["id"]
          }
        ]
      }
      whatsapp_inbound_messages: {
        Row: {
          message_sid: string
          business_id: string | null
          from_phone: string | null
          received_at: string
        }
        Insert: {
          message_sid: string
          business_id?: string | null
          from_phone?: string | null
          received_at?: string
        }
        Update: {
          message_sid?: string
          business_id?: string | null
          from_phone?: string | null
          received_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "whatsapp_inbound_messages_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "businesses"
            referencedColumns: ["id"]
          }
        ]
      }
      auth_rate_limits: {
        Row: {
          bucket_key: string
          attempts: number
          window_started_at: string
        }
        Insert: {
          bucket_key: string
          attempts?: number
          window_started_at?: string
        }
        Update: {
          bucket_key?: string
          attempts?: number
          window_started_at?: string
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      assign_least_loaded_driver: {
        Args: {
          p_order_id: string
        }
        Returns: string | null
      }
      cancel_order_and_restore_stock: {
        Args: {
          p_order_id: string
          p_business_id: string
        }
        Returns: boolean
      }
      check_user_in_org: {
        Args: {
          org_id: string
        }
        Returns: boolean
      }
      clear_rate_limit: {
        Args: {
          p_bucket_key: string
        }
        Returns: undefined
      }
      get_business_analytics: {
        Args: {
          p_business_id: string
          p_from: string
          p_to: string
        }
        Returns: Json
      }
      is_rate_limited: {
        Args: {
          p_bucket_key: string
          p_limit: number
          p_window_seconds?: number
        }
        Returns: boolean
      }
      match_business_knowledge: {
        Args: {
          p_business_id: string
          p_query_embedding: string
          p_match_count?: number
          p_min_similarity?: number
        }
        Returns: {
          id: string
          title: string | null
          content: string
          similarity: number
        }[]
      }
      offer_next_driver: {
        Args: {
          p_order_id: string
        }
        Returns: string | null
      }
      record_rate_limit_attempt: {
        Args: {
          p_bucket_key: string
          p_window_seconds?: number
        }
        Returns: number
      }
      reserve_stock: {
        Args: {
          p_business_id: string
          p_items: Json
        }
        Returns: Json
      }
      resolve_offer: {
        Args: {
          p_offer_id: string
          p_response: string
        }
        Returns: boolean
      }
      restore_stock: {
        Args: {
          p_business_id: string
          p_allocation: Json
        }
        Returns: undefined
      }
      stage_stats: {
        Args: {
          vals: number[]
        }
        Returns: Json
      }
    }
    Enums: {
      drug_schedule: "G" | "narcotic" | "psychotropic"
      escalation_reason: "no_active_drivers" | "all_declined" | "prescription_review" | "wrong_address" | "customer_unreachable" | "customer_refused"
      location_source: "whatsapp_pin" | "geocoded" | "manual_pin" | "text_only"
      offer_response: "accepted" | "declined" | "timed_out" | "superseded"
      order_status: "pending" | "confirmed" | "assigned" | "picked_up" | "in_transit" | "delivered" | "cancelled" | "needs_attention"
      org_member_role: "owner" | "admin" | "member"
      payment_method: "cod" | "jazzcash"
      payment_status: "unpaid" | "paid"
      support_request_status: "open" | "resolved"
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {
      drug_schedule: ["G", "narcotic", "psychotropic"],
      escalation_reason: ["no_active_drivers", "all_declined", "prescription_review", "wrong_address", "customer_unreachable", "customer_refused"],
      location_source: ["whatsapp_pin", "geocoded", "manual_pin", "text_only"],
      offer_response: ["accepted", "declined", "timed_out", "superseded"],
      order_status: ["pending", "confirmed", "assigned", "picked_up", "in_transit", "delivered", "cancelled", "needs_attention"],
      org_member_role: ["owner", "admin", "member"],
      payment_method: ["cod", "jazzcash"],
      payment_status: ["unpaid", "paid"],
      support_request_status: ["open", "resolved"],
    },
  },
} as const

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
          assigned_at: string
          delivered_at: string | null
          driver_id: string
          id: string
          order_id: string
          picked_up_at: string | null
        }
        Insert: {
          assigned_at?: string
          delivered_at?: string | null
          driver_id: string
          id?: string
          order_id: string
          picked_up_at?: string | null
        }
        Update: {
          assigned_at?: string
          delivered_at?: string | null
          driver_id?: string
          id?: string
          order_id?: string
          picked_up_at?: string | null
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
          },
        ]
      }
      businesses: {
        Row: {
          address: string | null
          address_lat: number | null
          address_lng: number | null
          address_place_id: string | null
          address_precision: string | null
          business_type: string
          created_at: string
          id: string
          jazzcash_number: string | null
          logo_url: string | null
          name: string
          organization_id: string
          phone: string | null
          phone_verified: boolean
          support_phones: string[]
          support_whatsapp_enabled: boolean
          twilio_number: string
          updated_at: string
        }
        Insert: {
          address?: string | null
          address_lat?: number | null
          address_lng?: number | null
          address_place_id?: string | null
          address_precision?: string | null
          business_type?: string
          created_at?: string
          id?: string
          jazzcash_number?: string | null
          logo_url?: string | null
          name: string
          organization_id: string
          phone?: string | null
          phone_verified?: boolean
          support_phones?: string[]
          support_whatsapp_enabled?: boolean
          twilio_number: string
          updated_at?: string
        }
        Update: {
          address?: string | null
          address_lat?: number | null
          address_lng?: number | null
          address_place_id?: string | null
          address_precision?: string | null
          business_type?: string
          created_at?: string
          id?: string
          jazzcash_number?: string | null
          logo_url?: string | null
          name?: string
          organization_id?: string
          phone?: string | null
          phone_verified?: boolean
          support_phones?: string[]
          support_whatsapp_enabled?: boolean
          twilio_number?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "businesses_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      business_knowledge: {
        Row: {
          business_id: string
          content: string
          created_at: string
          embedding: string | null
          id: string
          metadata: Json
          title: string | null
          updated_at: string
        }
        Insert: {
          business_id: string
          content: string
          created_at?: string
          embedding?: string | null
          id?: string
          metadata?: Json
          title?: string | null
          updated_at?: string
        }
        Update: {
          business_id?: string
          content?: string
          created_at?: string
          embedding?: string | null
          id?: string
          metadata?: Json
          title?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "business_knowledge_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "businesses"
            referencedColumns: ["id"]
          },
        ]
      }
      support_requests: {
        Row: {
          business_id: string
          created_at: string
          customer_name: string | null
          customer_phone: string | null
          id: string
          reason: string | null
          resolved_at: string | null
          status: string
        }
        Insert: {
          business_id: string
          created_at?: string
          customer_name?: string | null
          customer_phone?: string | null
          id?: string
          reason?: string | null
          resolved_at?: string | null
          status?: string
        }
        Update: {
          business_id?: string
          created_at?: string
          customer_name?: string | null
          customer_phone?: string | null
          id?: string
          reason?: string | null
          resolved_at?: string | null
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "support_requests_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "businesses"
            referencedColumns: ["id"]
          },
        ]
      }
      call_transcripts: {
        Row: {
          audio_url: string | null
          awaiting_response: boolean
          business_id: string | null
          call_sid: string | null
          created_at: string
          customer_phone: string
          id: string
          processed: boolean
          recording_sid: string | null
          transcript: string
          updated_at: string
        }
        Insert: {
          audio_url?: string | null
          awaiting_response?: boolean
          business_id?: string | null
          call_sid?: string | null
          created_at?: string
          customer_phone: string
          id?: string
          processed?: boolean
          recording_sid?: string | null
          transcript?: string
          updated_at?: string
        }
        Update: {
          audio_url?: string | null
          awaiting_response?: boolean
          business_id?: string | null
          call_sid?: string | null
          created_at?: string
          customer_phone?: string
          id?: string
          processed?: boolean
          recording_sid?: string | null
          transcript?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "call_transcripts_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "businesses"
            referencedColumns: ["id"]
          },
        ]
      }
      customers: {
        Row: {
          business_id: string
          created_at: string
          id: string
          name: string | null
          order_count: number
          phone_number: string
          updated_at: string
        }
        Insert: {
          business_id: string
          created_at?: string
          id?: string
          name?: string | null
          order_count?: number
          phone_number: string
          updated_at?: string
        }
        Update: {
          business_id?: string
          created_at?: string
          id?: string
          name?: string | null
          order_count?: number
          phone_number?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "customers_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "businesses"
            referencedColumns: ["id"]
          },
        ]
      }
      drivers: {
        Row: {
          active_order_count: number
          business_id: string
          created_at: string
          id: string
          is_active: boolean
          name: string
          phone_number: string
          pin_hash: string | null
          updated_at: string
          whatsapp_number: string
        }
        Insert: {
          active_order_count?: number
          business_id: string
          created_at?: string
          id?: string
          is_active?: boolean
          name: string
          phone_number: string
          pin_hash?: string | null
          updated_at?: string
          whatsapp_number: string
        }
        Update: {
          active_order_count?: number
          business_id?: string
          created_at?: string
          id?: string
          is_active?: boolean
          name?: string
          phone_number?: string
          pin_hash?: string | null
          updated_at?: string
          whatsapp_number?: string
        }
        Relationships: [
          {
            foreignKeyName: "drivers_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "businesses"
            referencedColumns: ["id"]
          },
        ]
      }
      order_drafts: {
        Row: {
          business_id: string | null
          call_transcript_id: string | null
          confidence_score: number
          created_at: string
          customer_name: string | null
          customer_phone: string
          dropoff_address: string | null
          dropoff_lat: number | null
          dropoff_lng: number | null
          dropoff_place_id: string | null
          dropoff_precision: string | null
          dropoff_source: string | null
          id: string
          is_valid: boolean
          items: Json
          pickup_address: string | null
          priority: string
          special_instructions: string | null
          status: string
          updated_at: string
          validation_issues: Json
          validation_summary: string | null
        }
        Insert: {
          business_id?: string | null
          call_transcript_id?: string | null
          confidence_score?: number
          created_at?: string
          customer_name?: string | null
          customer_phone: string
          dropoff_address?: string | null
          dropoff_lat?: number | null
          dropoff_lng?: number | null
          dropoff_place_id?: string | null
          dropoff_precision?: string | null
          dropoff_source?: string | null
          id?: string
          is_valid?: boolean
          items?: Json
          pickup_address?: string | null
          priority?: string
          special_instructions?: string | null
          status?: string
          updated_at?: string
          validation_issues?: Json
          validation_summary?: string | null
        }
        Update: {
          business_id?: string | null
          call_transcript_id?: string | null
          confidence_score?: number
          created_at?: string
          customer_name?: string | null
          customer_phone?: string
          dropoff_address?: string | null
          dropoff_lat?: number | null
          dropoff_lng?: number | null
          dropoff_place_id?: string | null
          dropoff_precision?: string | null
          dropoff_source?: string | null
          id?: string
          is_valid?: boolean
          items?: Json
          pickup_address?: string | null
          priority?: string
          special_instructions?: string | null
          status?: string
          updated_at?: string
          validation_issues?: Json
          validation_summary?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "order_drafts_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "businesses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "order_drafts_call_transcript_id_fkey"
            columns: ["call_transcript_id"]
            isOneToOne: false
            referencedRelation: "call_transcripts"
            referencedColumns: ["id"]
          },
        ]
      }
      order_offers: {
        Row: {
          driver_id: string
          expires_at: string
          id: string
          offered_at: string
          order_id: string
          rank: number
          responded_at: string | null
          response: string | null
        }
        Insert: {
          driver_id: string
          expires_at: string
          id?: string
          offered_at?: string
          order_id: string
          rank: number
          responded_at?: string | null
          response?: string | null
        }
        Update: {
          driver_id?: string
          expires_at?: string
          id?: string
          offered_at?: string
          order_id?: string
          rank?: number
          responded_at?: string | null
          response?: string | null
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
          },
        ]
      }
      order_items: {
        Row: {
          created_at: string
          id: string
          item_name: string
          order_id: string
          quantity: number
          unit_notes: string | null
          weight: number | null
        }
        Insert: {
          created_at?: string
          id?: string
          item_name: string
          order_id: string
          quantity: number
          unit_notes?: string | null
          weight?: number | null
        }
        Update: {
          created_at?: string
          id?: string
          item_name?: string
          order_id?: string
          quantity?: number
          unit_notes?: string | null
          weight?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "order_items_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
        ]
      }
      orders: {
        Row: {
          assigned_driver_id: string | null
          business_id: string | null
          created_at: string
          customer_id: string | null
          customer_name: string
          customer_phone: string
          delivery_fee: number
          dropoff_address: string
          dropoff_contact_name: string | null
          dropoff_contact_phone: string | null
          dropoff_lat: number | null
          dropoff_lng: number | null
          dropoff_place_id: string | null
          dropoff_precision: string | null
          dropoff_source: string | null
          dropoff_time_window_end: string | null
          dropoff_time_window_start: string | null
          id: string
          internal_notes: string | null
          items: Json
          order_number: number
          payment_method: string
          payment_status: string
          pickup_address: string | null
          pickup_contact_name: string | null
          pickup_contact_phone: string | null
          pickup_lat: number | null
          pickup_lng: number | null
          pickup_place_id: string | null
          pickup_precision: string | null
          pickup_source: string | null
          pickup_time_window_end: string | null
          pickup_time_window_start: string | null
          special_instructions: string | null
          status: string
          total_amount: number
          updated_at: string
        }
        Insert: {
          assigned_driver_id?: string | null
          business_id?: string | null
          created_at?: string
          customer_id?: string | null
          customer_name: string
          customer_phone: string
          delivery_fee?: number
          dropoff_address: string
          dropoff_contact_name?: string | null
          dropoff_contact_phone?: string | null
          dropoff_lat?: number | null
          dropoff_lng?: number | null
          dropoff_place_id?: string | null
          dropoff_precision?: string | null
          dropoff_source?: string | null
          dropoff_time_window_end?: string | null
          dropoff_time_window_start?: string | null
          id?: string
          internal_notes?: string | null
          items?: Json
          order_number?: number
          payment_method?: string
          payment_status?: string
          pickup_address?: string | null
          pickup_contact_name?: string | null
          pickup_contact_phone?: string | null
          pickup_lat?: number | null
          pickup_lng?: number | null
          pickup_place_id?: string | null
          pickup_precision?: string | null
          pickup_source?: string | null
          pickup_time_window_end?: string | null
          pickup_time_window_start?: string | null
          special_instructions?: string | null
          status?: string
          total_amount?: number
          updated_at?: string
        }
        Update: {
          assigned_driver_id?: string | null
          business_id?: string | null
          created_at?: string
          customer_id?: string | null
          customer_name?: string
          customer_phone?: string
          delivery_fee?: number
          dropoff_address?: string
          dropoff_contact_name?: string | null
          dropoff_contact_phone?: string | null
          dropoff_lat?: number | null
          dropoff_lng?: number | null
          dropoff_place_id?: string | null
          dropoff_precision?: string | null
          dropoff_source?: string | null
          dropoff_time_window_end?: string | null
          dropoff_time_window_start?: string | null
          id?: string
          internal_notes?: string | null
          items?: Json
          order_number?: number
          payment_method?: string
          payment_status?: string
          pickup_address?: string | null
          pickup_contact_name?: string | null
          pickup_contact_phone?: string | null
          pickup_lat?: number | null
          pickup_lng?: number | null
          pickup_place_id?: string | null
          pickup_precision?: string | null
          pickup_source?: string | null
          pickup_time_window_end?: string | null
          pickup_time_window_start?: string | null
          special_instructions?: string | null
          status?: string
          total_amount?: number
          updated_at?: string
        }
        Relationships: [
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
          },
        ]
      }
      organization_members: {
        Row: {
          created_at: string
          organization_id: string
          role: string
          user_id: string
        }
        Insert: {
          created_at?: string
          organization_id: string
          role?: string
          user_id: string
        }
        Update: {
          created_at?: string
          organization_id?: string
          role?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "organization_members_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      organizations: {
        Row: {
          created_at: string
          id: string
          logo_url: string | null
          name: string
          slug: string
        }
        Insert: {
          created_at?: string
          id?: string
          logo_url?: string | null
          name: string
          slug: string
        }
        Update: {
          created_at?: string
          id?: string
          logo_url?: string | null
          name?: string
          slug?: string
        }
        Relationships: []
      }
      products: {
        Row: {
          business_id: string
          created_at: string
          id: string
          in_stock_quantity: number
          metadata: Json
          name: string
          price: number
          updated_at: string
        }
        Insert: {
          business_id: string
          created_at?: string
          id?: string
          in_stock_quantity?: number
          metadata?: Json
          name: string
          price?: number
          updated_at?: string
        }
        Update: {
          business_id?: string
          created_at?: string
          id?: string
          in_stock_quantity?: number
          metadata?: Json
          name?: string
          price?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "products_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "businesses"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          created_at: string
          email: string
          full_name: string | null
          id: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          email: string
          full_name?: string | null
          id: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          email?: string
          full_name?: string | null
          id?: string
          updated_at?: string
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      assign_least_loaded_driver: {
        Args: { p_order_id: string }
        Returns: string
      }
      match_business_knowledge: {
        Args: {
          p_business_id: string
          p_query_embedding: string
          p_match_count?: number
        }
        Returns: {
          id: string
          title: string | null
          content: string
          similarity: number
        }[]
      }
      check_user_in_org: {
        Args: { member_id: string; org_id: string }
        Returns: boolean
      }
      offer_next_driver: {
        Args: { p_order_id: string }
        Returns: string | null
      }
      resolve_offer: {
        Args: { p_offer_id: string; p_response: string }
        Returns: boolean
      }
      reserve_stock: {
        Args: { p_business_id: string; p_items: Json }
        Returns: undefined
      }
      restore_stock: {
        Args: { p_business_id: string; p_items: Json }
        Returns: undefined
      }
    }
    Enums: {
      [_ in never]: never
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
    Enums: {},
  },
} as const

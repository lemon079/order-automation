import {
  LayoutDashboard,
  Package,
  Truck,
  Settings,
  BarChart,
  Zap,
  Shield,
  CheckCircle2,
  Archive,
  Bot,
  LifeBuoy
} from "lucide-react";

// ─── App Identity ─────────────────────────────────────────────────────────────
export const APP_NAME = "OrderAuto";
export const APP_TAGLINE = "Streamline Your Order Workflow";

// Supabase Storage bucket holding business logos, keyed "<business_id>/logo.webp".
export const LOGO_BUCKET = "business-logos";

// Cookie remembering which business the user last opened, so /businesses can
// mark it and the auth redirects can land on it instead of the oldest one.
export const LAST_ACTIVE_BUSINESS_COOKIE = "lastActiveBusiness";

// ─── Routes ──────────────────────────────────────────────────────────────────
export const ROUTES = {
  home: "/",
  businesses: "/businesses",
  dashboard: (orgId: string, businessId: string) => `/org/${orgId}/business/${businessId}/dashboard`,
  orders: (orgId: string, businessId: string) => `/org/${orgId}/business/${businessId}/orders`,
  newOrder: (orgId: string, businessId: string) => `/org/${orgId}/business/${businessId}/orders/new`,
  drivers: (orgId: string, businessId: string) => `/org/${orgId}/business/${businessId}/drivers`,
  products: (orgId: string, businessId: string) => `/org/${orgId}/business/${businessId}/products`,
  support: (orgId: string, businessId: string) => `/org/${orgId}/business/${businessId}/support`,
  analytics: (orgId: string, businessId: string) => `/org/${orgId}/business/${businessId}/analytics`,
  settings: (orgId: string, businessId: string) => `/org/${orgId}/business/${businessId}/settings`,
  agentTest: (orgId: string, businessId: string) => `/org/${orgId}/business/${businessId}/agent-test`,
  signin: "/signin",
  signup: "/signup",
  onboarding: "/onboarding",
  forgotPassword: "/forgot-password",
  resetPassword: "/reset-password",
  // These portals aren't built yet — route to sign-in so landing links don't 404.
  admin: "/signin",
  sales: "/signin",
  warehouse: "/signin",
  dispatch: "/signin",
} as const;

// ─── Onboarding Steps ─────────────────────────────────────────────────────────
export const ONBOARDING_STEPS = [
  { id: 1, label: "Business" },
  { id: 2, label: "Drivers" },
 ] as const;

// ─── Sidebar Navigation ───────────────────────────────────────────────────────
export const IS_AGENT_TEST_ENABLED = process.env.NODE_ENV !== "production";

export const getNavItems = (orgId: string, businessId: string) => [
  { name: "Dashboard", href: ROUTES.dashboard(orgId, businessId), icon: LayoutDashboard },
  { name: "Orders", href: ROUTES.orders(orgId, businessId), icon: Package },
  { name: "Drivers", href: ROUTES.drivers(orgId, businessId), icon: Truck },
  { name: "Support", href: ROUTES.support(orgId, businessId), icon: LifeBuoy },
  { name: "Products", href: ROUTES.products(orgId, businessId), icon: Archive },
  { name: "Analytics", href: ROUTES.analytics(orgId, businessId), icon: BarChart },
  ...(IS_AGENT_TEST_ENABLED
    ? [{ name: "Agent Test", href: ROUTES.agentTest(orgId, businessId), icon: Bot }]
    : []),
];

export const getSystemNavItems = (orgId: string, businessId: string) => [
  
  { name: "Settings", href: ROUTES.settings(orgId, businessId), icon: Settings },
];

// ─── Landing Page — Feature Cards ─────────────────────────────────────────────
export const FEATURE_ITEMS = [
  { key: "realtime", icon: Zap },
  { key: "secure", icon: Shield },
  { key: "tracking", icon: CheckCircle2 },
] as const;

// ─── Order Status Config ──────────────────────────────────────────────────────
export const ORDER_STATUS_CONFIG: Record<
  string,
  { label: string; className: string }
> = {
  pending: {
    label: "Pending",
    className:
      "bg-warning-surface text-warning border-warning-border",
  },
  confirmed: {
    label: "Confirmed",
    className:
      "bg-info-surface text-info border-info-border",
  },
  assigned: {
    label: "Driver Assigned",
    className:
      "bg-primary/10 text-primary border-primary/25",
  },
  picked_up: {
    label: "Picked Up",
    className:
      "bg-primary/10 text-primary border-primary/25",
  },
  in_transit: {
    label: "In Transit",
    className:
      "bg-info-surface text-info border-info-border",
  },
  delivered: {
    label: "Delivered",
    className:
      "bg-success-surface text-success border-success-border",
  },
  cancelled: {
    label: "Cancelled",
    className:
      "bg-destructive-surface text-destructive border-destructive-border",
  },
  needs_attention: {
    label: "Needs Attention",
    className:
      "bg-warning-surface text-warning border-warning-border",
  },
} as const;

// ─── Driver Status Config ─────────────────────────────────────────────────────
export const DRIVER_STATUS_CONFIG: Record<string, string> = {
  active: "bg-success-surface text-success border-success-border",
  busy: "bg-warning-surface text-warning border-warning-border",
  offline: "bg-muted text-muted-foreground border-border",
} as const;

import {
  LayoutDashboard,
  Package,
  ListChecks,
  Truck,
  Users,
  Settings,
  MapPin,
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
  drafts: (orgId: string, businessId: string) => `/org/${orgId}/business/${businessId}/drafts`,
  drivers: (orgId: string, businessId: string) => `/org/${orgId}/business/${businessId}/drivers`,
  // customers: (orgId: string, businessId: string) => `/org/${orgId}/business/${businessId}/customers`,
  products: (orgId: string, businessId: string) => `/org/${orgId}/business/${businessId}/products`,
  support: (orgId: string, businessId: string) => `/org/${orgId}/business/${businessId}/support`,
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
export const getNavItems = (orgId: string, businessId: string) => [
  { name: "Dashboard", href: ROUTES.dashboard(orgId, businessId), icon: LayoutDashboard },
  { name: "Drafts", href: ROUTES.drafts(orgId, businessId), icon: ListChecks },
  { name: "Orders", href: ROUTES.orders(orgId, businessId), icon: Package },
  { name: "Drivers", href: ROUTES.drivers(orgId, businessId), icon: Truck },
  { name: "Support", href: ROUTES.support(orgId, businessId), icon: LifeBuoy },
  // { name: "Customers", href: ROUTES.customers(orgId, businessId), icon: Users },
  { name: "Products", href: ROUTES.products(orgId, businessId), icon: Archive },
  { name: "Agent Test", href: ROUTES.agentTest(orgId, businessId), icon: Bot },
];

export const getSystemNavItems = (orgId: string, businessId: string) => [
  
  { name: "Settings", href: ROUTES.settings(orgId, businessId), icon: Settings },
];

// ─── Landing Page — Portals (Bento Grid) ─────────────────────────────────────
export const PORTAL_ITEMS = [
  {
    key: "sales",
    href: ROUTES.sales,
    icon: LayoutDashboard,
    color: "text-blue-600 bg-blue-100 dark:bg-blue-900/30 dark:text-blue-400",
    gradient: "bg-linear-to-br from-blue-500/5 to-blue-600/10",
    accent: "bg-linear-to-b from-blue-500 to-blue-600",
  },
  {
    key: "warehouse",
    href: ROUTES.warehouse,
    icon: Package,
    color: "text-cyan-600 bg-cyan-100 dark:bg-cyan-900/30 dark:text-cyan-400",
    gradient: "bg-linear-to-br from-cyan-500/5 to-cyan-600/10",
    accent: "bg-linear-to-b from-cyan-500 to-cyan-600",
  },
  {
    key: "dispatch",
    href: ROUTES.dispatch,
    icon: Truck,
    color:
      "text-indigo-600 bg-indigo-100 dark:bg-indigo-900/30 dark:text-indigo-400",
    gradient: "bg-linear-to-br from-indigo-500/5 to-indigo-600/10",
    accent: "bg-linear-to-b from-indigo-500 to-indigo-600",
  },
  {
    key: "driver",
    href: "/driver",
    icon: MapPin,
    color: "text-teal-600 bg-teal-100 dark:bg-teal-900/30 dark:text-teal-400",
    gradient: "bg-linear-to-br from-teal-500/5 to-teal-600/10",
    accent: "bg-linear-to-b from-teal-500 to-teal-600",
  },
  {
    key: "admin",
    href: ROUTES.admin,
    icon: BarChart,
    color:
      "text-slate-600 bg-slate-100 dark:bg-slate-900/30 dark:text-slate-400",
    gradient: "bg-linear-to-br from-slate-500/5 to-slate-600/10",
    accent: "bg-linear-to-b from-slate-500 to-slate-600",
  },
] as const;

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
      "bg-yellow-500/15 text-yellow-700 dark:text-yellow-400 border-yellow-200 dark:border-yellow-800",
  },
  confirmed: {
    label: "Confirmed",
    className:
      "bg-blue-500/15 text-blue-700 dark:text-blue-400 border-blue-200 dark:border-blue-800",
  },
  assigned: {
    label: "Driver Assigned",
    className:
      "bg-purple-500/15 text-purple-700 dark:text-purple-400 border-purple-200 dark:border-purple-800",
  },
  picked_up: {
    label: "Picked Up",
    className:
      "bg-indigo-500/15 text-indigo-700 dark:text-indigo-400 border-indigo-200 dark:border-indigo-800",
  },
  in_transit: {
    label: "In Transit",
    className:
      "bg-sky-500/15 text-sky-700 dark:text-sky-400 border-sky-200 dark:border-sky-800",
  },
  delivered: {
    label: "Delivered",
    className:
      "bg-green-500/15 text-green-700 dark:text-green-400 border-green-200 dark:border-green-800",
  },
  cancelled: {
    label: "Cancelled",
    className:
      "bg-red-500/15 text-red-700 dark:text-red-400 border-red-200 dark:border-red-800",
  },
  needs_attention: {
    label: "Needs Attention",
    className:
      "bg-orange-500/15 text-orange-700 dark:text-orange-400 border-orange-200 dark:border-orange-800 animate-pulse",
  },
} as const;

// ─── Driver Status Config ─────────────────────────────────────────────────────
export const DRIVER_STATUS_CONFIG: Record<string, string> = {
  active: "bg-green-500/10 text-green-600 border-green-500/20",
  busy: "bg-orange-500/10 text-orange-600 border-orange-500/20",
  offline: "bg-gray-500/10 text-gray-600 border-gray-500/20",
} as const;

// ─── Customer Status Config ───────────────────────────────────────────────────
export const CUSTOMER_STATUS_CONFIG: Record<string, string> = {
  active: "bg-green-500/10 text-green-600 border-green-500/20",
  inactive: "bg-gray-500/10 text-gray-600 border-gray-500/20",
} as const;

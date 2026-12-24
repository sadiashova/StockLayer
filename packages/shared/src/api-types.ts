// Response shapes shared by the API and the web app.

/** Every error response from the API has this shape. */
export interface ApiErrorBody {
  error: {
    /** Stable machine-readable code, e.g. "ORG_EMAIL_TAKEN". */
    code: string;
    /** Human-readable message, safe to show to the user. */
    message: string;
    /** Per-field messages for forms, e.g. { "owner.email": "..." }. */
    fields?: Record<string, string>;
  };
  requestId?: string;
}

export interface SubscriptionSummary {
  status: 'TRIALING' | 'ACTIVE' | 'EXPIRED';
  /** EXPIRED when a trial has ended but the stored status still says TRIALING. */
  effectiveStatus: 'TRIALING' | 'ACTIVE' | 'EXPIRED';
  planCode: string;
  planName: string;
  limits: { users: number; warehouses: number; products: number };
  trialEndsAt: string | null;
  trialDaysLeft: number | null;
  showTrialReminder: boolean;
  /** True when the organization may only read data (trial ended without payment). */
  readOnly: boolean;
  currentPeriodEnd: string | null;
  pendingPlanCode: string | null;
  pendingEffectiveAt: string | null;
}

export interface MeResponse {
  user: { id: string; email: string; name: string; emailVerified: boolean; isSuperAdmin: boolean };
  organization: { id: string; name: string; status: 'ACTIVE' | 'SUSPENDED' } | null;
  role: { key: string; name: string; rank: number } | null;
  permissions: string[];
  subscription: SubscriptionSummary | null;
}

export interface Paginated<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
}

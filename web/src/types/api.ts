export interface Service {
    id: string;
    name: string;
    url: string;
    icon?: string;
    description?: string;
    service_type?: string;
    health_check_method: string;
    expected_status_codes: number[];
    timeout: number;
    created_at: string;
    updated_at: string;
    is_active: boolean;
    is_builtin?: boolean;
    builtin_key?: string;
    current_status?:
        | "online"
        | "offline"
        | "degraded"
        | "maintenance"
        | "unknown";
    last_check?: string;
    response_time?: number;
    status_code?: number;
    last_error?: string;
    /** Built-ins only: proxied requests that failed in the last 10 minutes. */
    recent_failures?: number;
    last_failure_at?: string;
}

export interface CreateServiceRequest {
    name: string;
    url: string;
    icon?: string;
    description?: string;
    service_type?: string;
    health_check_method?: string;
    expected_status_codes?: number[];
    timeout?: number;
}

export interface UpdateServiceRequest {
    name?: string;
    url?: string;
    icon?: string;
    description?: string;
    service_type?: string;
    health_check_method?: string;
    expected_status_codes?: number[];
    timeout?: number;
    is_active?: boolean;
}

// Budget Types

export interface PriorityGroup {
    id: string;
    name: string;
    description: string;
}

export interface Category {
    id: string;
    name: string;
    color?: string;
    icon?: string;
    is_active: boolean;
}

export interface Tag {
    id: string;
    name: string;
    color?: string;
}

// A share of an expense the owner fronted for someone else (corefinance#35).
export interface ExpenseShare {
    id: string;
    name: string;
    amount: string | number;
    paid: boolean;
    income_id?: string;
}

export interface ExpenseShareInput {
    // An existing share keeps its id; a new one may leave it out.
    id?: string;
    name: string;
    amount: number;
}

export interface Expense {
    id: string;
    description: string;
    amount: number;
    currency: string;
    exchange_rate?: string | number;
    amount_php?: string | number;
    rate_date?: string;
    // The owner set this conversion themselves (corefinance ADR-0007).
    own_rate?: boolean;
    category_id?: string;
    expense_date: string;
    // When it happened (corefinance#28): a UTC moment, or null for a record
    // without a time.
    occurred_at?: string | null;
    notes?: string;
    priority: "need" | "want" | "savings";
    status: "pending" | "posted" | "skipped";
    is_debt: boolean;
    source_rule_id?: string;
    created_at: string;
    updated_at: string;
    // Shares the owner fronted (corefinance#35); paid ones are linked to a
    // reimbursement income. The totals are in the expense's currency.
    shares?: ExpenseShare[];
    paid_back?: string | number;
    still_owed?: string | number;
    owner_cost?: string | number;
}

export interface CreateTagRequest {
    name: string;
    color?: string;
}

export interface UpdateTagRequest {
    name: string;
    color?: string;
}

export interface CreateExpenseRequest {
    description: string;
    amount: number;
    currency: string;
    category_id?: string;
    expense_date: string;
    // HH:mm in the owner's timezone; omit for no time (corefinance#28).
    time?: string;
    notes?: string;
    priority: "need" | "want" | "savings";
    status: "pending" | "posted" | "skipped";
    is_debt: boolean;
    source_rule_id?: string;
    // The shares the owner fronted (corefinance#35), in the expense's
    // currency.
    shares?: ExpenseShareInput[];
}

export interface UpdateExpenseRequest {
    description?: string;
    amount?: number;
    currency?: string;
    category_id?: string;
    expense_date?: string;
    // HH:mm in the owner's timezone; omit for no time (corefinance#28).
    time?: string;
    notes?: string;
    priority?: "need" | "want" | "savings";
    status?: "pending" | "posted" | "skipped";
    is_debt?: boolean;
    source_rule_id?: string;
    // The full new list; an empty list removes the unpaid shares.
    shares?: ExpenseShareInput[];
}

export interface SetSharePaidRequest {
    paid: boolean;
    // The reimbursement income's date, YYYY-MM-DD; absent means today.
    date?: string;
}

export interface ExpenseFilters {
    start_date?: string;
    end_date?: string;
    category_id?: string;
}

// Pagination Types

export interface OffsetPagination {
    total: number;
    page: number;
    page_size: number;
    totalPages: number;
    hasMore: boolean;
}

export interface PaginatedResponse<T> {
    data: T[];
    pagination: OffsetPagination;
}

export interface PaginationParams {
    page?: number;
    page_size?: number;
}

export interface Income {
    id: string;
    amount: number;
    currency: string;
    exchange_rate?: string | number;
    amount_php?: string | number;
    rate_date?: string;
    // The owner set this conversion themselves (corefinance ADR-0007).
    own_rate?: boolean;
    date: string;
    occurred_at?: string | null;
    description?: string;
    category_id?: string;
    notes?: string;
    priority: "need" | "want" | "savings";
    status: "pending" | "posted" | "skipped";
    source_rule_id?: string;
    created_at: string;
    updated_at: string;
}

export interface RecurringIncomeWithNextDate {
    id: string;
    amount: number;
    currency: string;
    description: string;
    recurring_type: string;
    start_date: string;
    end_date?: string;
    created_at: string;
    updated_at: string;
}

export interface RecurringExpenseRule {
    id: string;
    amount: number;
    currency: string;
    description: string;
    category_id?: string | null;
    notes?: string;
    recurring_type: string;
    start_date: string;
    end_date?: string;
    priority: string;
    is_active: boolean;
    created_at: string;
    updated_at: string;
}

export interface RecurringSummary {
    total_recurring_income: number;
    total_recurring_expenses: number;
    net_recurring_cash_flow: number;
    recurring_income_count: number;
    recurring_expense_count: number;
}

export interface CreateIncomeRequest {
    amount: number;
    currency: string;
    date: string;
    // HH:mm in the owner's timezone; omit for no time (corefinance#28).
    time?: string;
    description?: string;
    category_id?: string;
    notes?: string;
    priority?: "need" | "want" | "savings";
    status?: "pending" | "posted" | "skipped";
    source_rule_id?: string;
}

export interface UpdateIncomeRequest {
    amount?: number;
    currency?: string;
    date?: string;
    // HH:mm in the owner's timezone; omit for no time (corefinance#28).
    time?: string;
    description?: string;
    category_id?: string;
    notes?: string;
    priority?: "need" | "want" | "savings";
    status?: "pending" | "posted" | "skipped";
    source_rule_id?: string;
}

export interface SummaryStats {
    total_incomes: number;
    total_reimbursements: number;
    total_expenses: number;
    expense_count: number;
    income_count: number;
}

export interface CategoryBreakdown {
    category_id: string;
    category_name: string;
    category_color?: string;
    expense_count: number;
    total_amount: number;
}

export interface TrendItem {
    month: string;
    total_expenses: number;
    total_incomes: number;
    total_reimbursements: number;
}

// Auth Types

export type UserRole = "guest" | "user" | "admin";

export interface User {
    id: string;
    email: string;
    role: UserRole;
    created_at: string;
    // Only in the list of users, for one being deleted: when their data goes,
    // whether that has started, and the services that haven't finished.
    delete_after?: string;
    erasing?: boolean;
    waiting_for?: string;
}

export interface LoginRequest {
    email: string;
    password: string;
    remember_me?: boolean;
}

export interface RegisterRequest {
    email: string;
    password: string;
}

export interface CreateUserRequest {
    email: string;
    password: string;
    role: UserRole;
}

export interface UpdateUserRequest {
    email?: string;
    password?: string;
    role?: UserRole;
}

// Budget Analytics Types

export interface SavingsRateResponse {
    total_incomes: number;
    total_reimbursements: number;
    total_expenses: number;
    savings_rate: number;
}

export interface SpendingVelocityResponse {
    avg_monthly_spending: number;
    months_with_data: number;
}

export interface UpcomingBill {
    id: string;
    description: string;
    amount: number;
    currency: string;
    recurring_type: string;
    start_date: string;
    end_date: string;
    category_id: string;
    notes: string;
    priority: string;
    is_active: boolean;
    created_at: string;
    updated_at: string;
    category_name: string;
    category_color: string;
}

export type UpcomingBillsResponse = UpcomingBill[];

// Financial Health Types

export interface FiftyThirtyTwentyResponse {
    total_incomes: number;
    total_reimbursements: number;
    total_expenses: number;
    needs: number;
    wants: number;
    savings: number;
    needs_pct: number;
    wants_pct: number;
    savings_pct: number;
}

export interface MonthOverMonthItem {
    month: string;
    total_amount: number;
}

export type MonthOverMonthResponse = MonthOverMonthItem[];

export interface CurrentTotalMoneyResponse {
    total_money: number;
    committed: number;
    average_daily_spend: number;
    runway_days: number | null;
}

export type BudgetPeriod = "day" | "week" | "month";

export interface CashFlowBucket {
    start_date: string;
    end_date: string;
    income: number;
    spent: number;
    net: number;
}

export interface CashFlowResponse {
    bucket: BudgetPeriod;
    buckets: CashFlowBucket[];
}

export interface PeriodBudgetResponse {
    period: BudgetPeriod;
    start_date: string;
    end_date: string;
    funded: number;
    projected_income: number;
    spent: number;
    bills_still_due: number;
    left: number;
    safe_to_spend_per_day: number | null;
    previous_period_start: string;
    previous_period_end: string;
    previous_spent_to_point: number;
    previous_spent_total: number;
}

export interface IncomeOccurrence {
    id: string;
    source_income_id: string;
    source_rule_id?: string;
    amount: number;
    currency: string;
    date: string;
    description?: string;
    recurring_type?: 'daily' | 'weekly' | 'monthly' | null;
    status: string;
    is_virtual: boolean;
    is_skipped: boolean;
}

// Category Budget Types (not yet implemented in corefinance)

export interface CategoryBudget {
    id: string;
    category_id: string;
    month: string;
    budget_amount: number;
}

export interface CategoryBudgetWithVariance {
    category_id: string;
    category_name: string;
    category_color?: string;
    budget_amount: number;
    spent_amount: number;
    variance?: number;
    percentage: number;
    transaction_count: number;
}

export interface CreateCategoryBudgetRequest {
    category_id: string;
    month: string;
    budget_amount: number;
}

export interface UpdateCategoryBudgetRequest {
    budget_amount?: number;
}

// Subscription type (used by skip dialog, backed by recurring expenses)
export interface SubscriptionItem {
    id: string;
    description: string;
    amount: number;
    currency: string;
    recurring_type: string;
    category_name?: string;
    next_due_date: string;
}

export interface SubscriptionsResponse {
    subscriptions: SubscriptionItem[];
    count: number;
    total_monthly: number;
}

export interface MerchantAnalysisItem {
    name: string;
    total_spent: number;
    count: number;
    average_amount: number;
    percentage: number;
}

export interface MerchantAnalysisResponse {
    merchants: MerchantAnalysisItem[];
    unique_merchant_count: number;
    total_spent: number;
}

export interface HealthScoreResponse {
    score: number;
    status: "excellent" | "good" | "fair" | "poor";
    savings_rate: number;
    debt_to_income: number;
    emergency_fund_months: number;
    factor_scores: {
        savings_rate: number;
        debt_to_income: number;
        emergency_fund: number;
    };
    recommendations: string[];
}

export interface WeekdayPatternResponse {
    day: string;
    total_amount: number;
    count: number;
}

export interface SkipIncomeRequest {
    id: string;
}

export interface SkipExpenseRequest {
    id: string;
}

// Database backups (ADR-0006): files in the gateway's backup folder.
export type BackupKind = "nightly" | "manual";

export interface Backup {
    name: string;
    kind: BackupKind;
    taken_at: string;
    size_bytes: number;
    server_major: number;
}

export interface BackupFailure {
    failed_at: string;
    kind: BackupKind;
    error: string;
}

// API keys (admin): gateway-issued keys and the scopes a key may carry.
export type ScopeLevel = "read" | "write" | "admin";

export interface ScopeCatalogService {
    // the name scopes use, e.g. "coreban"
    name: string;
    // the name the app shows, e.g. "Kanban"
    label: string;
    // each level and the exact scopes that give it, as the gateway says
    levels: { level: ScopeLevel; scopes: string[] }[];
}

export interface ScopeCatalog {
    services: ScopeCatalogService[];
    // the scope that covers everything, gateway management included
    admin: string;
}

export interface ApiKey {
    id: string;
    key_prefix: string;
    label: string;
    scopes: string[];
    created_at: string;
    expires_at?: string;
    owner_user_id?: string;
    last_used_at?: string;
    revoked_at?: string;
}

// The key as created: `key` is the plaintext, shown this once.
export interface CreatedApiKey extends ApiKey {
    key: string;
}

export interface CreateApiKeyRequest {
    label: string;
    scopes: string[];
    expires_at?: string;
}

export interface BackupsStatus {
    // false when the gateway has no owner connection (MIGRATION_URL)
    configured: boolean;
    running: boolean;
    backups: Backup[];
    // the last failed backup since the last success, if any
    last_failure: BackupFailure | null;
}


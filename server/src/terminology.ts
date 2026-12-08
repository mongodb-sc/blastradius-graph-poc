// Synthetic enterprise terminology for the POC (fictional, not sourced from any real organisation).

export const BUSINESS_UNITS = [
  'Asset Servicing',
  'Clearance & Collateral',
  'Treasury Services',
  'Wealth Management',
  'Markets & Trading',
  'Corporate Trust',
  'Digital Assets',
  'Enterprise Technology',
  'Risk & Compliance',
  'Finance & Controllership',
] as const;

export const BU_SLUG: Record<string, string> = {
  'Asset Servicing': 'asv',
  'Clearance & Collateral': 'ccm',
  'Treasury Services': 'trs',
  'Wealth Management': 'wlm',
  'Markets & Trading': 'mkt',
  'Corporate Trust': 'crt',
  'Digital Assets': 'dga',
  'Enterprise Technology': 'ent',
  'Risk & Compliance': 'rsk',
  'Finance & Controllership': 'fin',
};

export const APP_DOMAINS: Record<string, string[]> = {
  'Asset Servicing': ['Custody', 'Fund Accounting', 'Corporate Actions', 'Income Processing', 'NAV Calculation'],
  'Clearance & Collateral': ['Collateral', 'Margin', 'Tri-Party Repo', 'Settlement', 'Securities Lending'],
  'Treasury Services': ['Payments', 'Wire Transfer', 'Cash Management', 'Liquidity', 'FX Settlement'],
  'Wealth Management': ['Client Portfolio', 'Advisor Desktop', 'Trust Accounting', 'Statement'],
  'Markets & Trading': ['Order Routing', 'Pricing', 'Trade Capture', 'Market Data', 'FX Trading'],
  'Corporate Trust': ['Bond Administration', 'Paying Agent', 'Escrow', 'Debt Servicing'],
  'Digital Assets': ['Token Custody', 'Wallet', 'Ledger Bridge', 'Digital Settlement'],
  'Enterprise Technology': ['Identity', 'API Gateway', 'Observability', 'Integration Bus', 'Batch Scheduler'],
  'Risk & Compliance': ['AML Screening', 'KYC', 'Sanctions', 'Trade Surveillance', 'Regulatory Reporting'],
  'Finance & Controllership': ['General Ledger', 'Reconciliation', 'Billing', 'Fee Calculation'],
};

export const APP_SUFFIXES = ['Gateway', 'Engine', 'Hub', 'Platform', 'Service', 'Portal', 'Orchestrator', 'Vault', 'Bridge', 'Monitor'];

export const CRITICALITY = ['Tier 0', 'Tier 1', 'Tier 2', 'Tier 3'] as const;
export const CRITICALITY_LABEL: Record<string, string> = {
  'Tier 0': 'Mission Critical',
  'Tier 1': 'Business Critical',
  'Tier 2': 'Important',
  'Tier 3': 'Standard',
};
export const CRITICALITY_WEIGHT: Record<string, number> = { 'Tier 0': 2, 'Tier 1': 1.5, 'Tier 2': 1, 'Tier 3': 0.5 };

export const DATA_CLASSIFICATIONS = ['Public', 'Internal', 'Confidential', 'Highly Confidential', 'Restricted (MNPI)'] as const;
export const CLASSIFICATION_WEIGHT: Record<string, number> = {
  Public: 0,
  Internal: 0.5,
  Confidential: 1,
  'Highly Confidential': 2,
  'Restricted (MNPI)': 3,
};

export const DATA_CATEGORIES = [
  'Client PII',
  'Account Balances',
  'Trade Settlement',
  'Payment Instructions',
  'Card Data (PCI)',
  'Positions & Holdings',
  'MNPI',
  'General Ledger',
  'Employee Data',
  'Reference Data',
];

export const REGULATORY_SCOPES = ['SOX', 'GLBA', 'GDPR', 'PCI-DSS', 'DORA', 'SEC 17a-4', 'FFIEC'];

export const ENVIRONMENTS = ['PROD', 'UAT', 'DR'] as const;

export const SITES = ['nyc', 'pit', 'lon', 'pun', 'chn', 'dub', 'sgp'];

export const SERVICE_NOUNS = [
  'position',
  'settlement',
  'ledger',
  'auth',
  'pricing',
  'report',
  'recon',
  'notification',
  'order',
  'account',
  'client',
  'trade',
  'cash',
  'fx',
  'statement',
  'entitlement',
  'instruction',
  'valuation',
  'collateral',
  'payment',
];
export const SERVICE_SUFFIXES = ['api', 'svc', 'worker', 'gateway', 'processor', 'adapter', 'scheduler'];

export const FIRST_NAMES = [
  'Avery', 'Jordan', 'Morgan', 'Riley', 'Casey', 'Quinn', 'Rowan', 'Skyler', 'Harper', 'Emerson',
  'Priya', 'Arjun', 'Mei', 'Hiro', 'Elena', 'Mateo', 'Aisha', 'Omar', 'Sofia', 'Liam',
  'Noah', 'Olivia', 'Ethan', 'Grace', 'Ravi', 'Ananya', 'Kenji', 'Lucia', 'Tomas', 'Fatima',
];
export const LAST_NAMES = [
  'Hartley', 'Okafor', 'Lindqvist', 'Moreau', 'Castellano', 'Nakamura', 'Patel', 'Iyer', 'Brennan', 'Volkov',
  'Adeyemi', 'Schultz', 'Delgado', 'Fitzgerald', 'Rahman', 'Kowalski', 'Haddad', 'Novak', 'Chen', 'Duarte',
];

export const TITLES = [
  'Software Engineer',
  'Senior Software Engineer',
  'Site Reliability Engineer',
  'Database Administrator',
  'Operations Analyst',
  'Application Owner',
  'Platform Engineer',
  'Security Analyst',
  'Production Support Lead',
  'Business Analyst',
];

export const OFFICE_LOCATIONS: { city: string; country: string }[] = [
  { city: 'New York', country: 'US' },
  { city: 'Pittsburgh', country: 'US' },
  { city: 'London', country: 'GB' },
  { city: 'Pune', country: 'IN' },
  { city: 'Chennai', country: 'IN' },
  { city: 'Dublin', country: 'IE' },
  { city: 'Singapore', country: 'SG' },
];

export const SUSPICIOUS_LOCATIONS: { city: string; country: string }[] = [
  { city: 'Lagos', country: 'NG' },
  { city: 'Bucharest', country: 'RO' },
  { city: 'Sao Paulo', country: 'BR' },
  { city: 'Minsk', country: 'BY' },
  { city: 'Hanoi', country: 'VN' },
  { city: 'Tehran', country: 'IR' },
];

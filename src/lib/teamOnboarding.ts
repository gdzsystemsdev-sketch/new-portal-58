/* Local-only data layer for Team Onboarding. Stores the applicant in the
   shared snapshot store (minicookies_snapshot in localStorage, baselined by
   src/data/projectSnapshot.json) under the team_onboarding table.
   Zero Supabase calls, zero network requests. */

import { readTable, writeTable } from '@/lib/snapshotStore';
import { safeTrim } from '@/lib/strings';

export const TEAM_ROLES = [
  'Account Manager',
  'Stream Chatter',
  'Off-Platform Chatter',
  'Personal Coach',
  'Profile Operator',
  'Tech Support',
] as const;
export type TeamRole = (typeof TEAM_ROLES)[number];

export const TIMEZONES = [
  'UTC', 'GMT', 'CET', 'EET',
  'EST', 'EDT', 'CST', 'CDT', 'MST', 'MDT', 'PST', 'PDT',
  'AKST', 'HST', 'BRT', 'ART', 'WAT', 'CAT', 'EAT',
  'IST', 'GST', 'SGT', 'HKT', 'JST', 'KST',
  'AWST', 'ACST', 'AEST', 'NZST',
];

export type TeamMemberStatus = 'draft' | 'pending' | 'approved' | 'rejected';

/* ---------- Pay structure ---------- */

export const PAY_STRUCTURE_TYPES = ['hourly', 'commission', 'flat'] as const;
export type PayStructureType = (typeof PAY_STRUCTURE_TYPES)[number];

export const PAY_STRUCTURE_LABELS: Record<PayStructureType, string> = {
  hourly: 'Hourly Rate',
  commission: 'Commission %',
  flat: 'Flat Fee',
};

export interface PayStructure {
  type: PayStructureType;
  hourlyRate: number;
  commissionPct: number;
  flatFee: number;
  currency: string;
  notes: string;
}

export const EMPTY_PAY_STRUCTURE: PayStructure = {
  type: 'hourly',
  hourlyRate: 0,
  commissionPct: 0,
  flatFee: 0,
  currency: 'USD',
  notes: '',
};

/* ---------- Promotion history ---------- */

export interface PromotionEntry {
  id: string;
  /** Strict dd/mm/yyyy. */
  date: string;
  title: string;
  roles: string[];
  assignedModels: string[];
  pay: PayStructure | null;
  note: string;
}

export interface TeamOnboardingRecord {
  id: string;
  fullName: string;
  requestedRole: TeamRole | '';
  location: string;
  timezone: string;
  telegram: string;
  whatsapp: string;
  discord: string;
  status: TeamMemberStatus;
  /** Actual granted roles — stays empty until an Admin approves. */
  roles: string[];
  /** Optional per-member permission overrides, e.g. 'can-issue-payouts'. */
  permissions: string[];
  /** Creator ids this member is assigned to. */
  assignedModels: string[];
  pay: PayStructure | null;
  /** Newest-first audit trail of approvals, promotions and access changes. */
  promotionHistory: PromotionEntry[];
  /** Strict dd/mm/yyyy. */
  submittedAt: string;
  adminNote: string;
  created_at: string;
  updated_at: string;
}

function asRecord(raw: unknown): Record<string, unknown> {
  return raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
}

export function fmtDMY(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return (
    String(date.getDate()).padStart(2, '0') +
    '/' +
    String(date.getMonth() + 1).padStart(2, '0') +
    '/' +
    date.getFullYear()
  );
}

export function todayDdMmYyyy(): string {
  return fmtDMY(new Date().toISOString());
}

function stringList(source: Record<string, unknown>, key: string): string[] {
  const value = source[key];
  return Array.isArray(value) ? value.map((entry) => safeTrim(entry)).filter(Boolean) : [];
}

function normalizePay(raw: unknown): PayStructure | null {
  const source = asRecord(raw);
  if (Object.keys(source).length === 0) return null;
  const type = PAY_STRUCTURE_TYPES.find((entry) => entry === source.type) ?? 'hourly';
  const num = (value: unknown): number =>
    typeof value === 'number' && Number.isFinite(value) ? value : 0;
  return {
    type,
    hourlyRate: num(source.hourlyRate),
    commissionPct: num(source.commissionPct),
    flatFee: num(source.flatFee),
    currency: safeTrim(source.currency) || 'USD',
    notes: safeTrim(source.notes),
  };
}

export function paySummary(pay: PayStructure | null): string {
  if (!pay) return 'Not set';
  const currency = pay.currency || 'USD';
  if (pay.type === 'commission') return `${pay.commissionPct}% commission`;
  if (pay.type === 'flat') return `${currency} ${pay.flatFee} flat fee`;
  return `${currency} ${pay.hourlyRate} / hour`;
}

function newPromotionId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return 'promo-' + Math.random().toString(36).slice(2) + Date.now().toString(36);
}

function normalizePromotionEntry(raw: unknown): PromotionEntry | null {
  const source = asRecord(raw);
  if (!safeTrim(source.id)) return null;
  const pay = normalizePay(source.pay);
  return {
    id: safeTrim(source.id),
    date: safeTrim(source.date),
    title: safeTrim(source.title),
    roles: stringList(source, 'roles'),
    assignedModels: stringList(source, 'assignedModels'),
    pay,
    note: safeTrim(source.note),
  };
}

export function normalizeTeamRecord(raw: unknown): TeamOnboardingRecord {
  const source = asRecord(raw);
  const now = new Date().toISOString();
  const status = (['draft', 'pending', 'approved', 'rejected'] as const).find(
    (entry) => entry === source.status
  );
  return {
    id: safeTrim(source.id) || 'team-applicant',
    fullName: safeTrim(source.fullName),
    requestedRole: TEAM_ROLES.find((role) => role === source.requestedRole) ?? '',
    location: safeTrim(source.location),
    timezone: safeTrim(source.timezone),
    telegram: safeTrim(source.telegram),
    whatsapp: safeTrim(source.whatsapp),
    discord: safeTrim(source.discord),
    status: status ?? 'draft',
    roles: stringList(source, 'roles'),
    permissions: stringList(source, 'permissions'),
    assignedModels: stringList(source, 'assignedModels'),
    pay: normalizePay(source.pay),
    promotionHistory: Array.isArray(source.promotionHistory)
      ? source.promotionHistory
          .map((entry) => normalizePromotionEntry(entry))
          .filter((entry): entry is PromotionEntry => entry !== null)
      : [],
    submittedAt: safeTrim(source.submittedAt),
    adminNote: safeTrim(source.adminNote),
    created_at: safeTrim(source.created_at) || now,
    updated_at: safeTrim(source.updated_at) || now,
  };
}

export function loadTeamMember(): TeamOnboardingRecord | null {
  const row = readTable<Record<string, unknown>>('team_onboarding')[0];
  return row ? normalizeTeamRecord(row) : null;
}

export function saveTeamMember(patch: Partial<TeamOnboardingRecord>): TeamOnboardingRecord {
  const now = new Date().toISOString();
  const base = loadTeamMember();
  const next = normalizeTeamRecord({
    ...(base ?? {}),
    ...patch,
    id: base?.id || 'team-applicant',
    created_at: base?.created_at || now,
    updated_at: now,
  });
  writeTable('team_onboarding', [next as unknown as Record<string, unknown>]);
  return next;
}

/** Reopens a pending/rejected application as an editable draft. */
export function reopenTeamApplication(): TeamOnboardingRecord {
  return saveTeamMember({ status: 'draft' });
}

/* ---------- Admin team management (all snapshot-based) ---------- */

export function loadTeamRecords(): TeamOnboardingRecord[] {
  return readTable<Record<string, unknown>>('team_onboarding').map((row) => normalizeTeamRecord(row));
}

function updateRecordById(id: string, patch: Partial<TeamOnboardingRecord>): TeamOnboardingRecord | null {
  const rows = readTable<Record<string, unknown>>('team_onboarding');
  const index = rows.findIndex((row) => safeTrim(asRecord(row).id) === id);
  if (index < 0) return null;
  const now = new Date().toISOString();
  const next = normalizeTeamRecord({
    ...asRecord(rows[index]),
    ...patch,
    id,
    updated_at: now,
  });
  const nextRows = [...rows];
  nextRows[index] = next as unknown as Record<string, unknown>;
  writeTable('team_onboarding', nextRows);
  return next;
}

export function approveTeamMember(
  id: string,
  roles: string[],
  assignedModels: string[],
  pay: PayStructure,
  note = ''
): TeamOnboardingRecord | null {
  const base = loadTeamRecords().find((row) => row.id === id);
  if (!base) return null;
  const entry: PromotionEntry = {
    id: newPromotionId(),
    date: todayDdMmYyyy(),
    title: 'Approved & onboarded',
    roles,
    assignedModels,
    pay,
    note,
  };
  return updateRecordById(id, {
    status: 'approved',
    roles,
    assignedModels,
    pay,
    adminNote: note,
    promotionHistory: [entry, ...base.promotionHistory],
  });
}

export function rejectTeamMember(id: string, note = ''): TeamOnboardingRecord | null {
  return updateRecordById(id, { status: 'rejected', adminNote: note });
}

export function updateTeamMemberAccess(
  id: string,
  roles: string[],
  assignedModels: string[],
  pay: PayStructure,
  note = '',
  permissions: string[] = []
): TeamOnboardingRecord | null {
  const base = loadTeamRecords().find((row) => row.id === id);
  if (!base) return null;
  const entry: PromotionEntry = {
    id: newPromotionId(),
    date: todayDdMmYyyy(),
    title: 'Roles & access updated',
    roles,
    assignedModels,
    pay,
    note,
  };
  return updateRecordById(id, {
    roles,
    assignedModels,
    pay,
    permissions,
    promotionHistory: [entry, ...base.promotionHistory],
  });
}

export type UserRole = 'manager' | 'listing_agent' | 'rehab_manager';
export type UserStatus = 'invited' | 'active' | 'deactivated';

export interface Profile { id: string; email: string | null; full_name: string | null; role: UserRole; status: UserStatus; counties: string[] }

export type PropertyStatus = 'no_opportunity' | 'active_opportunity' | 'purchased' | 'sold' | 'lost';
export interface PropertyRow {
  id: string; street: string; unit: string | null; city: string; state: string; zip: string | null;
  apn: string | null; county: string | null; owner_name: string | null; opportunities: string[]; status: PropertyStatus;
}
export interface AddPropertyResult { status: 'created' | 'exists'; property_id: string; matched_on?: 'address' | 'apn' }

export const displayName = (p: { full_name?: string | null; email?: string | null } | null | undefined): string => (p?.full_name?.trim() || p?.email || '');

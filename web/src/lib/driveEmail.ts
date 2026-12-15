import { supabase } from './supabase';
import { fmtTime } from './dates';

/** A drive log row, as much as the email needs. */
export interface DriveForEmail { name: string; drive_date: string; driven_by: string | null; crew_on_site: boolean; time_driven: string; notes: string | null; photos_url: string | null; doc_url: string | null; opportunity_id: string | null }

const local = (d: string) => new Date(d.length === 10 ? d + 'T00:00:00' : d);
const daysBetween = (a: string, b: Date) => Math.round((b.getTime() - local(a).getTime()) / 86400000);

export interface DriveEmail { to: string[]; toNames: string[]; subject: string; body: string; missingEmails: string[]; notes: string[] }

/** Builds the plain-text drive update plus its recipients: the rehab manager, the opportunity owner and the
 *  investors linked to the opportunity. Nothing is stored. */
export async function buildDriveEmail(drive: DriveForEmail, propertyId: string, drivenByName: string): Promise<DriveEmail> {
  const { data: prop } = await supabase.from('properties').select('street,city,state,zip').eq('id', propertyId).maybeSingle();
  const p = prop as { street: string | null; city: string | null; state: string | null; zip: string | null } | null;
  const shortAddr = p ? [p.street, p.city].filter(Boolean).join(', ') : '';
  const address = p ? [p.street, [p.city, [p.state, p.zip].filter(Boolean).join(' ')].filter(Boolean).join(', ')].filter(Boolean).join(', ') : '';

  // the rehab for this drive's opportunity, or the property's newest rehab when the drive is for the whole property
  let rq = supabase.from('rehabs').select('opportunity_id,manager_contact_id,crew_contact_id,start_date,orig_end_date,ext_end_date,created_at');
  rq = drive.opportunity_id ? rq.eq('opportunity_id', drive.opportunity_id) : rq.eq('property_id', propertyId);
  const { data: rhs } = await rq.order('created_at', { ascending: false }).limit(1);
  const rh = ((rhs ?? [])[0] ?? null) as { opportunity_id: string; manager_contact_id: string | null; crew_contact_id: string | null; start_date: string | null; orig_end_date: string | null; ext_end_date: string | null } | null;
  let oppId = drive.opportunity_id ?? rh?.opportunity_id ?? null;
  if (!oppId) { // no rehab yet: use the property's newest opportunity
    const { data: lo } = await supabase.from('opportunities').select('id').eq('property_id', propertyId).order('created_at', { ascending: false }).limit(1);
    oppId = ((lo ?? [])[0] as { id: string } | undefined)?.id ?? null;
  }

  const { data: opp } = oppId ? await supabase.from('opportunities').select('owner_id,investor_id').eq('id', oppId).maybeSingle() : { data: null };
  const o = opp as { owner_id: string | null; investor_id: string | null } | null;

  const contactIds = [rh?.manager_contact_id, rh?.crew_contact_id].filter(Boolean) as string[];
  const { data: cons } = contactIds.length ? await supabase.from('contacts').select('id,name,email').in('id', contactIds) : { data: [] };
  const cmap = new Map(((cons ?? []) as { id: string; name: string; email: string | null }[]).map((c) => [c.id, c]));
  const mgr = rh?.manager_contact_id ? cmap.get(rh.manager_contact_id) : undefined;
  const crew = rh?.crew_contact_id ? cmap.get(rh.crew_contact_id) : undefined;

  const profIds: string[] = [];
  if (o?.owner_id) profIds.push(o.owner_id);
  if (o?.investor_id) {
    const { data: mem } = await supabase.from('investor_members').select('profile_id').eq('investor_id', o.investor_id);
    for (const m of (mem ?? []) as { profile_id: string }[]) profIds.push(m.profile_id);
  }
  const { data: profs } = profIds.length ? await supabase.from('profiles').select('id,email,full_name').in('id', profIds) : { data: [] };
  const people = ((profs ?? []) as { email: string | null; full_name: string | null }[]).map((x) => ({ name: x.full_name || x.email || 'User', email: x.email }));
  const all = [...(mgr ? [{ name: mgr.name, email: mgr.email }] : []), ...people];
  const to = Array.from(new Set(all.map((x) => (x.email ?? '').trim()).filter((e) => e.includes('@'))));
  const toNames = Array.from(new Set(all.filter((x) => (x.email ?? '').includes('@')).map((x) => x.name)));
  const missingEmails = Array.from(new Set(all.filter((x) => !(x.email ?? '').includes('@')).map((x) => x.name)));

  const notes: string[] = [];
  if (missingEmails.length) notes.push('No email on file for ' + missingEmails.join(', ') + '.');
  if (!rh) notes.push('No rehab found, so no rehab manager.');
  else if (!mgr) notes.push('The rehab has no rehab manager set.');
  if (!oppId) notes.push('No opportunity found, so no owner or investors.');
  else if (!o?.owner_id) notes.push('The opportunity has no owner set.');
  if (oppId && !o?.investor_id) notes.push('No investor is linked to the opportunity.');

  const first = (drivenByName || '').trim().split(/\s+/)[0] || 'Unknown';
  const end = rh ? rh.ext_end_date ?? rh.orig_end_date : null;
  const shortDate = (d: string | null | undefined) => (d ? local(d).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : '—');
  const when = local(drive.drive_date).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  const crewTxt = drive.crew_on_site ? 'YES' + (crew ? ` (${crew.name})` : '') : 'NO';
  const link = typeof window !== 'undefined' ? `${window.location.origin}/properties/${propertyId}` : '';
  const dayNo = rh?.start_date && local(rh.start_date) <= local(drive.drive_date) ? ` (Day ${daysBetween(rh.start_date, local(drive.drive_date)) + 1})` : '';
  const left = end ? daysBetween(drive.drive_date, local(end)) : null;
  const leftTxt = left === null ? '' : left > 0 ? ` • ${left} day${left === 1 ? '' : 's'} remaining` : left === 0 ? ' • due that day' : ` • ${-left} day${left === -1 ? '' : 's'} past due`;
  const orig = rh?.orig_end_date && rh.orig_end_date !== end ? ` (Original: ${shortDate(rh.orig_end_date)})` : '';
  const lines = [
    address || '—',
    `Driven: ${shortDate(drive.drive_date)}${drive.time_driven?.trim() ? ' at ' + fmtTime(drive.time_driven) : ''} • By: ${first} • Crew On-Site: ${crewTxt}`,
    ...(drive.photos_url ? ['', `📸 Site photos: ${drive.photos_url}`] : []),
    ...(drive.doc_url ? [`📄 Document: ${drive.doc_url}`] : []),
    '', 'FIELD NOTES', drive.notes?.trim() || '—',
    ...(rh ? ['', 'SCHEDULE SNAPSHOT', `- Rehab Start: ${shortDate(rh.start_date)}${dayNo}`, `- Est. Completion: ${shortDate(end)}${orig}${leftTxt}`] : []),
    ...(link ? ['', `Open the property (login required): ${link}`] : []),
  ];
  return { to, toNames, subject: `Drive Update: ${shortAddr || 'property'} | ${when}${drive.crew_on_site ? ' (Crew On-Site)' : ''}`, body: lines.join('\n'), missingEmails, notes };
}

const enc = encodeURIComponent;
export const mailtoUrl = (m: DriveEmail) => `mailto:${m.to.map(enc).join(',')}?subject=${enc(m.subject)}&body=${enc(m.body)}`;
export const gmailUrl = (m: DriveEmail) => `https://mail.google.com/mail/?view=cm&fs=1&to=${enc(m.to.join(','))}&su=${enc(m.subject)}&body=${enc(m.body)}`;
export const outlookUrl = (m: DriveEmail) => `https://outlook.office.com/mail/deeplink/compose?to=${enc(m.to.join(';'))}&subject=${enc(m.subject)}&body=${enc(m.body)}`;

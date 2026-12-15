import { supabase } from './supabase';

/** A drive log row, as much as the email needs. */
export interface DriveForEmail { name: string; drive_date: string; driven_by: string | null; crew_on_site: boolean; time_driven: string; notes: string | null; photos_url: string | null; doc_url: string | null; opportunity_id: string | null }

const local = (d: string) => new Date(d.length === 10 ? d + 'T00:00:00' : d);
const longDate = (d: string | null | undefined) => (d ? local(d).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' }) : '—');
const daysBetween = (a: string, b: Date) => Math.round((b.getTime() - local(a).getTime()) / 86400000);

export interface DriveEmail { to: string[]; subject: string; body: string; missingEmails: string[] }

/** Builds the plain-text drive update (same layout as the Salesforce email) plus its recipients:
 *  the rehab manager, the opportunity owner and the investors linked to the opportunity. Nothing is stored. */
export async function buildDriveEmail(drive: DriveForEmail, propertyId: string, drivenByName: string): Promise<DriveEmail> {
  const { data: prop } = await supabase.from('properties').select('street,city,state,zip').eq('id', propertyId).maybeSingle();
  const p = prop as { street: string | null; city: string | null; state: string | null; zip: string | null } | null;
  const address = p ? [p.street, [p.city, [p.state, p.zip].filter(Boolean).join(' ')].filter(Boolean).join(', ')].filter(Boolean).join(', ') : '';

  // the rehab for this drive's opportunity, or the property's newest rehab when the drive is for the whole property
  let rq = supabase.from('rehabs').select('opportunity_id,manager_contact_id,crew_contact_id,start_date,orig_end_date,ext_end_date,created_at');
  rq = drive.opportunity_id ? rq.eq('opportunity_id', drive.opportunity_id) : rq.eq('property_id', propertyId);
  const { data: rhs } = await rq.order('created_at', { ascending: false }).limit(1);
  const rh = ((rhs ?? [])[0] ?? null) as { opportunity_id: string; manager_contact_id: string | null; crew_contact_id: string | null; start_date: string | null; orig_end_date: string | null; ext_end_date: string | null } | null;
  const oppId = drive.opportunity_id ?? rh?.opportunity_id ?? null;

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
  const { data: profs } = profIds.length ? await supabase.from('profiles').select('id,email').in('id', profIds) : { data: [] };
  const emails = [mgr?.email, ...((profs ?? []) as { email: string | null }[]).map((x) => x.email)].filter((e): e is string => !!e && e.includes('@'));
  const to = Array.from(new Set(emails.map((e) => e.trim()).filter(Boolean)));
  const missingEmails = [mgr && !mgr.email ? mgr.name + ' (rehab manager)' : ''].filter(Boolean);

  const first = (drivenByName || '').trim().split(/\s+/)[0] || 'Unknown';
  const end = rh ? rh.ext_end_date ?? rh.orig_end_date : null;
  const lines = [
    `Driven Date: ${longDate(drive.drive_date)}`,
    `Crew on Site? ${drive.crew_on_site ? 'YES' : 'NO'}`,
    `Time Driven: ${drive.time_driven}`,
    `Address: ${address || '—'}`,
    ...(rh ? [
      `Rehab Crew: ${crew?.name ?? '—'}`,
      `Rehab Start Date: ${longDate(rh.start_date)}`,
      `Days since Start Date: ${rh.start_date && local(rh.start_date) <= new Date() ? daysBetween(rh.start_date, new Date()) : '—'}`,
      `Original Completion Date: ${longDate(rh.orig_end_date)}`,
      `Estimated Completion Date: ${longDate(end)}`,
    ] : []),
    ...(drive.photos_url ? [`Link to photos: ${drive.photos_url}`] : []),
    ...(drive.doc_url ? [`Link to document: ${drive.doc_url}`] : []),
    '',
    `DRIVEN BY: ${first.toUpperCase()}`,
    `${first.toUpperCase()}'S NOTES: ${drive.notes ?? ''}`,
  ];
  const short = local(drive.drive_date).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  return { to, subject: `Drive update – ${address || 'property'} – ${short}`, body: lines.join('\n'), missingEmails };
}

const enc = encodeURIComponent;
export const mailtoUrl = (m: DriveEmail) => `mailto:${m.to.map(enc).join(',')}?subject=${enc(m.subject)}&body=${enc(m.body)}`;
export const gmailUrl = (m: DriveEmail) => `https://mail.google.com/mail/?view=cm&fs=1&to=${enc(m.to.join(','))}&su=${enc(m.subject)}&body=${enc(m.body)}`;

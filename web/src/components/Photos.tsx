import { useCallback, useEffect, useRef, useState } from 'react';
import { supabase } from '../lib/supabase';

interface Row { id: string; path: string; name: string }
interface Pic { key: string; url: string; name: string; row?: Row }
const BUCKET = 'property-photos';

/** Shrinks a photo to at most 1800px on the long side (JPEG) so phone photos upload quickly. Falls back to the original if the browser cannot decode it. */
async function shrink(f: File): Promise<{ blob: Blob; ext: string }> {
  try {
    const bmp = await createImageBitmap(f); const k = Math.min(1, 1800 / Math.max(bmp.width, bmp.height));
    const c = document.createElement('canvas'); c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
    c.getContext('2d')!.drawImage(bmp, 0, 0, c.width, c.height);
    const blob = await new Promise<Blob | null>((r) => c.toBlob(r, 'image/jpeg', 0.85));
    if (blob) return { blob, ext: 'jpg' };
  } catch { /* use the original */ }
  return { blob: f, ext: (f.name.split('.').pop() ?? 'jpg').toLowerCase() };
}

/** Section 2 photo area: uploaded photos (private storage) plus any photo links, as one gallery. */
const MAX = 10;
export default function Photos({ propertyId, addr, links, canEdit = true, extra }: { propertyId: string; addr: string; links: { id: string; name: string; url: string }[]; canEdit?: boolean; extra?: React.ReactNode }) {
  const [rows, setRows] = useState<Row[]>([]); const [urls, setUrls] = useState<Record<string, string>>({});
  const [ix, setIx] = useState(0); const [busy, setBusy] = useState(''); const [err, setErr] = useState(''); const [bad, setBad] = useState<Record<string, boolean>>({});
  const file = useRef<HTMLInputElement>(null);
  const load = useCallback(async () => {
    const { data, error } = await supabase.from('property_photos').select('id,path,name').eq('property_id', propertyId).order('sort').order('created_at');
    if (error) { setErr(error.message); return; }
    const list = (data ?? []) as Row[]; setRows(list);
    if (list.length) { const s = await supabase.storage.from(BUCKET).createSignedUrls(list.map((r) => r.path), 3600); const m: Record<string, string> = {}; (s.data ?? []).forEach((x) => { if (x.path && x.signedUrl) m[x.path] = x.signedUrl; }); setUrls(m); }
  }, [propertyId]);
  useEffect(() => { void load(); }, [load]);

  const pics: Pic[] = [...rows.filter((r) => urls[r.path]).map((r) => ({ key: r.id, url: urls[r.path], name: r.name, row: r })), ...links.map((l) => ({ key: l.id, url: l.url, name: l.name }))];
  const cur = pics[Math.min(ix, Math.max(pics.length - 1, 0))];

  async function add(files: FileList | null) {
    if (!files?.length) return; setErr('');
    const room = MAX - rows.length; if (room <= 0) { setErr(`A property can have up to ${MAX} uploaded photos. Remove one first.`); return; }
    if (files.length > room) setErr(`Only ${room} more photo${room === 1 ? '' : 's'} fit (limit ${MAX}). The rest were skipped.`);
    for (const [i, f] of Array.from(files).slice(0, room).entries()) {
      setBusy(`Uploading ${i + 1} of ${Math.min(files.length, room)}…`);
      if (!f.type.startsWith('image/')) { setErr(`${f.name} is not an image.`); continue; }
      const { blob, ext } = await shrink(f);
      const path = `${propertyId}/${crypto.randomUUID()}.${ext}`;
      const up = await supabase.storage.from(BUCKET).upload(path, blob, { contentType: blob.type || f.type, upsert: false });
      if (up.error) { setErr(`${f.name}: ${up.error.message}`); continue; }
      const ins = await supabase.from('property_photos').insert({ property_id: propertyId, path, name: f.name, sort: rows.length + i });
      if (ins.error) { setErr(ins.error.message); await supabase.storage.from(BUCKET).remove([path]); }
    }
    setBusy(''); if (file.current) file.current.value = ''; await load();
  }
  async function remove(r: Row) {
    if (!window.confirm('Remove this photo?')) return;
    const d = await supabase.from('property_photos').delete().eq('id', r.id); if (d.error) { setErr(d.error.message); return; }
    await supabase.storage.from(BUCKET).remove([r.path]); setIx(0); await load();
  }

  return (<>
    <div className="row" style={{ gap: 8 }}><div style={{ fontSize: 13, fontWeight: 600, flex: 1 }}>{addr}</div>{extra}
      {canEdit && <><input ref={file} type="file" accept="image/*" multiple hidden onChange={(e) => void add(e.target.files)} /><button className="bt" disabled={!!busy || rows.length >= MAX} title={`${rows.length} of ${MAX} uploaded`} onClick={() => file.current?.click()}>{busy || `+ Add photos (${rows.length}/${MAX})`}</button></>}</div>
    <div className="photo" style={{ position: 'relative' }}>
      {cur ? (bad[cur.key] ? <a href={cur.url} target="_blank" rel="noreferrer" style={{ textAlign: 'center' }}>Open photo link ↗<br /><span className="hint">This link is a folder or page, not an image file</span></a>
        : <img src={cur.url} alt={cur.name || 'Property'} onError={() => setBad({ ...bad, [cur.key]: true })} />) : <div style={{ textAlign: 'center' }}>No photos yet<br /><span className="hint">Use Add photos, or add photo links in Section 6 · Documents</span></div>}
      {cur?.row && canEdit && <button className="btn" style={{ position: 'absolute', top: 8, right: 8 }} onClick={() => void remove(cur.row!)}>Remove</button>}
      {pics.length > 1 && <span className="hint" style={{ position: 'absolute', bottom: 6, right: 10, background: 'rgba(255,255,255,.85)', borderRadius: 6, padding: '0 6px' }}>{Math.min(ix, pics.length - 1) + 1} / {pics.length}</span>}
    </div>
    {pics.length > 1 && <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5, 1fr)', gap: 8 }}>{pics.slice(0, 10).map((x, i) => <button key={x.key} onClick={() => setIx(i)} aria-label={x.name} style={{ padding: 0, border: `2px solid ${i === ix ? '#1D4ED8' : 'transparent'}`, borderRadius: 8, overflow: 'hidden', height: 58, background: '#E6ECFA', cursor: 'pointer' }}><img src={x.url} alt={x.name} style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }} onError={(e) => { (e.currentTarget as HTMLImageElement).style.display = 'none'; }} /></button>)}</div>}
    {err && <span className="err" style={{ fontSize: 12 }}>{err}</span>}
  </>);
}

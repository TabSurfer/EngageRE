import { sureClose } from '../lib/ui';
import { useState } from 'react';
import { supabase } from '../lib/supabase';

/** Small window to add a person to the CRM without leaving the page. Calls onCreated with the new contact. */
export default function QuickContact({ kinds, title, onCreated, onClose, account }: { kinds: string[]; title?: string; account?: boolean; onCreated: (c: { id: string; name: string; phone: string | null; email: string | null }) => void; onClose: () => void }) {
  const [f, setF] = useState({ name: '', phone: '', email: '', company: '' }); const [err, setErr] = useState('');
  const save = async () => {
    if (!f.name.trim()) { setErr('Enter a name.'); return; }
    if (account) {
      const a = await supabase.from('accounts').insert({ name: f.name.trim(), types: kinds, phone: f.phone || null, email: f.email || null }).select('id,name,phone,email').single();
      if (a.error) { setErr(a.error.message); return; }
      onCreated(a.data as { id: string; name: string; phone: string | null; email: string | null }); return;
    }
    let account_id: string | null = null;
    if (f.company.trim()) {
      const ex = await supabase.from('accounts').select('id').ilike('name', f.company.trim()).limit(1);
      if (ex.data?.length) account_id = (ex.data[0] as { id: string }).id;
      else { const a = await supabase.from('accounts').insert({ name: f.company.trim(), types: kinds.includes('Agent') ? ['Brokerage'] : kinds.includes('Lending agent') ? ['Lender'] : [] }).select('id').single(); if (a.error) { setErr(a.error.message); return; } account_id = (a.data as { id: string }).id; }
    }
    const { data, error } = await supabase.from('contacts').insert({ name: f.name.trim(), phone: f.phone || null, email: f.email || null, kinds, account_id }).select('id,name,phone,email').single();
    if (error) { setErr(error.message); return; }
    onCreated(data as { id: string; name: string; phone: string | null; email: string | null });
  };
  return (
    <div style={{ position: 'fixed', inset: 0, background: 'rgba(15,23,42,.45)', zIndex: 60, display: 'flex', alignItems: 'center', justifyContent: 'center' }} onClick={() => { if (sureClose()) onClose(); }}>
      <div className="card pad stack" style={{ width: 420, background: '#fff' }} onClick={(e) => e.stopPropagation()}>
        <b>{title ?? 'Add to CRM'}</b><span className="hint">Saved to the CRM as: {kinds.join(', ')}</span>
        <label>Name<input autoFocus value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></label>
        {!account && <label>Company / brokerage <span className="hint">(optional)</span><input value={f.company} onChange={(e) => setF({ ...f, company: e.target.value })} /></label>}
        <label>Phone<input value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} /></label>
        <label>Email<input value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></label>
        {err && <p className="err">{err}</p>}
        <div className="row"><button className="btn pri" onClick={() => void save()}>Add to CRM</button><button className="btn" onClick={onClose}>Cancel</button></div>
      </div>
    </div>);
}

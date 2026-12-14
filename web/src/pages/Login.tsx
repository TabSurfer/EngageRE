import { useState, type FormEvent } from 'react';
import { supabase } from '../lib/supabase';

export default function Login() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [mode, setMode] = useState<'in' | 'up'>('in');
  const [msg, setMsg] = useState('');

  async function submit(e: FormEvent) {
    e.preventDefault();
    setMsg('');
    const { error } = mode === 'in' ? await supabase.auth.signInWithPassword({ email, password }) : await supabase.auth.signUp({ email, password, options: { data: { full_name: name.trim() } } });
    if (error) setMsg(error.message);
    else if (mode === 'up') setMsg('Account created. If email confirmation is on, check your inbox, then sign in.');
  }

  return (
    <div className="center">
      <form className="card login" onSubmit={submit}>
        <h1>engageRE</h1>
        {mode === 'up' && <label>Your name<input value={name} onChange={(e) => setName(e.target.value)} required /></label>}
        <label>Email<input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required /></label>
        <label>Password<input type="password" value={password} onChange={(e) => setPassword(e.target.value)} required minLength={8} /></label>
        <button className="btn pri" type="submit">{mode === 'in' ? 'Sign in' : 'Create account'}</button>
        <button type="button" className="link" onClick={() => setMode(mode === 'in' ? 'up' : 'in')}>{mode === 'in' ? 'First time? Create an account' : 'Have an account? Sign in'}</button>
        {msg && <p className="note">{msg}</p>}
      </form>
    </div>
  );
}

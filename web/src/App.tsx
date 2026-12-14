import { Navigate, Route, Routes } from 'react-router-dom';
import { configured } from './lib/supabase';
import { useAuth } from './lib/auth';
import Layout from './components/Layout';
import Login from './pages/Login';
import Properties from './pages/Properties';
import Placeholder from './pages/Placeholder';

export default function App() {
  const { session, profile, loading } = useAuth();
  if (!configured) return <div className="center"><h1>engageRE</h1><p>Supabase is not configured. Copy <code>.env.example</code> to <code>.env.local</code> and add your project URL and anon key.</p></div>;
  if (loading) return <div className="center">Loading…</div>;
  if (!session) return <Login />;
  if (!profile || profile.status !== 'active') {
    return <div className="center"><h1>Waiting for approval</h1><p>You are signed in as {session.user.email}. A manager needs to activate your login in Settings before you can see records.</p></div>;
  }
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<Navigate to="/properties" replace />} />
        <Route path="/properties" element={<Properties />} />
        {['open-offers', 'listings', 'rehabs', 'crm', 'admin', 'settings'].map((p) => (
          <Route key={p} path={`/${p}`} element={<Placeholder name={p} />} />
        ))}
      </Route>
    </Routes>
  );
}

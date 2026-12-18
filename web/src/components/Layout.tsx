import { useEffect, useState } from 'react';
import { NavLink, Outlet } from 'react-router-dom';
import { useAuth } from '../lib/auth';
import { displayName } from '../lib/types';
import Bell from './Bell';

const ITEMS: [string, string][] = [
  ['/today', 'Today'], ['/auctions', 'Auctions'], ['/open-offers', 'ACQ Dash'], ['/properties', 'Properties'], ['/new-opportunity', 'New opportunity'], ['/listings', 'Listings'], ['/rehabs', 'Rehabs'], ['/invoice-inbox', 'Invoice Inbox'], ['/payments', 'Payments'],
  ['/drive-log', 'Drive Log'], ['/crm', 'CRM'], ['/admin', 'Admin Dash'], ['/import', 'Import'], ['/settings', 'Settings']
];

export default function Layout() {
  const { profile, signOut } = useAuth();
  // Darker page shade: only the page background gets about 10% darker so white sections stand out. Remembered per browser.
  const [shade, setShade] = useState(() => { try { return localStorage.getItem('engage.shade') === '1'; } catch { return false; } });
  useEffect(() => { document.body.classList.toggle('shade', shade); try { localStorage.setItem('engage.shade', shade ? '1' : '0'); } catch { /* ignore */ } }, [shade]);
  return (
    <>
      <header className="bar">
        <img className="logoimg" src="/pacificon-logo.png" alt="Pacificon Realty" /><span className="beta" title="Test version">Beta</span>
        <nav>{ITEMS.map(([to, label]) => <NavLink key={to} to={to} className={({ isActive }) => (isActive ? 'on' : '')}>{label}</NavLink>)}</nav>
        <span className="grow" />
        {profile && <Bell profileId={profile.id} />}
        <button className="btn sm" aria-pressed={shade} title="Darker page background so sections stand out" onClick={() => setShade(!shade)}>◐ {shade ? 'Shade on' : 'Shade'}</button>
        <span className="who">{displayName(profile)} · {profile?.role.replace('_', ' ')}</span>
        <button className="btn" onClick={signOut}>Sign out</button>
      </header>
      <main className="page"><Outlet /></main>
    </>
  );
}

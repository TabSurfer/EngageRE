import { NavLink, Outlet } from 'react-router-dom';
import { useAuth } from '../lib/auth';
import { displayName } from '../lib/types';
import Bell from './Bell';

const ITEMS: [string, string][] = [
  ['/today', 'Today'], ['/open-offers', 'ACQ Dash'], ['/properties', 'Properties'], ['/new-opportunity', 'New opportunity'], ['/listings', 'Listings'], ['/rehabs', 'Rehabs'],
  ['/drive-log', 'Drive Log'], ['/crm', 'CRM'], ['/admin', 'Admin Dash'], ['/import', 'Import'], ['/settings', 'Settings']
];

export default function Layout() {
  const { profile, signOut } = useAuth();
  return (
    <>
      <header className="bar">
        <img className="logoimg" src="/pacificon-logo.png" alt="Pacificon Realty" /><span className="beta" title="Test version">Beta</span>
        <nav>{ITEMS.map(([to, label]) => <NavLink key={to} to={to} className={({ isActive }) => (isActive ? 'on' : '')}>{label}</NavLink>)}</nav>
        <span className="grow" />
        {profile && <Bell profileId={profile.id} />}
        <span className="who">{displayName(profile)} · {profile?.role.replace('_', ' ')}</span>
        <button className="btn" onClick={signOut}>Sign out</button>
      </header>
      <main className="page"><Outlet /></main>
    </>
  );
}

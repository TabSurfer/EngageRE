import { Navigate, Route, Routes } from 'react-router-dom';
import { configured } from './lib/supabase';
import { useAuth } from './lib/auth';
import Layout from './components/Layout';
import Login from './pages/Login';
import Properties from './pages/Properties';
import NewOpportunity from './pages/NewOpportunity';
import PropertyPage from './pages/PropertyPage';
import Settings from './pages/Settings';
import Placeholder from './pages/Placeholder';
import Today from './pages/Today';
import Import from './pages/Import';
import OpenOffers from './pages/OpenOffers';
import Rehabs from './pages/Rehabs';
import RehabPage from './pages/RehabPage';
import Listings from './pages/Listings';
import OffersView from './pages/OffersView';
import Auctions from './pages/Auctions';
import Payments from './pages/Payments';
import Mentions from './pages/Mentions';
import UpdateList from './pages/UpdateList';
import ListingPage from './pages/ListingPage';
import OfferPage from './pages/OfferPage';
import Crm from './pages/Crm';
import InvoiceInbox from './pages/InvoiceInbox';
import RepairsView from './pages/RepairsView';
import BidsView from './pages/BidsView';
import DriveLog from './pages/DriveLog';

export default function App() {
  const { session, profile, loading, profileError, refresh, signOut } = useAuth();
  if (!configured) return <div className="center"><h1>engageRE</h1><p>Supabase is not configured. Copy <code>.env.example</code> to <code>.env.local</code> and add your project URL and anon key.</p></div>;
  if (loading) return <div className="center">Loading…</div>;
  if (!session) return <Login />;
  if (!profile || profile.status !== 'active') {
    return <div className="center"><h1>Waiting for approval</h1><p>You are signed in as {session.user.email}. A manager needs to activate your login in Settings before you can see records.</p>
      <p className="hint">{profile ? `Your status is ${profile.status}.` : 'No profile was found for this login on this database.'}{profileError ? ` Error: ${profileError}.` : ''} Database: {(import.meta.env.VITE_SUPABASE_URL as string).replace('https://', '').split('.')[0]}</p>
      <div className="row"><button className="btn pri" onClick={refresh}>Check again</button><button className="btn" onClick={() => { void signOut(); }}>Sign out</button></div></div>;
  }
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<Navigate to="/today" replace />} />
        <Route path="/today" element={<Today />} />
        <Route path="/properties" element={<Properties />} />
        <Route path="/properties/:id" element={<PropertyPage />} />
        <Route path="/new-opportunity" element={<NewOpportunity />} />
        <Route path="/settings" element={<Settings />} />
        <Route path="/open-offers" element={<OpenOffers />} />
        <Route path="/rehabs" element={<Rehabs />} />
        <Route path="/rehabs/repairs" element={<RepairsView />} />
        <Route path="/rehabs/bids" element={<BidsView />} />
        <Route path="/rehabs/:id" element={<RehabPage />} />
        <Route path="/mentions" element={<Mentions />} />
        <Route path="/auctions" element={<Auctions />} />
        <Route path="/payments" element={<Payments />} />
        <Route path="/auctions/update" element={<UpdateList />} />
        <Route path="/listings" element={<Listings />} />
        <Route path="/listings/offers" element={<OffersView />} />
        <Route path="/listings/:id" element={<ListingPage />} />
        <Route path="/listings/:lid/offers/:id" element={<OfferPage />} />
        <Route path="/import" element={<Import />} />
        <Route path="/invoice-inbox" element={<InvoiceInbox />} />
        <Route path="/crm" element={<Crm />} />
        <Route path="/drive-log" element={<DriveLog />} />
        {['admin'].map((p) => (
          <Route key={p} path={`/${p}`} element={<Placeholder name={p} />} />
        ))}
      </Route>
    </Routes>
  );
}

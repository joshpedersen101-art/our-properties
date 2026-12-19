import { Link } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import { ThemeToggle } from '../components/ThemeToggle';
import { APP_NAME } from '../lib/config';

/** First screen after signing in, when you don't have a property yet. */
export function OnboardingPage() {
  return (
    <div className="center-screen">
      <ThemeToggle className="corner" />
      <div className="login">
        <div className="logo" aria-hidden>🏡</div>
        <h1>Welcome to {APP_NAME}</h1>
        <p className="muted">Pick how to start. You can add more properties later.</p>
        <div className="choice-list">
          <Link className="choice" to="/import">
            <span className="choice-icon" aria-hidden>📥</span>
            <span><b>Bring in our Google Sheet</b><span className="muted small block">One time. Reads the .xlsx download of our house sheet. The sheet is not changed.</span></span>
          </Link>
          <Link className="choice" to="/join">
            <span className="choice-icon" aria-hidden>🔑</span>
            <span><b>Join with an invite code</b><span className="muted small block">Your co-owner already set things up and sent you a code.</span></span>
          </Link>
          <Link className="choice" to="/property/new">
            <span className="choice-icon" aria-hidden>➕</span>
            <span><b>Start a new property</b><span className="muted small block">Empty, with the usual categories ready to go.</span></span>
          </Link>
        </div>
        <button className="link-btn" onClick={() => supabase.auth.signOut()}>Sign out</button>
      </div>
    </div>
  );
}

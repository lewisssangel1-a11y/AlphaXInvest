import React, { useEffect, useState } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { fetchCurrentUserSession, UserProfile } from './lib/services';
import { ErrorBoundary } from './components/ErrorBoundary';
import { AuthScreen } from './components/AuthScreen';
import { Dashboard } from './components/Dashboard';
import { AdminConsole } from './components/AdminConsole';

function InvestorApp() {
  const [authReady, setAuthReady] = useState(false);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [showCommunityOnLogin, setShowCommunityOnLogin] = useState(false);

  useEffect(() => {
    let active = true;
    void fetchCurrentUserSession()
      .then((userProfile) => {
        if (!active) return;
        setProfile(userProfile);
      })
      .finally(() => {
        if (active) setAuthReady(true);
      });
    return () => {
      active = false;
    };
  }, []);

  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#faf8f3] flex items-center justify-center p-6">
        <div className="text-center">
          <p className="font-display text-3xl font-semibold text-[#1a1814] mb-1">AlphaXInvest</p>
          <p className="text-xs text-[#787061]">Loading investor workspace...</p>
        </div>
      </div>
    );
  }

  if (!profile) {
    return (
      <AuthScreen
        onAuthenticated={(p) => {
          setProfile(p);
          setShowCommunityOnLogin(true);
        }}
      />
    );
  }

  return (
    <Dashboard
      initialProfile={profile}
      showWelcomeCommunityModal={showCommunityOnLogin}
      onSignedOut={() => {
        setProfile(null);
        setShowCommunityOnLogin(false);
      }}
    />
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <BrowserRouter>
        <Routes>
          <Route path="/" element={<InvestorApp />} />
          <Route path="/admin2026" element={<AdminConsole />} />
          <Route path="/admin2026/*" element={<AdminConsole />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
    </ErrorBoundary>
  );
}

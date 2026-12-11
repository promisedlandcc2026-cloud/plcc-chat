import React, { lazy, useEffect } from 'react';
import { flushSignInFailureReports } from './lib/signInFailureReport';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext';
import { AppCrashBoundary } from './components/routing/AppCrashBoundary.jsx';
import { HuddleLiveProvider } from './context/HuddleLiveContext';
import { ActiveKaLinkProvider } from './context/ActiveKaLinkContext';
import { DmCallProvider } from './context/DmCallContext';
import { MemberCardProvider } from './context/MemberCardContext';
import { useOnlinePresence } from './lib/onlinePresence';
import { MemberGate } from './components/auth/MemberGate';
import { LazyRoute } from './components/routing/LazyRoute';
import { OpenInAppBanner } from './components/ui/OpenInAppBanner';
import { UpdateBanner } from './components/ui/UpdateBanner';
import PopupAnnouncements from './components/ui/PopupAnnouncements';
import { supabase } from './lib/supabase';
import { VAULT_PUBLIC_ORIGIN } from './lib/staffVaultAccess';
import { AppNav } from './components/ui/AppNav';

/**
 * PLCC Ka Link — standalone chat + Live Huddle for Promised Land Christian Center.
 *
 * Everything goes through the PLCC Canaan (same rooms, messages and huddles as
 * Vault Chat and Tribes). Paths match Connect so shared links keep working.
 */
const MemberSignIn = lazy(() =>
  import('./pages/MemberSignIn').then((m) => ({ default: m.MemberSignIn }))
);
import SsoHandoff from './pages/SsoHandoff';
const AuthCallback = lazy(() =>
  import('./pages/AuthCallback').then((m) => ({ default: m.AuthCallback }))
);
const SignedOut = lazy(() => import('./pages/SignedOut').then((m) => ({ default: m.SignedOut })));
const ChatHome = lazy(() => import('./pages/ChatHome').then((m) => ({ default: m.ChatHome })));
const ShareToChat = lazy(() => import('./pages/ShareToChat').then((m) => ({ default: m.ShareToChat })));
const LivePrayer = lazy(() => import('./pages/LivePrayer').then((m) => ({ default: m.LivePrayer })));
const BiblePage = lazy(() => import('./pages/BiblePage').then((m) => ({ default: m.BiblePage })));
const IssuesPage = lazy(() => import('./pages/IssuesPage').then((m) => ({ default: m.IssuesPage })));
const GuestLobbyPage = lazy(() => import('./pages/GuestLobbyPage').then((m) => ({ default: m.GuestLobbyPage })));
const VisitPrayerRoom = lazy(() => import('./pages/VisitPrayerRoom').then((m) => ({ default: m.VisitPrayerRoom })));
const DepartmentInvitePage = lazy(() => import('./pages/DepartmentInvitePage'));
const MemberProfilePage = lazy(() => import('./pages/MemberProfilePage'));
const KaLinkMusicPage = lazy(() => import('./pages/KaLinkMusicPage').then((m) => ({ default: m.KaLinkMusicPage })));

/** Pop-up announcements leaders publish in PLCC Canaan (Dec 11 2026). */
const KaLinkPopups: React.FC = () => {
  const { user, isLoading } = useAuth();
  if (isLoading) return null;
  return (
    <PopupAnnouncements
      apiBase={VAULT_PUBLIC_ORIGIN}
      platform="kalink"
      userKey={user?.id ?? null}
      getToken={async () => (await supabase.auth.getSession()).data.session?.access_token ?? null}
    />
  );
};

/** Phone-width column on phones; full-width two-pane chat on desktop (see pages/ChatHome). */
const AppShell: React.FC = () => (
  <div className="min-h-screen max-w-[500px] lg:max-w-[1400px] mx-auto bg-eggshell shadow-[0_0_0_1px_rgba(0,0,0,0.04),0_12px_40px_rgba(0,0,0,0.06)] flex flex-col relative">
    <OpenInAppBanner />
    {/* "A new version is ready — Update" after each fix or upgrade. */}
    <UpdateBanner appName="Ka Link" />
    <KaLinkPopups />
    <Routes>
      <Route path="/" element={<Navigate to="/community/chat" replace />} />
      <Route path="/community" element={<Navigate to="/community/chat" replace />} />
      <Route
        path="/sign-in"
        element={
          <LazyRoute label="Loading sign-in…" sectionLabel="sign-in">
            <div className="w-full max-w-[500px] mx-auto flex-1 flex flex-col">
              <MemberSignIn />
            </div>
          </LazyRoute>
        }
      />
      <Route
        path="/signed-out"
        element={
          <LazyRoute label="Signing out…" sectionLabel="sign-out">
            <div className="w-full max-w-[500px] mx-auto flex-1 flex flex-col">
              <SignedOut />
            </div>
          </LazyRoute>
        }
      />
      {/* Visitors outside PLCC (Nov 28 lobby): no sign-in, a moderator lets them in. */}
      {/* Guest Lobby (Nov 28 evening): one permanent link; guests listen first, greeters let them speak. */}
      <Route
        path="/guest"
        element={
          <LazyRoute label="Opening the Guest Lobby…" sectionLabel="the Guest Lobby">
            <GuestLobbyPage />
          </LazyRoute>
        }
      />
      <Route
        path="/visit/:channelId"
        element={
          <LazyRoute label="Opening the prayer room…" sectionLabel="the prayer room">
            <VisitPrayerRoom />
          </LazyRoute>
        }
      />
      <Route path="/ministry-invite" element={
        <MemberGate requireAccess="approved_member">
          <LazyRoute label="Opening the ministry invitation…" sectionLabel="ministry invitation">
            <DepartmentInvitePage />
          </LazyRoute>
        </MemberGate>
      } />
      <Route path="/auth/sso" element={<SsoHandoff fallback="/community/chat" signInPath="/sign-in" />} />
      <Route
        path="/auth/callback"
        element={
          <LazyRoute label="Finishing sign-in…" sectionLabel="sign-in">
            <div className="w-full max-w-[500px] mx-auto flex-1 flex flex-col">
              <AuthCallback />
            </div>
          </LazyRoute>
        }
      />
      <Route
        path="/community/chat"
        element={
          <MemberGate requireAccess="approved_member">
            <LazyRoute label="Loading Chat…" sectionLabel="chat">
              <ChatHome />
            </LazyRoute>
          </MemberGate>
        }
      />
      <Route
        path="/community/chat/:channelId"
        element={
          <MemberGate requireAccess="approved_member">
            <LazyRoute label="Loading Chat…" sectionLabel="chat">
              <ChatHome />
            </LazyRoute>
          </MemberGate>
        }
      />
      <Route
        path="/share"
        element={
          <MemberGate requireAccess="approved_member">
            <LazyRoute label="Opening…" sectionLabel="share">
              <ShareToChat />
            </LazyRoute>
          </MemberGate>
        }
      />
      <Route
        path="/live"
        element={
          <MemberGate requireAccess="approved_member">
            <LazyRoute label="Looking for live prayer…" sectionLabel="live prayer">
              <LivePrayer />
            </LazyRoute>
          </MemberGate>
        }
      />
      <Route
        path="/bible"
        element={
          <MemberGate requireAccess="approved_member">
            <LazyRoute label="Opening the Bible…" sectionLabel="Bible">
              <BiblePage />
            </LazyRoute>
          </MemberGate>
        }
      />
      <Route
        path="/music"
        element={
          <MemberGate requireAccess="approved_member">
            <LazyRoute label="Loading music…" sectionLabel="Music">
              <KaLinkMusicPage />
            </LazyRoute>
          </MemberGate>
        }
      />
      <Route
        path="/member/:memberId"
        element={
          <MemberGate requireAccess="approved_member">
            <LazyRoute label="Opening profile…" sectionLabel="profile">
              <MemberProfilePage />
            </LazyRoute>
          </MemberGate>
        }
      />
      <Route
        path="/issues"
        element={
          <MemberGate requireAccess="approved_member">
            <LazyRoute label="Loading issues…" sectionLabel="Issues">
              <IssuesPage />
            </LazyRoute>
          </MemberGate>
        }
      />
      <Route path="*" element={<Navigate to="/community/chat" replace />} />
    </Routes>
    {/* Chats · Messages · Live · Bible · Apps on every main page. */}
    <AppNav />
  </div>
);

/** Send sign-in problem reports that were saved while the phone was offline (#17). */
function useFlushSignInReports() {
  useEffect(() => {
    void flushSignInFailureReports();
    const onOnline = () => void flushSignInFailureReports();
    window.addEventListener('online', onOnline);
    return () => window.removeEventListener('online', onOnline);
  }, []);
}

/** Dec 9: green "online now" dots — approved members only, member id only. */
const OnlinePresence: React.FC = () => {
  const { user, identity, memberAccessState } = useAuth();
  const selfId = memberAccessState === 'approved_member' ? identity?.id || user?.id || null : null;
  useOnlinePresence(selfId);
  return null;
};

/** Never a blank screen: any crash outside the page-level boundaries shows Reload / Start fresh. */
const CrashGuard: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user } = useAuth();
  const who = user ? String(user.phone || user.email || user.id || '') : null;
  return <AppCrashBoundary identifier={who}>{children}</AppCrashBoundary>;
};

const App: React.FC = () => {
  useFlushSignInReports();
  return (
  <BrowserRouter>
    <AuthProvider>
      <CrashGuard>
        <HuddleLiveProvider>
          {/* Holds the live call above the routes, so Back / page changes never hang up. */}
          <ActiveKaLinkProvider>
            {/* Private calls in DMs (voice / video): rings anywhere in the app. */}
            <DmCallProvider>
              <MemberCardProvider>
                <OnlinePresence />
                <AppShell />
              </MemberCardProvider>
            </DmCallProvider>
          </ActiveKaLinkProvider>
        </HuddleLiveProvider>
      </CrashGuard>
    </AuthProvider>
  </BrowserRouter>
  );
};

export default App;

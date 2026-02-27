
import React, { useState, useRef, useEffect, useCallback } from "react";
import { Link, useLocation, Outlet, useNavigate } from "react-router-dom";
import { Home, Upload, MessageCircle, Bell, Loader2 } from "lucide-react";
import { Button } from "../components/ui/Button";
import { useUser } from "../context/UserContext";
import NotificationsPopover from "../components/NotificationsPopover";
import ProfileDropdown from "../components/ProfileDropdown";
import { db } from "../services/db";
import { SupabaseDebug } from "../components/SupabaseDebug";
import Logo from "../components/Logo";
import { supabase } from "../lib/supabase";
import { SearchComponent } from "../components/Search";
import AuthCallback from "../pages/AuthCallback";
import ChangePasswordModal from "../components/ChangePasswordModal";

export default function Layout() {
  const location = useLocation();
  const navigate = useNavigate();
  const { currentUser, setCurrentUser, refreshCurrentUser, isLoading } = useUser();
  const isAuthPage = ['/login', '/sign-up', '/forgot-password', '/admin'].includes(location.pathname);
  
  const [showNotifications, setShowNotifications] = useState(false);
  const [hasUnread, setHasUnread] = useState(false);
  const [hasUnreadMessages, setHasUnreadMessages] = useState(false);
  // Fixed: Added missing const declaration for notificationsRef
  const notificationsRef = useRef<HTMLDivElement>(null);
  
  const [showProfileDropdown, setShowProfileDropdown] = useState(false);
  const [showChangePasswordModal, setShowChangePasswordModal] = useState(false);
  const profileDropdownRef = useRef<HTMLDivElement>(null);

  // Consolidated check for both notifications and messages
  const checkAllUnreadStatus = useCallback(async () => {
    if (!currentUser) {
        setHasUnread(false);
        setHasUnreadMessages(false);
        return;
    }
    
    try {
        const [unreadNotifications, unreadMessages] = await Promise.all([
            db.notifications.getUnreadCount(currentUser.id),
            db.chat.getUnreadCount(currentUser.id)
        ]);
        
        setHasUnread(unreadNotifications > 0);
        setHasUnreadMessages(unreadMessages > 0);
    } catch (error) {
        console.error("Error checking unread status:", error);
    }
  }, [currentUser]);

  useEffect(() => {
    let channel: any;
    let msgChannel: any;

    if (currentUser) {
      // Initial check
      checkAllUnreadStatus();

      // Notification Realtime
      channel = supabase
        .channel(`public:notifications:${currentUser.id}`)
        .on(
          'postgres_changes',
          {
            event: 'INSERT',
            schema: 'public',
            table: 'notifications',
            filter: `user_id=eq.${currentUser.id}`,
          },
          (payload) => {
            setHasUnread(true);
            const newNotification = payload.new as { type: string };
            if (newNotification.type === 'follow' || newNotification.type === 'connect_request') {
              refreshCurrentUser();
            }
          }
        )
        .subscribe();
      
      // Message Realtime for Indicator
      msgChannel = supabase
        .channel(`public:messages_layout:${currentUser.id}`)
        .on(
          'postgres_changes',
          {
            event: '*', 
            schema: 'public',
            table: 'messages',
          },
          () => {
              // Trigger a recount whenever any message changes
              // RLS ensures the current user only gets events they are allowed to see
              checkAllUnreadStatus();
          }
        )
        .subscribe();

    } else {
      setHasUnread(false);
      setHasUnreadMessages(false);
    }

    return () => {
        if (channel) supabase.removeChannel(channel);
        if (msgChannel) supabase.removeChannel(msgChannel);
    };
  }, [currentUser, checkAllUnreadStatus, refreshCurrentUser]);

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (notificationsRef.current && !notificationsRef.current.contains(event.target as Node)) {
        setShowNotifications(false);
      }
      if (profileDropdownRef.current && !profileDropdownRef.current.contains(event.target as Node)) {
        setShowProfileDropdown(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);
  
  const handleSignOut = async () => {
    await setCurrentUser(null);
    setShowProfileDropdown(false);
    navigate('/');
  };
  
  const handleDropdownNavigate = () => {
    setShowProfileDropdown(false);
  };
  
  const handleChangePassword = () => {
    setShowProfileDropdown(false);
    setShowChangePasswordModal(true);
  };

  const handleMarkMessagesRead = async () => {
      if (currentUser && hasUnreadMessages) {
          // Optimistically clear the dot
          setHasUnreadMessages(false);
          try {
              await db.chat.markAllAsRead(currentUser.id);
          } catch (error) {
              console.error("Failed to mark all messages as read:", error);
              // Re-check status on failure
              checkAllUnreadStatus();
          }
      }
  };

  // Auth Redirect Guard: Catches Supabase redirects that don't land on /auth-callback.
  const rawUrl = window.location.href.toLowerCase();
  const isAuthRedirect = 
    rawUrl.includes('access_token=') || 
    rawUrl.includes('type=recovery') ||
    rawUrl.includes('refresh_token=') ||
    rawUrl.includes('error=');
  
  const shouldIntercept = isAuthRedirect && !location.pathname.startsWith('/auth-callback');

  return (
    <div className="min-h-screen bg-gray-50">
      {!isAuthPage && (
        <header className="bg-white sticky top-0 z-50">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <div className="flex items-center justify-between h-16">
              <div className="flex items-center gap-3">
                <Link to="/">
                  <Logo className="h-8 w-auto" />
                </Link>
              </div>

              {isLoading ? (
                <div className="flex items-center justify-center w-40 h-full">
                  <Loader2 className="w-5 h-5 text-purple-600 animate-spin" />
                </div>
              ) : currentUser ? (
                <div className="flex items-center gap-6">
                  <div className="w-96 hidden md:block">
                    <SearchComponent />
                  </div>
                  <nav className="flex items-center gap-1">
                    <Link to="/">
                      <Button variant="ghost" size="icon" className="relative rounded-full">
                        <Home className="w-5 h-5" />
                      </Button>
                    </Link>
                    <Link to="/upload">
                      <Button variant="ghost" size="icon" className="rounded-full">
                        <Upload className="w-5 h-5" />
                      </Button>
                    </Link>
                    <div className="relative" ref={notificationsRef}>
                      <Button variant="ghost" size="icon" className="relative rounded-full" onClick={() => setShowNotifications(prev => !prev)}>
                        <Bell className="w-5 h-5" />
                        {hasUnread && <span className="absolute top-1.5 right-1.5 w-2.5 h-2.5 bg-red-500 rounded-full border-2 border-white animate-pulse"></span>}
                      </Button>
                      {showNotifications && <NotificationsPopover onClose={() => setShowNotifications(false)} onNotificationsRead={checkAllUnreadStatus} />}
                    </div>
                    <Link to="/messages" onClick={handleMarkMessagesRead}>
                      <Button variant="ghost" size="icon" className="relative rounded-full">
                        <MessageCircle className="w-5 h-5" />
                        {hasUnreadMessages && <span className="absolute top-1.5 right-1.5 w-2.5 h-2.5 bg-red-500 rounded-full border-2 border-white"></span>}
                      </Button>
                    </Link>
                    <div className="relative" ref={profileDropdownRef}>
                      <Button variant="ghost" size="icon" className="rounded-full" onClick={() => setShowProfileDropdown(prev => !prev)}>
                        <img src={currentUser.avatar} alt="profile" className="w-8 h-8 rounded-full object-cover" />
                      </Button>
                      {showProfileDropdown && <ProfileDropdown user={currentUser} onSignOut={handleSignOut} onNavigate={handleDropdownNavigate} onChangePasswordClick={handleChangePassword} />}
                    </div>
                  </nav>
                </div>
              ) : (
                <nav className="flex items-center gap-6">
                  <Link to="/login" className="text-sm font-medium text-gray-700 hover:text-gray-900 transition-colors">Log In</Link>
                  <Link to="/sign-up">
                    <Button className="bg-gradient-to-r from-purple-600 to-blue-500 text-white rounded-full px-6">Sign Up</Button>
                  </Link>
                </nav>
              )}
            </div>
          </div>
        </header>
      )}
      <main>
        {shouldIntercept ? <AuthCallback /> : <Outlet />}
      </main>
      {showChangePasswordModal && (
        <ChangePasswordModal 
          onClose={() => setShowChangePasswordModal(false)}
        />
      )}
      <SupabaseDebug />
    </div>
  );
}

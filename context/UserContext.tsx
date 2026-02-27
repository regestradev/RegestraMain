
import React, { createContext, useState, useContext, PropsWithChildren, useEffect, useCallback } from 'react';
import { User } from '../data/mock';
import { db } from '../services/db';
import { supabase, isSupabaseConfigured } from '../lib/supabase';

interface UserContextType {
  currentUser: User | null;
  setCurrentUser: (user: User | null) => Promise<void>;
  refreshCurrentUser: () => Promise<void>;
  isLoading: boolean;
}

const UserContext = createContext<UserContextType | undefined>(undefined);

export const UserProvider = ({ children }: PropsWithChildren) => {
  const [currentUser, _setCurrentUser] = useState<User | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  const fetchUserProfile = useCallback(async (userId: string) => {
    try {
        const user = await db.users.getFullProfile(userId);
        _setCurrentUser(user);
    } catch (error) {
        console.error("Error loading user profile:", error);
        _setCurrentUser(null);
        await db.auth.signOut();
    }
  }, []);

  useEffect(() => {
    let mounted = true;

    const initSession = async () => {
        try {
            if (!isSupabaseConfigured) {
                if (mounted) setIsLoading(false);
                return;
            }

            const { data: { session } } = await supabase.auth.getSession();
            if (session?.user && mounted) {
                await fetchUserProfile(session.user.id);
            }
        } catch (error) {
            console.error("Session init error:", error);
        } finally {
            if (mounted) setIsLoading(false);
        }
    };

    initSession();

    if (isSupabaseConfigured) {
        const { data: { subscription } } = supabase.auth.onAuthStateChange(async (event, session) => {
            if (mounted) {
                if ((event === 'SIGNED_IN' || event === 'USER_UPDATED') && session?.user) {
                    if (currentUser?.id !== session.user.id) {
                        setIsLoading(true);
                        await fetchUserProfile(session.user.id);
                        setIsLoading(false);
                    }
                } else if (event === 'SIGNED_OUT') {
                    _setCurrentUser(null);
                }
            }
        });

        return () => {
            mounted = false;
            subscription.unsubscribe();
        };
    } else {
        setIsLoading(false);
        return () => { 
            mounted = false; 
        };
    }
  }, [fetchUserProfile, currentUser?.id]);

  const refreshCurrentUser = useCallback(async () => {
    if (currentUser) {
        await fetchUserProfile(currentUser.id);
    }
  }, [currentUser, fetchUserProfile]);

  const setCurrentUser = async (user: User | null) => {
    if (!user) {
        if (isSupabaseConfigured) await db.auth.signOut();
        _setCurrentUser(null);
    } else {
        _setCurrentUser(user);
    }
  };
  
  return (
    <UserContext.Provider value={{ currentUser, setCurrentUser, refreshCurrentUser, isLoading }}>
      {children}
    </UserContext.Provider>
  );
};

export const useUser = () => {
  const context = useContext(UserContext);
  if (context === undefined) {
    throw new Error('useUser must be used within a UserProvider');
  }
  return context;
};

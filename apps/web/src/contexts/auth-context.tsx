'use client';

import {
    createContext,
    useCallback,
    useContext,
    useEffect,
    useMemo,
    useState,
    type ReactNode,
} from 'react';
import { useRouter } from 'next/navigation';
import { useQueryClient } from '@tanstack/react-query';
import { createBrowserClient } from '@repo/shared/supabase';
import type { User } from '@supabase/supabase-js';

interface AuthContextType {
    user: User | null;
    loading: boolean;
    logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
    const [user, setUser] = useState<User | null>(null);
    const [loading, setLoading] = useState(true);
    const router = useRouter();
    const queryClient = useQueryClient();
    const supabase = createBrowserClient();

    useEffect(() => {
        let cancelled = false;

        supabase.auth
            .getSession()
            .then(({ data: { session } }) => {
                if (cancelled) return;
                setUser(session?.user ?? null);
                setLoading(false);
            })
            .catch(() => {
                if (cancelled) return;
                setUser(null);
                setLoading(false);
            });

        const {
            data: { subscription },
        } = supabase.auth.onAuthStateChange((event, session) => {
            if (cancelled) return;
            setUser(session?.user ?? null);
            if (event === 'SIGNED_OUT') {
                queryClient.clear();
                router.refresh();
            }
        });

        return () => {
            cancelled = true;
            subscription.unsubscribe();
        };
    }, [supabase.auth, queryClient, router]);

    const logout = useCallback(async () => {
        try {
            await supabase.auth.signOut();
        } finally {
            queryClient.clear();
            router.push('/signin');
            router.refresh();
        }
    }, [supabase.auth, queryClient, router]);

    const value = useMemo<AuthContextType>(
        () => ({ user, loading, logout }),
        [user, loading, logout],
    );

    return (
        <AuthContext.Provider value={value}>
            {children}
        </AuthContext.Provider>
    );
}

export function useAuth() {
    const context = useContext(AuthContext);
    if (context === undefined) {
        throw new Error('useAuth must be used within an AuthProvider');
    }
    return context;
}

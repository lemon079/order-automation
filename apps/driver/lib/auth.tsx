import React, {
    createContext,
    useContext,
    useEffect,
    useState,
    PropsWithChildren,
} from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { apiClient } from './api';

export interface DriverUser {
    id: string;
    name: string;
    phone_number: string;
    whatsapp_number: string;
}

type AuthContextType = {
    session: { token: string } | null;
    driver: DriverUser | null;
    loading: boolean;
    signIn: (phoneNumber: string, pin: string) => Promise<{ success: boolean; error?: string }>;
    signOut: () => Promise<void>;
};

const AuthContext = createContext<AuthContextType>({
    session: null,
    driver: null,
    loading: true,
    signIn: async () => ({ success: false, error: 'Not implemented' }),
    signOut: async () => { },
});

export function AuthProvider({ children }: PropsWithChildren) {
    const [session, setSession] = useState<{ token: string } | null>(null);
    const [driver, setDriver] = useState<DriverUser | null>(null);
    const [loading, setLoading] = useState(true);

    useEffect(() => {
        // Load session on startup
        async function loadSession() {
            try {
                const token = await AsyncStorage.getItem('driver_token');
                const driverData = await AsyncStorage.getItem('driver_user');

                if (token && driverData) {
                    setSession({ token });
                    setDriver(JSON.parse(driverData));
                }
            } catch (e) {
                console.error('[Driver Auth] Error loading session:', e);
            } finally {
                setLoading(false);
            }
        }

        loadSession();
    }, []);

    const signIn = async (phoneNumber: string, pin: string) => {
        try {
            const response = await apiClient.post('/api/driver/auth/login', {
                phone_number: phoneNumber,
                pin,
            });

            const { token, driver: driverData } = response.data;

            await AsyncStorage.setItem('driver_token', token);
            await AsyncStorage.setItem('driver_user', JSON.stringify(driverData));

            setSession({ token });
            setDriver(driverData);

            return { success: true };
        } catch (error: any) {
            console.error('[Driver Auth] Login error:', error);
            const errorMessage = error?.message || 'Failed to sign in. Please check your credentials.';
            return { success: false, error: errorMessage };
        }
    };

    const signOut = async () => {
        try {
            await AsyncStorage.removeItem('driver_token');
            await AsyncStorage.removeItem('driver_user');
            setSession(null);
            setDriver(null);
        } catch (e) {
            console.error('[Driver Auth] SignOut error:', e);
        }
    };

    return (
        <AuthContext.Provider
            value={{
                session,
                driver,
                loading,
                signIn,
                signOut,
            }}
        >
            {children}
        </AuthContext.Provider>
    );
}

export const useAuth = () => useContext(AuthContext);

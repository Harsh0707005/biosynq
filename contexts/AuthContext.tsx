'use client';

import React, { createContext, useContext, useState, useEffect, ReactNode } from 'react';
import { User as FirebaseUser } from 'firebase/auth';
import { auth } from '@/lib/firebase/config';

interface User {
    id: string;
    phoneNumber: string;
    name?: string | null;
    age?: number | null;
    gender?: string | null;
    hasCompletedOnboarding?: boolean;
    hasCompletedQuiz?: boolean;
    hasCompletedQuizPart1?: boolean;
    hasCompletedQuizPart2?: boolean;
    /** True once phone OTP has been verified (firebaseUid present). */
    phoneVerified?: boolean;
}

interface AuthContextType {
    user: User | null;
    firebaseUser: FirebaseUser | null;
    loading: boolean;
    needsOnboarding: boolean;
    login: (user: User) => void;
    logout: () => Promise<void>;
    setNeedsOnboarding: (needs: boolean) => void;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const AuthProvider = ({ children }: { children: ReactNode }) => {
    const [user, setUser] = useState<User | null>(null);
    const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(null);
    const [loading, setLoading] = useState(true);
    const [needsOnboarding, setNeedsOnboarding] = useState(false);

    useEffect(() => {
        // Check for existing session on mount
        const checkSession = async () => {
            try {
                const response = await fetch('/api/auth/session');
                const data = await response.json();
                if (data.user) {
                    setUser(data.user);
                    // Check if user needs to complete onboarding
                    if (data.user.hasCompletedOnboarding === false) {
                        setNeedsOnboarding(true);
                    }
                }
            } catch (error) {
                console.error('Error checking session:', error);
            } finally {
                setLoading(false);
            }
        };

        checkSession();

        // Listen to Firebase auth state changes
        const unsubscribe = auth?.onAuthStateChanged((firebaseUser) => {
            setFirebaseUser(firebaseUser);
        });

        return () => unsubscribe?.();
    }, []);

    const login = (userData: User) => {
        setUser(userData);
        // Check if user needs onboarding
        if (userData.hasCompletedOnboarding === false) {
            setNeedsOnboarding(true);
        }
    };

    const logout = async () => {
        try {
            // Call logout API
            await fetch('/api/auth/logout', { method: 'POST' });

            // Sign out from Firebase
            if (auth) {
                await auth.signOut();
            }

            setUser(null);
            setFirebaseUser(null);
            setNeedsOnboarding(false);

            // Redirect to home
            window.location.href = '/';
        } catch (error) {
            console.error('Error logging out:', error);
        }
    };

    return (
        <AuthContext.Provider value={{ user, firebaseUser, loading, needsOnboarding, login, logout, setNeedsOnboarding }}>
            {children}
        </AuthContext.Provider>
    );
};

export const useAuth = () => {
    const context = useContext(AuthContext);
    if (context === undefined) {
        throw new Error('useAuth must be used within an AuthProvider');
    }
    return context;
};

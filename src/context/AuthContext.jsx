// src/context/AuthContext.jsx — Firebase Auth (with graceful offline/local dev support)
import React, { createContext, useContext, useEffect, useState } from 'react';
import { initializeApp, getApps } from 'firebase/app';
import {
    getAuth, createUserWithEmailAndPassword, signInWithEmailAndPassword,
    signOut as fbSignOut, onAuthStateChanged, sendPasswordResetEmail, updateProfile
} from 'firebase/auth';

const isFirebaseConfigured = Boolean(import.meta.env.VITE_FIREBASE_API_KEY);

const firebaseConfig = {
    apiKey:     import.meta.env.VITE_FIREBASE_API_KEY,
    authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
    projectId:  import.meta.env.VITE_FIREBASE_PROJECT_ID,
    appId:      import.meta.env.VITE_FIREBASE_APP_ID,
};

let app;
let auth;

if (isFirebaseConfigured) {
    try {
        app = getApps().length === 0 ? initializeApp(firebaseConfig) : getApps()[0];
        auth = getAuth(app);
    } catch (e) {
        console.warn('[AuthContext] Firebase init warning:', e.message);
    }
}

export { auth };

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
    const [user, setUser] = useState(undefined); // undefined = loading

    useEffect(() => {
        if (!auth) {
            // In local dev without Firebase env vars, check localStorage session or stay logged out
            try {
                const savedUser = localStorage.getItem('vf_auth_user');
                setUser(savedUser ? JSON.parse(savedUser) : null);
            } catch {
                setUser(null);
            }
            return;
        }

        try {
            return onAuthStateChanged(auth, (u) => {
                setUser(u ?? null);
            });
        } catch (err) {
            console.warn('[AuthContext] Auth listener error:', err);
            setUser(null);
        }
    }, []);

    const signUp = async (email, password, displayName) => {
        if (!auth) {
            const devUser = { email, displayName: displayName || email.split('@')[0] };
            localStorage.setItem('vf_auth_user', JSON.stringify(devUser));
            setUser(devUser);
            return devUser;
        }
        const c = await createUserWithEmailAndPassword(auth, email, password);
        if (displayName) await updateProfile(c.user, { displayName });
        return c.user;
    };

    const signIn = async (email, password) => {
        if (!auth) {
            const devUser = { email, displayName: email.split('@')[0] };
            localStorage.setItem('vf_auth_user', JSON.stringify(devUser));
            setUser(devUser);
            return devUser;
        }
        return signInWithEmailAndPassword(auth, email, password).then(c => c.user);
    };

    const signOut = async () => {
        if (!auth) {
            localStorage.removeItem('vf_auth_user');
            setUser(null);
            return;
        }
        return fbSignOut(auth);
    };

    const resetPwd = (email) => {
        if (!auth) return Promise.resolve();
        return sendPasswordResetEmail(auth, email);
    };

    return (
        <AuthContext.Provider value={{ user, loading: user === undefined, signUp, signIn, signOut, resetPwd }}>
            {children}
        </AuthContext.Provider>
    );
}

export const useAuth = () => useContext(AuthContext);


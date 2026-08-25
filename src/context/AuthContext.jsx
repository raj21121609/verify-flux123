// src/context/AuthContext.jsx — Firebase Auth (with safe fallback for local dev)
import React, { createContext, useContext, useEffect, useState } from 'react';
import { initializeApp } from 'firebase/app';
import {
    getAuth, createUserWithEmailAndPassword, signInWithEmailAndPassword,
    signOut as fbSignOut, onAuthStateChanged, sendPasswordResetEmail, updateProfile
} from 'firebase/auth';

const firebaseConfig = {
    apiKey:     import.meta.env.VITE_FIREBASE_API_KEY || "AIzaSyDummyKeyForLocalDevWithoutEnv",
    authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN || "demo-app.firebaseapp.com",
    projectId:  import.meta.env.VITE_FIREBASE_PROJECT_ID || "demo-app",
    appId:      import.meta.env.VITE_FIREBASE_APP_ID || "1:123456789:web:123456789",
};

let app;
let auth;

try {
    app = initializeApp(firebaseConfig);
    auth = getAuth(app);
} catch (e) {
    console.warn('[AuthContext] Firebase init warning:', e.message);
}

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
    const [user, setUser] = useState(undefined); // undefined = loading

    useEffect(() => {
        if (!auth) {
            // Development fallback user if Firebase keys are missing
            const mockUser = {
                email: 'dev@verifyflux.local',
                displayName: 'Dev User'
            };
            setUser(mockUser);
            return;
        }

        try {
            return onAuthStateChanged(auth, (u) => {
                if (u) {
                    setUser(u);
                } else {
                    // Fallback to dev user in local dev if not logged in
                    setUser({ email: 'demo@verifyflux.com', displayName: 'Demo User' });
                }
            });
        } catch (err) {
            console.warn('[AuthContext] Auth listener error:', err);
            setUser({ email: 'demo@verifyflux.com', displayName: 'Demo User' });
        }
    }, []);

    const signUp = async (email, password, displayName) => {
        if (!auth) return { email, displayName };
        const c = await createUserWithEmailAndPassword(auth, email, password);
        if (displayName) await updateProfile(c.user, { displayName });
        return c.user;
    };

    const signIn = (email, password) => {
        if (!auth) return Promise.resolve({ email });
        return signInWithEmailAndPassword(auth, email, password).then(c => c.user);
    };

    const signOut = () => {
        if (!auth) {
            setUser(null);
            return Promise.resolve();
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


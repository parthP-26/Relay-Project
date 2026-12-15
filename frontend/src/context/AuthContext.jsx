import { createContext, useContext, useEffect, useState, useCallback } from 'react';
import { authApi, setAuthToken } from '../services/api.js';

const AuthContext = createContext(null);
const TOKEN_KEY = 'relay_token';

export function AuthProvider({ children }) {
  const [token, setToken] = useState(() => localStorage.getItem(TOKEN_KEY));
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(Boolean(localStorage.getItem(TOKEN_KEY)));

  const clearSession = useCallback(() => {
    localStorage.removeItem(TOKEN_KEY);
    setAuthToken(null);
    setToken(null);
    setUser(null);
  }, []);

  const refreshProfile = useCallback(async () => {
    const stored = localStorage.getItem(TOKEN_KEY);
    if (!stored) {
      setLoading(false);
      return;
    }
    setAuthToken(stored);
    try {
      const res = await authApi.me();
      setUser(res.data.user);
    } catch {
      clearSession();
    } finally {
      setLoading(false);
    }
  }, [clearSession]);

  useEffect(() => {
    refreshProfile();
  }, [refreshProfile]);

  const login = async (credentials) => {
    const res = await authApi.login(credentials);
    const { token: jwt, user: loggedInUser } = res.data;
    localStorage.setItem(TOKEN_KEY, jwt);
    setAuthToken(jwt);
    setToken(jwt);
    setUser(loggedInUser);
    return loggedInUser;
  };

  const register = async (payload) => {
    const res = await authApi.register(payload);
    const { token: jwt, user: newUser } = res.data;
    localStorage.setItem(TOKEN_KEY, jwt);
    setAuthToken(jwt);
    setToken(jwt);
    setUser(newUser);
    return newUser;
  };

  const logout = async () => {
    try {
      if (token) await authApi.logout();
    } catch {
      // ignore
    } finally {
      clearSession();
    }
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        token,
        loading,
        isAuthenticated: Boolean(user && token),
        login,
        register,
        logout,
        setUser,
        refreshProfile,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}

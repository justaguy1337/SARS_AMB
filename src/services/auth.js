import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { authAPI, sessionExpiredEvent } from './api';

const AuthContext = createContext(null);
const accountChangeKey = 'sars-account-change';

export function AuthProvider({ children }) {
  const [account, setAccount] = useState(undefined);
  const [connectionError, setConnectionError] = useState('');

  const checkSession = useCallback(async () => {
    try {
      setAccount(await authAPI.me());
      setConnectionError('');
    } catch (error) {
      setAccount(null);
      setConnectionError(error.response?.status === 401 ? '' : 'Account service unavailable. Try again once the backend is running.');
    }
  }, []);

  useEffect(() => {
    checkSession();
    const expire = () => setAccount(null);
    const sync = (event) => { if (event.key === accountChangeKey) checkSession(); };
    window.addEventListener(sessionExpiredEvent, expire);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener(sessionExpiredEvent, expire);
      window.removeEventListener('storage', sync);
    };
  }, [checkSession]);

  const updateAccount = (next) => {
    setAccount(next);
    setConnectionError('');
    localStorage.setItem(accountChangeKey, String(Date.now()));
  };

  const signIn = async (data, registering) => {
    updateAccount(await (registering ? authAPI.register(data) : authAPI.login(data)));
  };
  const signOut = async () => {
    await authAPI.logout();
    updateAccount(null);
  };

  return <AuthContext.Provider value={{ account, connectionError, signIn, signOut }}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  return useContext(AuthContext);
}

export function accountError(error) {
  const detail = error.response?.data?.detail;
  if (typeof detail === 'string') return detail;
  if (Array.isArray(detail)) return detail[0]?.msg ?? 'Check the details and try again.';
  return 'Account service unavailable. Try again.';
}

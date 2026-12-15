import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import api from './api';
import { rollLook } from './look';

const UserContext = createContext(null);
export const useUser = () => useContext(UserContext);

function readUser() {
  try { return JSON.parse(localStorage.getItem('user')); } catch { return null; }
}

export function UserProvider({ children }) {
  const [user, setUserState] = useState(readUser);

  const setUser = useCallback((u) => {
    setUserState(u);
    try { u ? localStorage.setItem('user', JSON.stringify(u)) : localStorage.removeItem('user'); } catch { /* ignore */ }
  }, []);

  const refreshUser = useCallback(async () => {
    try { const r = await api.get('/auth/me'); setUser(r.data.user); return r.data.user; } catch { return null; }
  }, [setUser]);

  /** Call after a successful login or sign-up: stores the session and rolls a fresh look. */
  const signIn = useCallback((token, u) => {
    localStorage.setItem('token', token);
    setUser(u);
    // New colours every login, unless switched off in Profile.
    let fresh = true; try { fresh = JSON.parse(localStorage.getItem('ot_fresh_look') ?? 'true'); } catch { /* ignore */ }
    if (fresh) rollLook();
  }, [setUser]);

  const signOut = useCallback(() => {
    localStorage.removeItem('token');
    setUser(null);
  }, [setUser]);

  useEffect(() => { if (localStorage.getItem('token')) refreshUser(); }, [refreshUser]);

  return <UserContext.Provider value={{ user, setUser, refreshUser, signIn, signOut }}>{children}</UserContext.Provider>;
}

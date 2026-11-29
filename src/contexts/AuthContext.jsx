import { createContext, useContext, useEffect, useState } from 'react';
import {
  getMe,
  isDemoMode,
  login as apiLogin,
  logout as apiLogout,
  register as apiRegister,
  setDemoMode,
} from '../api';
import { DEMO_USER } from '../data/demoData';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [demo, setDemo] = useState(() => isDemoMode());

  useEffect(() => {
    if (isDemoMode()) {
      setUser(DEMO_USER);
      setLoading(false);
      return;
    }
    getMe()
      .then((res) => setUser(res.data.user))
      .catch(() => setUser(null))
      .finally(() => setLoading(false));
  }, []);

  const login = async (username, password) => {
    const res = await apiLogin(username, password);
    setUser(res.data.user);
    return res.data;
  };

  const register = async (username, email, password) => {
    const res = await apiRegister(username, email, password);
    setUser(res.data.user);
    return res.data;
  };

  const enterDemo = async () => {
    setDemoMode(true);
    setDemo(true);
    setUser(DEMO_USER);
    setLoading(false);
    return DEMO_USER;
  };

  const logout = async () => {
    await apiLogout().catch(() => {});
    setDemoMode(false);
    setDemo(false);
    setUser(null);
  };

  return (
    <AuthContext.Provider value={{ user, loading, demo, login, register, enterDemo, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

export const useAuth = () => useContext(AuthContext);

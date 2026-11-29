import { createContext, useContext, useEffect, useState } from 'react';
import {
  deleteAccount as apiDeleteAccount,
  getMe,
  googleSignIn as apiGoogleSignIn,
  isDemoMode,
  login as apiLogin,
  logout as apiLogout,
  register as apiRegister,
  setDemoMode,
  updateProfile as apiUpdateProfile,
} from '../api';
import { DEMO_USER } from '../data/demoData';
import { getActiveDemoUser, resetDemoState } from '../data/demoApi';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [demo, setDemo] = useState(() => isDemoMode());

  useEffect(() => {
    if (isDemoMode()) {
      setUser(getActiveDemoUser());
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

  const register = async (payload) => {
    const res = await apiRegister(payload);
    setUser(res.data.user);
    return res.data;
  };

  const googleSignIn = async (idToken) => {
    const usingDemo = !idToken || isDemoMode();
    const res = await apiGoogleSignIn(idToken);
    if (usingDemo) {
      setDemoMode(true);
      setDemo(true);
    }
    setUser(res.data.user);
    return res.data;
  };

  const updateProfile = async (payload) => {
    const res = await apiUpdateProfile(payload);
    setUser(res.data.user);
    return res.data;
  };

  const enterDemo = async (provider = 'password') => {
    setDemoMode(true);
    setDemo(true);
    const nextUser = provider === 'google'
      ? { ...DEMO_USER, provider: 'google', authProvider: 'google', emailVerified: true }
      : getActiveDemoUser();
    setUser(nextUser);
    setLoading(false);
    return nextUser;
  };

  const logout = async () => {
    await apiLogout().catch(() => {});
    setDemoMode(false);
    setDemo(false);
    setUser(null);
  };

  const deleteAccount = async () => {
    const result = await apiDeleteAccount();
    setDemoMode(false);
    setDemo(false);
    setUser(null);
    return result;
  };

  const resetDemo = () => {
    // This action belongs to the demo workspace only; never switch a live account.
    if (!isDemoMode()) return;
    resetDemoState();
    setDemoMode(true);
    setDemo(true);
    setUser(DEMO_USER);
  };

  return (
    <AuthContext.Provider value={{
      user,
      loading,
      demo,
      login,
      register,
      googleSignIn,
      updateProfile,
      enterDemo,
      resetDemo,
      logout,
      deleteAccount,
    }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export const useAuth = () => useContext(AuthContext);

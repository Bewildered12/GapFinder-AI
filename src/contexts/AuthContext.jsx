import { createContext, useContext, useEffect, useState } from 'react';
import {
  deleteAccount as apiDeleteAccount,
  getLiveMe,
  googleSignIn as apiGoogleSignIn,
  isDemoMode,
  login as apiLogin,
  logout as apiLogout,
  register as apiRegister,
  setDemoMode,
  updateProfile as apiUpdateProfile,
} from '../api';
import { DEMO_TEACHER_USER, DEMO_USER } from '../data/demoData';
import { clearActiveDemoUser, getActiveDemoUser, resetDemoState, setActiveDemoUser } from '../data/demoApi';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [demo, setDemo] = useState(() => isDemoMode());

  useEffect(() => {
    let active = true;
    const wasDemoMode = isDemoMode();

    const finish = (nextUser, demoMode = false) => {
      if (!active) return;
      setDemoMode(demoMode);
      setDemo(demoMode);
      setUser(nextUser);
      setLoading(false);
    };

    // A live cookie takes priority over a stale demo flag left in localStorage.
    getLiveMe()
      .then((res) => {
        if (res.data?.user) finish(res.data.user, false);
        else if (wasDemoMode) finish(getActiveDemoUser(), true);
        else finish(null, false);
      })
      .catch(() => {
        if (wasDemoMode) finish(getActiveDemoUser(), true);
        else finish(null, false);
      });

    return () => { active = false; };
  }, []);

  const login = async (username, password) => {
    const res = await apiLogin(username, password);
    setDemoMode(false);
    setDemo(false);
    setUser(res.data.user);
    return res.data;
  };

  const register = async (payload) => {
    const res = await apiRegister(payload);
    setDemoMode(false);
    setDemo(false);
    setUser(res.data.user);
    return res.data;
  };

  const googleSignIn = async (idToken) => {
    const usingDemo = !idToken;
    const res = await apiGoogleSignIn(idToken);
    setDemoMode(usingDemo);
    setDemo(usingDemo);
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
    let nextUser;
    if (provider === 'teacher') {
      nextUser = DEMO_TEACHER_USER;
    } else if (provider === 'google') {
      nextUser = { ...DEMO_USER, provider: 'google', authProvider: 'google', emailVerified: true };
    } else {
      nextUser = DEMO_USER;
    }
    setActiveDemoUser(nextUser);
    setUser(nextUser);
    setLoading(false);
    return nextUser;
  };

  const logout = async () => {
    await apiLogout().catch(() => {});
    clearActiveDemoUser();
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
    // Reset belongs to the demo workspace only; live accounts never see it.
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

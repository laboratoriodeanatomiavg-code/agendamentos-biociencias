import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { isSupabaseConfigured, supabase } from '../lib/supabase';
import type { AppRole, AppUserSummary } from '../types';

interface AuthContextValue {
  sessionUser: AppUserSummary | null;
  availableUsers: AppUserSummary[];
  needsSetup: boolean;
  loading: boolean;
  authError: string | null;
  canEdit: boolean;
  isAdmin: boolean;
  refreshDirectory: () => Promise<void>;
  setupFirstAdmin: (nome: string, pin: string) => Promise<void>;
  loginWithPin: (nome: string, pin: string) => Promise<void>;
  markPinResetComplete: () => void;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

interface LoginApiResponse {
  needsSetup?: boolean;
  users?: AppUserSummary[];
  session?: {
    access_token: string;
    refresh_token: string;
  };
  user?: AppUserSummary;
  code?: string;
  error?: string;
}

const APP_USER_STORAGE_KEY = 'lab_saude_app_user_v1';

function getStoredAppUser(): AppUserSummary | null {
  try {
    const raw = typeof window !== 'undefined' ? localStorage.getItem(APP_USER_STORAGE_KEY) : null;
    return raw ? (JSON.parse(raw) as AppUserSummary) : null;
  } catch {
    return null;
  }
}

function setStoredAppUser(user: AppUserSummary | null) {
  try {
    if (typeof window !== 'undefined') {
      if (user) {
        localStorage.setItem(APP_USER_STORAGE_KEY, JSON.stringify(user));
      } else {
        localStorage.removeItem(APP_USER_STORAGE_KEY);
      }
    }
  } catch {
    // ignora erro de armazenamento
  }
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [sessionUser, setSessionUser] = useState<AppUserSummary | null>(() => getStoredAppUser());
  const [availableUsers, setAvailableUsers] = useState<AppUserSummary[]>([]);
  const [needsSetup, setNeedsSetup] = useState(false);
  const [loading, setLoading] = useState(true);
  const [authError, setAuthError] = useState<string | null>(null);

  const parseApiResponse = async (response: Response): Promise<LoginApiResponse> => {
    const text = await response.text();
    let payload: LoginApiResponse = {};
    try {
      payload = text ? (JSON.parse(text) as LoginApiResponse) : {};
    } catch {
      if (response.status === 429 || text.toLowerCase().includes('rate')) {
        throw new Error('Limite temporário de requisições excedido. Aguarde alguns segundos antes de tentar novamente.');
      }
      throw new Error(`Resposta inesperada do servidor: ${text.slice(0, 140)}`);
    }
    return payload;
  };

  const loadDirectory = useCallback(async () => {
    try {
      const response = await fetch('/api/login', {
        method: 'GET',
        cache: 'no-store',
      });
      const payload = await parseApiResponse(response);
      if (!response.ok) {
        console.warn('[AuthContext] Resposta não-200 de /api/login:', payload.error);
        return;
      }
      setNeedsSetup(Boolean(payload.needsSetup));
      setAvailableUsers(Array.isArray(payload.users) ? payload.users : []);
    } catch (err) {
      console.warn('[AuthContext] Falha ao consultar /api/login:', err);
    }
  }, []);

  const syncCurrentSessionUser = useCallback(async () => {
    if (!supabase) {
      setSessionUser(null);
      setStoredAppUser(null);
      return;
    }

    const { data: sessionData, error: sessionErr } = await supabase.auth.getSession();
    if (sessionErr || !sessionData.session) {
      // Se não há sessão válida no Supabase
      setSessionUser(null);
      setStoredAppUser(null);
      return;
    }

    const authUser = sessionData.session.user;
    const cachedUser = getStoredAppUser();

    // Extrai dados gravados no token da sessão Supabase
    const metaAppUserId =
      (authUser.app_metadata?.app_user_id as string) ||
      (authUser.user_metadata?.app_user_id as string) ||
      authUser.id;
    const metaPapel =
      (authUser.app_metadata?.papel as AppRole) ||
      (authUser.user_metadata?.papel as AppRole) ||
      'consulta';
    const metaNome =
      (authUser.user_metadata?.nome as string) ||
      (authUser.app_metadata?.nome as string) ||
      cachedUser?.nome ||
      '';

    if (cachedUser && (cachedUser.id === metaAppUserId || cachedUser.nome === metaNome)) {
      setSessionUser(cachedUser);
    } else if (metaNome) {
      const userFromMeta: AppUserSummary = {
        id: metaAppUserId,
        nome: metaNome,
        papel: metaPapel,
      };
      setSessionUser(userFromMeta);
      setStoredAppUser(userFromMeta);
    }

    // Tenta enriquecer/atualizar consultando app_users sem forçar logout caso haja falha temporária
    try {
      const { data: appUser, error: userErr } = await supabase
        .from('app_users')
        .select('id, nome, papel, ativo, pin_reset_pendente, pin_expira_em')
        .eq('auth_user_id', authUser.id)
        .maybeSingle();

      if (!userErr && appUser) {
        if (!appUser.ativo) {
          // Usuário foi inativado no banco
          await supabase.auth.signOut({ scope: 'local' });
          setSessionUser(null);
          setStoredAppUser(null);
          return;
        }

        const freshUser: AppUserSummary = {
          id: appUser.id,
          nome: appUser.nome,
          papel: appUser.papel as AppRole,
          pin_reset_pendente: Boolean(appUser.pin_reset_pendente),
          pin_expira_em: appUser.pin_expira_em ?? null,
        };
        setSessionUser(freshUser);
        setStoredAppUser(freshUser);
      }
    } catch (err) {
      console.warn('[AuthContext] Erro ao sincronizar app_users (mantendo sessão local):', err);
    }
  }, []);

  const initialize = useCallback(async () => {
    if (!isSupabaseConfigured || !supabase) {
      setLoading(false);
      return;
    }

    setLoading(true);
    setAuthError(null);
    try {
      await syncCurrentSessionUser();
    } catch (err) {
      console.warn('[AuthContext] Erro ao restaurar sessão inicial:', err);
    }

    try {
      await loadDirectory();
    } catch (err) {
      console.warn('[AuthContext] Erro ao consultar diretório inicial:', err);
    } finally {
      setLoading(false);
    }
  }, [loadDirectory, syncCurrentSessionUser]);

  useEffect(() => {
    void initialize();

    if (!supabase) return;
    const { data: listener } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === 'SIGNED_OUT' || (!session && event !== 'INITIAL_SESSION')) {
        setSessionUser(null);
        setStoredAppUser(null);
      } else if (event === 'TOKEN_REFRESHED' || event === 'SIGNED_IN') {
        void syncCurrentSessionUser();
      }
    });

    return () => {
      listener.subscription.unsubscribe();
    };
  }, [initialize, syncCurrentSessionUser]);

  const applyServerSession = useCallback(
    async (payload: LoginApiResponse) => {
      if (!supabase || !payload.session || !payload.user) {
        throw new Error('Resposta de autenticação incompleta.');
      }

      // Define a sessão no cliente Supabase (persistida no localStorage)
      const { error: setErr } = await supabase.auth.setSession({
        access_token: payload.session.access_token,
        refresh_token: payload.session.refresh_token,
      });

      if (setErr) {
        throw new Error(setErr.message || 'Falha ao ativar sessão no navegador.');
      }

      const confirmedUser: AppUserSummary = {
        id: payload.user.id,
        nome: payload.user.nome,
        papel: payload.user.papel,
        pin_reset_pendente: Boolean(payload.user.pin_reset_pendente),
        pin_expira_em: payload.user.pin_expira_em ?? null,
      };

      setSessionUser(confirmedUser);
      setStoredAppUser(confirmedUser);

      // Atualiza diretório em segundo plano sem abortar login
      try {
        await loadDirectory();
      } catch (dirErr) {
        console.warn('[AuthContext] Aviso ao recarregar diretório após login:', dirErr);
      }
    },
    [loadDirectory]
  );

  const setupFirstAdmin = useCallback(
    async (nome: string, pin: string) => {
      const response = await fetch('/api/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'setup-admin', nome, pin }),
      });
      const payload = await parseApiResponse(response);
      if (!response.ok) {
        throw new Error(payload.error || 'Erro ao cadastrar administrador inicial.');
      }
      await applyServerSession(payload);
    },
    [applyServerSession]
  );

  const loginWithPin = useCallback(
    async (nome: string, pin: string) => {
      const response = await fetch('/api/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'login', nome, pin }),
      });
      const payload = await parseApiResponse(response);
      if (!response.ok) {
        const err = new Error(payload.error || 'Falha na autenticação.') as Error & { code?: string };
        if (payload.code) {
          err.code = payload.code;
        }
        throw err;
      }
      await applyServerSession(payload);
    },
    [applyServerSession]
  );

  const markPinResetComplete = useCallback(() => {
    setSessionUser((prev) => {
      if (!prev) return null;
      const updated: AppUserSummary = {
        ...prev,
        pin_reset_pendente: false,
      };
      setStoredAppUser(updated);
      return updated;
    });
  }, []);

  const logout = useCallback(async () => {
    if (supabase) {
      await supabase.auth.signOut({ scope: 'local' });
    }
    setSessionUser(null);
    setStoredAppUser(null);
    try {
      await loadDirectory();
    } catch {
      // ignora erro ao sair
    }
  }, [loadDirectory]);

  const canEdit = sessionUser?.papel === 'admin' || sessionUser?.papel === 'coordenador';
  const isAdmin = sessionUser?.papel === 'admin';

  return (
    <AuthContext.Provider
      value={{
        sessionUser,
        availableUsers,
        needsSetup,
        loading,
        authError,
        canEdit,
        isAdmin,
        refreshDirectory: loadDirectory,
        setupFirstAdmin,
        loginWithPin,
        markPinResetComplete,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth deve ser utilizado dentro de AuthProvider.');
  }
  return ctx;
}

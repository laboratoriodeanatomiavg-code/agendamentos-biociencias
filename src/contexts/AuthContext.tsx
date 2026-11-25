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
  loginWithPin: (userId: string, pin: string) => Promise<void>;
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
  error?: string;
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [sessionUser, setSessionUser] = useState<AppUserSummary | null>(null);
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
    const response = await fetch('/api/login', {
      method: 'GET',
      cache: 'no-store',
    });
    const payload = await parseApiResponse(response);
    if (!response.ok) {
      throw new Error(payload.error || 'Erro ao consultar usuários cadastrados.');
    }
    setNeedsSetup(Boolean(payload.needsSetup));
    setAvailableUsers(Array.isArray(payload.users) ? payload.users : []);
  }, []);

  const syncCurrentSessionUser = useCallback(async () => {
    if (!supabase) {
      setSessionUser(null);
      return;
    }

    const { data: sessionData, error: sessionErr } = await supabase.auth.getSession();
    if (sessionErr || !sessionData.session) {
      setSessionUser(null);
      return;
    }

    const authUid = sessionData.session.user.id;
    const { data: appUser, error: userErr } = await supabase
      .from('app_users')
      .select('id, nome, papel, ativo')
      .eq('auth_user_id', authUid)
      .maybeSingle();

    if (userErr || !appUser || !appUser.ativo) {
      await supabase.auth.signOut({ scope: 'local' });
      setSessionUser(null);
      return;
    }

    setSessionUser({
      id: appUser.id,
      nome: appUser.nome,
      papel: appUser.papel as AppRole,
    });
  }, []);

  const initialize = useCallback(async () => {
    if (!isSupabaseConfigured || !supabase) {
      setLoading(false);
      return;
    }

    setLoading(true);
    setAuthError(null);
    try {
      await Promise.all([loadDirectory(), syncCurrentSessionUser()]);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Falha ao inicializar sessão.');
    } finally {
      setLoading(false);
    }
  }, [loadDirectory, syncCurrentSessionUser]);

  useEffect(() => {
    void initialize();

    if (!supabase) return;
    const { data: listener } = supabase.auth.onAuthStateChange((event) => {
      if (event === 'SIGNED_OUT') {
        setSessionUser(null);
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

      // Garante encerramento completo de sessão anterior antes de assumir outro usuário
      await supabase.auth.signOut({ scope: 'local' });

      const { error: setErr } = await supabase.auth.setSession({
        access_token: payload.session.access_token,
        refresh_token: payload.session.refresh_token,
      });

      if (setErr) {
        throw new Error(setErr.message || 'Falha ao ativar sessão no navegador.');
      }

      const { data: verifiedUser, error: verifyErr } = await supabase
        .from('app_users')
        .select('id, nome, papel, ativo')
        .eq('id', payload.user.id)
        .maybeSingle();

      if (verifyErr || !verifiedUser || !verifiedUser.ativo) {
        await supabase.auth.signOut({ scope: 'local' });
        throw new Error('Não foi possível validar o perfil autenticado no banco.');
      }

      setSessionUser({
        id: verifiedUser.id,
        nome: verifiedUser.nome,
        papel: verifiedUser.papel as AppRole,
      });
      await loadDirectory();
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
    async (userId: string, pin: string) => {
      const response = await fetch('/api/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'login', userId, pin }),
      });
      const payload = await parseApiResponse(response);
      if (!response.ok) {
        throw new Error(payload.error || 'Falha na autenticação.');
      }
      await applyServerSession(payload);
    },
    [applyServerSession]
  );

  const logout = useCallback(async () => {
    if (supabase) {
      await supabase.auth.signOut({ scope: 'local' });
    }
    setSessionUser(null);
    try {
      await loadDirectory();
    } catch {
      // ignora erro de refresh do diretório ao sair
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

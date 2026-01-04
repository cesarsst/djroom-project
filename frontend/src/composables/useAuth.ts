import { ref, computed } from "vue";
import { useRouter } from "vue-router";
import { useAuthStore } from "../stores/authStore";

/**
 * Interface de conta do usuário
 */
export interface Account {
  _id: string;
  username: string;
  email: string;
  createdAt: string;
  lastLogin?: string;
  isActive: boolean;
  role: "user" | "admin";
}

/**
 * DTO para registro
 */
export interface RegisterDTO {
  username: string;
  email: string;
  password: string;
}

/**
 * DTO para login
 */
export interface LoginDTO {
  email: string;
  password: string;
}

/**
 * Composable para gerenciamento de autenticação
 * Agora usa authStore para manter consistência global
 */
export function useAuth() {
  const router = useRouter();
  const authStore = useAuthStore();
  const apiBaseUrl = import.meta.env.VITE_API_URL || "http://localhost:3000";
  const apiAuthUrl = `${apiBaseUrl}/api/auth`;

  // Estado local apenas para loading e errors
  const isLoading = ref(false);
  const error = ref<string | null>(null);

  // Use computed from authStore instead of local state
  const isAuthenticated = computed(() => authStore.isAuthenticated);
  const username = computed(() => authStore.username);
  const email = computed(() => authStore.email);
  const role = computed(() => authStore.role);
  const isAdmin = computed(() => authStore.isAdmin);
  const account = computed(() => authStore.account);
  const token = computed(() => authStore.token);

  /**
   * Inicializa o estado de autenticação do localStorage
   * Não precisa mais - authStore já faz isso automaticamente
   */
  const initialize = () => {
    // authStore.initialize() is called automatically when store is created
    console.log("[useAuth] Auth store already initialized");
  };

  /**
   * Salva o token e conta no authStore
   */
  const saveAuth = (authToken: string, authAccount: Account) => {
    authStore.setAuth(authToken, authAccount);
  };

  /**
   * Registra um novo usuário
   */
  const register = async (data: RegisterDTO): Promise<boolean> => {
    isLoading.value = true;
    error.value = null;

    try {
      const response = await fetch(`${apiAuthUrl}/register`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify(data),
      });

      const result = await response.json();

      if (!response.ok) {
        error.value = result.message || "Registration failed";
        return false;
      }

      // Salva autenticação
      saveAuth(result.token, result.account);
      return true;
    } catch (err) {
      error.value = err instanceof Error ? err.message : "Network error";
      return false;
    } finally {
      isLoading.value = false;
    }
  };

  /**
   * Realiza login
   */
  const login = async (data: LoginDTO): Promise<boolean> => {
    isLoading.value = true;
    error.value = null;

    try {
      const response = await fetch(`${apiAuthUrl}/login`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify(data),
      });

      const result = await response.json();

      if (!response.ok) {
        error.value = result.message || "Login failed";
        return false;
      }

      // Salva autenticação
      saveAuth(result.token, result.account);
      return true;
    } catch (err) {
      error.value = err instanceof Error ? err.message : "Network error";
      return false;
    } finally {
      isLoading.value = false;
    }
  };

  /**
   * Realiza logout
   */
  /**
   * Realiza logout
   */
  const logout = () => {
    console.log("[useAuth] Logging out - clearing authStore");
    authStore.clearAuth();
    router.push({ name: "login" });
  };

  /**
   * Obtém o perfil do usuário autenticado
   */
  const fetchProfile = async (): Promise<boolean> => {
    if (!authStore.token) {
      return false;
    }

    isLoading.value = true;
    error.value = null;

    try {
      const response = await fetch(`${apiAuthUrl}/me`, {
        headers: authStore.getAuthHeader() as HeadersInit,
      });

      const result = await response.json();

      if (!response.ok) {
        if (response.status === 401) {
          // Token inválido ou expirado
          logout();
        }
        error.value = result.message || "Failed to fetch profile";
        return false;
      }

      authStore.updateAccount(result.account);
      return true;
    } catch (err) {
      error.value = err instanceof Error ? err.message : "Network error";
      return false;
    } finally {
      isLoading.value = false;
    }
  };

  /**
   * Atualiza o perfil do usuário
   */
  const updateProfile = async (username: string): Promise<boolean> => {
    if (!authStore.token) {
      return false;
    }

    isLoading.value = true;
    error.value = null;

    try {
      const headers: HeadersInit = {
        "Content-Type": "application/json",
        ...authStore.getAuthHeader(),
      };
      const response = await fetch(`${apiAuthUrl}/profile`, {
        method: "PUT",
        headers,
        body: JSON.stringify({ username }),
      });

      const result = await response.json();

      if (!response.ok) {
        error.value = result.message || "Failed to update profile";
        return false;
      }

      authStore.updateAccount(result.account);
      return true;
    } catch (err) {
      error.value = err instanceof Error ? err.message : "Network error";
      return false;
    } finally {
      isLoading.value = false;
    }
  };

  /**
   * Altera a senha do usuário
   */
  const changePassword = async (
    currentPassword: string,
    newPassword: string
  ): Promise<boolean> => {
    if (!authStore.token) {
      return false;
    }

    isLoading.value = true;
    error.value = null;

    try {
      const headers: HeadersInit = {
        "Content-Type": "application/json",
        ...authStore.getAuthHeader(),
      };
      const response = await fetch(`${apiAuthUrl}/change-password`, {
        method: "POST",
        headers,
        body: JSON.stringify({ currentPassword, newPassword }),
      });

      const result = await response.json();

      if (!response.ok) {
        error.value = result.message || "Failed to change password";
        return false;
      }

      return true;
    } catch (err) {
      error.value = err instanceof Error ? err.message : "Network error";
      return false;
    } finally {
      isLoading.value = false;
    }
  };

  /**
   * Limpa o erro
   */
  const clearError = () => {
    error.value = null;
  };

  /**
   * Obtém o header de autorização para requisições
   */
  const getAuthHeader = () => {
    return authStore.getAuthHeader();
  };

  // Inicializa ao criar o composable
  initialize();

  return {
    // Estado
    account,
    token,
    isLoading,
    error,
    // Computed
    isAuthenticated,
    username,
    email,
    role,
    isAdmin,
    // Métodos
    register,
    login,
    logout,
    fetchProfile,
    updateProfile,
    changePassword,
    clearError,
    getAuthHeader,
  };
}

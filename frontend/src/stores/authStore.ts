import { defineStore } from "pinia";
import { ref, computed } from "vue";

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
 * Store de autenticação (Pinia)
 * Gerencia estado global de autenticação
 */
export const useAuthStore = defineStore("auth", () => {
  // Estado
  const account = ref<Account | null>(null);
  const token = ref<string | null>(null);
  const isLoading = ref(false);

  // Computed
  const isAuthenticated = computed(() => !!token.value && !!account.value);
  const username = computed(() => account.value?.username || "");
  const email = computed(() => account.value?.email || "");
  const role = computed(() => account.value?.role || "user");
  const isAdmin = computed(() => role.value === "admin");

  /**
   * Inicializa o estado de autenticação do localStorage
   */
  const initialize = () => {
    const savedToken = localStorage.getItem("auth_token");
    const savedAccount = localStorage.getItem("auth_account");

    if (savedToken && savedAccount) {
      try {
        token.value = savedToken;
        account.value = JSON.parse(savedAccount);
      } catch (err) {
        console.error("Failed to parse saved account:", err);
        clearAuth();
      }
    }
  };

  /**
   * Salva o token e conta
   */
  const setAuth = (authToken: string, authAccount: Account) => {
    token.value = authToken;
    account.value = authAccount;
    localStorage.setItem("auth_token", authToken);
    localStorage.setItem("auth_account", JSON.stringify(authAccount));
  };

  /**
   * Atualiza apenas os dados da conta
   */
  const updateAccount = (authAccount: Account) => {
    account.value = authAccount;
    localStorage.setItem("auth_account", JSON.stringify(authAccount));
  };

  /**
   * Limpa autenticação
   */
  const clearAuth = () => {
    token.value = null;
    account.value = null;
    localStorage.removeItem("auth_token");
    localStorage.removeItem("auth_account");
  };

  /**
   * Obtém o header de autorização
   */
  const getAuthHeader = (): Record<string, string> => {
    return token.value ? { Authorization: `Bearer ${token.value}` } : {};
  };

  // Inicializa ao criar a store
  initialize();

  return {
    // Estado
    account,
    token,
    isLoading,
    // Computed
    isAuthenticated,
    username,
    email,
    role,
    isAdmin,
    // Métodos
    setAuth,
    updateAccount,
    clearAuth,
    getAuthHeader,
  };
});

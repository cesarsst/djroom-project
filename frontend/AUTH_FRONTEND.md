# Frontend Authentication Documentation

## 📁 Estrutura de Arquivos

```
frontend/src/
├── composables/
│   └── useAuth.ts              # Composable de autenticação
├── stores/
│   └── authStore.ts            # Store Pinia para estado global
├── views/
│   ├── LoginView.vue           # Tela de login
│   ├── RegisterView.vue        # Tela de registro
│   └── ProfileView.vue         # Tela de perfil do usuário
└── router/
    └── index.ts                # Rotas da aplicação
```

## 🎨 Componentes Criados

### 1. **LoginView.vue**

- Tela de login com email e senha
- Validação de campos
- Mensagens de erro
- Redirecionamento automático após login
- Link para registro

**Rota:** `/login`

### 2. **RegisterView.vue**

- Tela de registro com username, email e senha
- Validação de senha (mínimo 6 caracteres)
- Confirmação de senha
- Mensagens de erro e sucesso
- Link para login

**Rota:** `/register`

### 3. **ProfileView.vue**

- Informações da conta (email, role, datas)
- Atualização de username
- Alteração de senha
- Logout
- Exibição de badge para admins

**Rota:** `/profile` (protegida)

## 🔧 Composable `useAuth`

Gerencia toda a lógica de autenticação:

### Estado Reativo

```typescript
const {
  // Estado
  account, // Dados da conta
  token, // Token JWT
  isLoading, // Estado de carregamento
  error, // Mensagens de erro

  // Computed
  isAuthenticated, // Boolean: está autenticado?
  username, // Nome do usuário
  email, // Email do usuário
  role, // Role (user/admin)
  isAdmin, // Boolean: é admin?

  // Métodos
  register, // Registrar novo usuário
  login, // Fazer login
  logout, // Fazer logout
  fetchProfile, // Buscar perfil atualizado
  updateProfile, // Atualizar username
  changePassword, // Alterar senha
  clearError, // Limpar erros
  getAuthHeader, // Obter header de autorização
} = useAuth();
```

### Métodos Principais

#### `register(data: RegisterDTO)`

```typescript
const success = await register({
  username: "johndoe",
  email: "john@example.com",
  password: "password123",
});

if (success) {
  // Usuário registrado e logado automaticamente
  router.push({ name: "home" });
}
```

#### `login(data: LoginDTO)`

```typescript
const success = await login({
  email: "john@example.com",
  password: "password123",
});

if (success) {
  // Token salvo no localStorage
  router.push({ name: "home" });
}
```

#### `logout()`

```typescript
logout(); // Limpa localStorage e redireciona para /login
```

#### `updateProfile(username: string)`

```typescript
const success = await updateProfile("newusername");
if (success) {
  console.log("Username atualizado!");
}
```

#### `changePassword(currentPassword: string, newPassword: string)`

```typescript
const success = await changePassword("oldpass", "newpass");
if (success) {
  console.log("Senha alterada!");
}
```

## 🏪 Store Pinia `useAuthStore`

Store centralizada para gerenciamento de estado de autenticação:

```typescript
import { useAuthStore } from "@/stores/authStore";

const authStore = useAuthStore();

// Acessar estado
console.log(authStore.isAuthenticated);
console.log(authStore.username);
console.log(authStore.token);

// Métodos
authStore.setAuth(token, account);
authStore.updateAccount(account);
authStore.clearAuth();
authStore.getAuthHeader(); // { Authorization: "Bearer <token>" }
```

## 🔒 Persistência de Dados

### LocalStorage

Os dados de autenticação são salvos automaticamente no `localStorage`:

```javascript
// Chaves utilizadas
localStorage.getItem("auth_token"); // Token JWT
localStorage.getItem("auth_account"); // Dados da conta (JSON)
```

### Inicialização Automática

Ao recarregar a página, o composable `useAuth` e a store `useAuthStore` automaticamente:

1. Buscam os dados do localStorage
2. Restauram o estado de autenticação
3. Mantêm o usuário logado

## 🎨 Design e Estilo

### Paleta de Cores

- **Primary:** `#667eea` (roxo)
- **Secondary:** `#764ba2` (roxo escuro)
- **Success:** `#28a745` (verde)
- **Danger:** `#dc3545` (vermelho)
- **Background Gradient:** `linear-gradient(135deg, #667eea 0%, #764ba2 100%)`

### Componentes de UI

- Inputs com bordas suaves e transições
- Botões com hover effects e shadow
- Cards com border-radius e sombras
- Mensagens de erro/sucesso com ícones
- Layout responsivo

## 🛣️ Rotas

### Rotas Públicas

```typescript
/login       -> LoginView.vue
/register    -> RegisterView.vue
/            -> HomeView.vue (com opções de login/register)
```

### Rotas Protegidas

```typescript
/profile     -> ProfileView.vue (requer autenticação)
/game/:id?   -> GameView.vue
```

## 🔐 Integração com HomeView

A `HomeView` foi atualizada com:

### Barra de Autenticação

```vue
<!-- Quando autenticado -->
<div class="auth-bar">
  <div class="user-info">
    <span>👤</span>
    <span>{{ username }}</span>
  </div>
  <div class="auth-actions">
    <button @click="goToProfile">Profile</button>
    <button @click="handleLogout">Logout</button>
  </div>
</div>

<!-- Quando NÃO autenticado -->
<div class="auth-bar">
  <button @click="goToLogin">Login</button>
  <button @click="goToRegister">Register</button>
</div>
```

## 📡 Comunicação com API

### Base URL

```typescript
const apiBaseUrl = import.meta.env.VITE_API_URL || "http://localhost:3000";
const apiAuthUrl = `${apiBaseUrl}/api/auth`;
```

### Headers de Autenticação

Para requisições autenticadas, use:

```typescript
const { getAuthHeader } = useAuth();

fetch(url, {
  headers: {
    "Content-Type": "application/json",
    ...getAuthHeader(), // Adiciona Authorization: Bearer <token>
  },
});
```

### Exemplo Completo

```typescript
const { getAuthHeader } = useAuth();

const response = await fetch(`${apiBaseUrl}/api/protected-route`, {
  method: "GET",
  headers: {
    ...getAuthHeader(),
  },
});

if (response.status === 401) {
  // Token expirado ou inválido
  logout();
}
```

## 🔄 Fluxo de Autenticação

### 1. Registro

```
User → RegisterView → useAuth.register() → API /api/auth/register
  ← Token + Account ← localStorage.setItem() → Redirect to Home
```

### 2. Login

```
User → LoginView → useAuth.login() → API /api/auth/login
  ← Token + Account ← localStorage.setItem() → Redirect to Home
```

### 3. Acesso a Rota Protegida

```
User → Protected Route → Check isAuthenticated
  ✓ Authorized → Continue
  ✗ Unauthorized → Redirect to Login
```

### 4. Logout

```
User → Logout Button → useAuth.logout()
  → localStorage.removeItem() → Redirect to Login
```

## ⚡ Funcionalidades Implementadas

### ✅ Autenticação

- [x] Login com email e senha
- [x] Registro de novo usuário
- [x] Logout
- [x] Persistência de sessão (localStorage)
- [x] Restauração automática de sessão

### ✅ Gerenciamento de Conta

- [x] Visualizar perfil
- [x] Atualizar username
- [x] Alterar senha
- [x] Exibir informações da conta

### ✅ UI/UX

- [x] Validação de formulários
- [x] Mensagens de erro/sucesso
- [x] Estados de loading
- [x] Design responsivo
- [x] Transições suaves

### ✅ Segurança

- [x] Token JWT armazenado localmente
- [x] Headers de autorização automáticos
- [x] Logout em caso de token inválido
- [x] Validação de senha

## 🎯 Exemplo de Uso Completo

```vue
<template>
  <div v-if="isAuthenticated">
    <p>Welcome, {{ username }}!</p>
    <button @click="goToProfile">My Profile</button>
    <button @click="handleLogout">Logout</button>
  </div>
  <div v-else>
    <button @click="goToLogin">Login</button>
    <button @click="goToRegister">Register</button>
  </div>
</template>

<script setup>
import { useAuth } from "@/composables/useAuth";
import { useRouter } from "vue-router";

const router = useRouter();
const { isAuthenticated, username, logout } = useAuth();

const goToProfile = () => router.push({ name: "profile" });
const goToLogin = () => router.push({ name: "login" });
const goToRegister = () => router.push({ name: "register" });

const handleLogout = () => {
  if (confirm("Are you sure?")) {
    logout();
  }
};
</script>
```

## 🚀 Próximos Passos (Opcionais)

### Melhorias Sugeridas

1. **Route Guards:** Implementar guards no router para proteger rotas
2. **Token Refresh:** Implementar refresh token
3. **Verificação de Email:** Adicionar verificação de email
4. **Esqueci minha senha:** Funcionalidade de reset de senha
5. **2FA:** Autenticação de dois fatores
6. **Social Login:** Login com Google, GitHub, etc.
7. **Avatar:** Upload e gerenciamento de avatar do usuário

### Exemplo de Route Guard

```typescript
router.beforeEach((to, from, next) => {
  const { isAuthenticated } = useAuth();

  if (to.meta.requiresAuth && !isAuthenticated.value) {
    next({ name: "login" });
  } else {
    next();
  }
});
```

## 📝 Variáveis de Ambiente

Crie um arquivo `.env` na raiz do frontend:

```bash
VITE_API_URL=http://localhost:3000
VITE_WS_URL=ws://localhost:3000
```

## 🐛 Troubleshooting

### Problema: Token não persiste após reload

**Solução:** Verifique se o localStorage está habilitado no navegador

### Problema: Erro de CORS

**Solução:** Configure CORS no backend para aceitar requisições do frontend

### Problema: Token expirado

**Solução:** O sistema automaticamente faz logout. Considere implementar refresh token.

---

**Desenvolvido com Vue 3 + TypeScript + Pinia** 🚀

<template>
  <div class="login-view">
    <div class="container">
      <div class="header">
        <h1>🎮 Welcome Back</h1>
        <p>Sign in to your account</p>
      </div>

      <form @submit.prevent="handleLogin" class="login-form">
        <!-- Error Message -->
        <div v-if="error" class="error-message">
          <span class="error-icon">⚠️</span>
          {{ error }}
        </div>

        <!-- Email Input -->
        <div class="form-group">
          <label for="email">Email</label>
          <input
            id="email"
            v-model="email"
            type="email"
            placeholder="your@email.com"
            required
            :disabled="isLoading"
            class="input"
          />
        </div>

        <!-- Password Input -->
        <div class="form-group">
          <label for="password">Password</label>
          <input
            id="password"
            v-model="password"
            type="password"
            placeholder="Enter your password"
            required
            :disabled="isLoading"
            class="input"
          />
        </div>

        <!-- Submit Button -->
        <button type="submit" class="btn btn-primary" :disabled="isLoading">
          <span v-if="isLoading">🔄 Logging in...</span>
          <span v-else>🚀 Login</span>
        </button>

        <!-- Register Link -->
        <div class="footer-links">
          <p>
            Don't have an account?
            <router-link to="/register" class="link">Create one</router-link>
          </p>
        </div>

        <!-- Back to Home -->
        <button
          type="button"
          @click="goHome"
          class="btn btn-secondary"
          :disabled="isLoading"
        >
          ← Back to Home
        </button>
      </form>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, onMounted } from "vue";
import { useRouter } from "vue-router";
import { useAuth } from "../composables/useAuth";

const router = useRouter();
const { login, isLoading, error, clearError, isAuthenticated } = useAuth();

const email = ref("");
const password = ref("");

onMounted(() => {
  // Se já estiver autenticado, redireciona para home
  if (isAuthenticated.value) {
    router.push({ name: "home" });
  }
});

const handleLogin = async () => {
  clearError();

  if (!email.value || !password.value) {
    return;
  }

  const success = await login({
    email: email.value,
    password: password.value,
  });

  if (success) {
    router.push({ name: "home" });
  }
};

const goHome = () => {
  router.push({ name: "home" });
};
</script>

<style scoped>
.login-view {
  display: flex;
  justify-content: center;
  align-items: center;
  min-height: 100vh;
  background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
  padding: 2rem;
}

.container {
  background: white;
  padding: 3rem;
  border-radius: 1rem;
  box-shadow: 0 10px 30px rgba(0, 0, 0, 0.2);
  max-width: 450px;
  width: 100%;
}

.header {
  text-align: center;
  margin-bottom: 2rem;
}

.header h1 {
  color: #333;
  margin-bottom: 0.5rem;
  font-size: 2rem;
}

.header p {
  color: #666;
  font-size: 1rem;
}

.login-form {
  display: flex;
  flex-direction: column;
  gap: 1.5rem;
}

.error-message {
  background: #fee;
  color: #c33;
  padding: 1rem;
  border-radius: 0.5rem;
  border: 1px solid #fcc;
  display: flex;
  align-items: center;
  gap: 0.5rem;
  font-size: 0.9rem;
}

.error-icon {
  font-size: 1.2rem;
}

.form-group {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
}

.form-group label {
  color: #333;
  font-weight: 600;
  font-size: 0.9rem;
}

.input {
  padding: 1rem;
  border: 2px solid #e0e0e0;
  border-radius: 0.5rem;
  font-size: 1rem;
  transition: border-color 0.3s ease;
  background: white;
}

.input:focus {
  outline: none;
  border-color: #667eea;
}

.input:disabled {
  background: #f5f5f5;
  cursor: not-allowed;
}

.btn {
  padding: 1rem 2rem;
  border: none;
  border-radius: 0.5rem;
  font-size: 1rem;
  font-weight: 600;
  cursor: pointer;
  transition: all 0.3s ease;
}

.btn:disabled {
  opacity: 0.6;
  cursor: not-allowed;
  transform: none !important;
}

.btn-primary {
  background: #667eea;
  color: white;
}

.btn-primary:hover:not(:disabled) {
  background: #5568d3;
  transform: translateY(-2px);
  box-shadow: 0 5px 15px rgba(102, 126, 234, 0.4);
}

.btn-secondary {
  background: #6c757d;
  color: white;
}

.btn-secondary:hover:not(:disabled) {
  background: #5a6268;
  transform: translateY(-2px);
  box-shadow: 0 5px 15px rgba(108, 117, 125, 0.3);
}

.footer-links {
  text-align: center;
  color: #666;
  font-size: 0.9rem;
}

.footer-links p {
  margin: 0;
}

.link {
  color: #667eea;
  text-decoration: none;
  font-weight: 600;
  transition: color 0.3s ease;
}

.link:hover {
  color: #5568d3;
  text-decoration: underline;
}

/* Responsive */
@media (max-width: 500px) {
  .container {
    padding: 2rem 1.5rem;
  }

  .header h1 {
    font-size: 1.5rem;
  }
}
</style>

<template>
  <div class="register-view">
    <div class="container">
      <div class="header">
        <h1>🎮 Join the Game</h1>
        <p>Create your account to get started</p>
      </div>

      <form @submit.prevent="handleRegister" class="register-form">
        <!-- Error Message -->
        <div v-if="error" class="error-message">
          <span class="error-icon">⚠️</span>
          {{ error }}
        </div>

        <!-- Success Message -->
        <div v-if="successMessage" class="success-message">
          <span class="success-icon">✅</span>
          {{ successMessage }}
        </div>

        <!-- Username Input -->
        <div class="form-group">
          <label for="username">Username</label>
          <input
            id="username"
            v-model="username"
            type="text"
            placeholder="Choose a username"
            required
            :disabled="isLoading"
            class="input"
            minlength="3"
            maxlength="20"
          />
          <small class="hint">3-20 characters</small>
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
            placeholder="Create a password"
            required
            :disabled="isLoading"
            class="input"
            minlength="6"
          />
          <small class="hint">Minimum 6 characters</small>
        </div>

        <!-- Confirm Password Input -->
        <div class="form-group">
          <label for="confirmPassword">Confirm Password</label>
          <input
            id="confirmPassword"
            v-model="confirmPassword"
            type="password"
            placeholder="Confirm your password"
            required
            :disabled="isLoading"
            class="input"
            minlength="6"
          />
          <small v-if="passwordMismatch" class="error-hint">
            Passwords don't match
          </small>
        </div>

        <!-- Submit Button -->
        <button
          type="submit"
          class="btn btn-primary"
          :disabled="isLoading || !!passwordMismatch"
        >
          <span v-if="isLoading">🔄 Creating account...</span>
          <span v-else>🚀 Create Account</span>
        </button>

        <!-- Login Link -->
        <div class="footer-links">
          <p>
            Already have an account?
            <router-link to="/login" class="link">Sign in</router-link>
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
import { ref, computed, onMounted } from "vue";
import { useRouter } from "vue-router";
import { useAuth } from "../composables/useAuth";

const router = useRouter();
const { register, isLoading, error, clearError, isAuthenticated } = useAuth();

const username = ref("");
const email = ref("");
const password = ref("");
const confirmPassword = ref("");
const successMessage = ref("");

const passwordMismatch = computed(() => {
  return (
    password.value &&
    confirmPassword.value &&
    password.value !== confirmPassword.value
  );
});

onMounted(() => {
  // Se já estiver autenticado, redireciona para home
  if (isAuthenticated.value) {
    router.push({ name: "home" });
  }
});

const handleRegister = async () => {
  clearError();
  successMessage.value = "";

  // Validações
  if (!username.value || !email.value || !password.value) {
    return;
  }

  if (password.value !== confirmPassword.value) {
    return;
  }

  if (password.value.length < 6) {
    return;
  }

  const success = await register({
    username: username.value,
    email: email.value,
    password: password.value,
  });

  if (success) {
    successMessage.value = "Account created successfully! Redirecting...";
    setTimeout(() => {
      router.push({ name: "home" });
    }, 1500);
  }
};

const goHome = () => {
  router.push({ name: "home" });
};
</script>

<style scoped>
.register-view {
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

.register-form {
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

.success-message {
  background: #efe;
  color: #3a3;
  padding: 1rem;
  border-radius: 0.5rem;
  border: 1px solid #cfc;
  display: flex;
  align-items: center;
  gap: 0.5rem;
  font-size: 0.9rem;
}

.error-icon,
.success-icon {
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

.hint {
  color: #999;
  font-size: 0.8rem;
  margin-top: -0.25rem;
}

.error-hint {
  color: #c33;
  font-size: 0.8rem;
  font-weight: 600;
  margin-top: -0.25rem;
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

  .register-form {
    gap: 1.25rem;
  }
}
</style>

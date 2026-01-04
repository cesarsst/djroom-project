<template>
  <div class="profile-view">
    <div class="container">
      <div class="header">
        <button @click="goBack" class="btn-back">← Back</button>
        <h1>👤 My Profile</h1>
      </div>

      <!-- Account Info Card -->
      <div class="card">
        <h2>Account Information</h2>

        <!-- Success/Error Messages -->
        <div v-if="successMessage" class="success-message">
          <span class="success-icon">✅</span>
          {{ successMessage }}
        </div>
        <div v-if="error" class="error-message">
          <span class="error-icon">⚠️</span>
          {{ error }}
        </div>

        <div class="info-grid">
          <div class="info-item">
            <label>Email</label>
            <p>{{ email }}</p>
          </div>
          <div class="info-item">
            <label>Role</label>
            <p class="role-badge" :class="role">
              {{ role === "admin" ? "👑 Admin" : "👤 User" }}
            </p>
          </div>
          <div class="info-item" v-if="account?.lastLogin">
            <label>Last Login</label>
            <p>{{ formatDate(account.lastLogin) }}</p>
          </div>
          <div class="info-item">
            <label>Member Since</label>
            <p>{{ formatDate(account?.createdAt || "") }}</p>
          </div>
        </div>
      </div>

      <!-- Update Username Card -->
      <div class="card">
        <h2>Update Username</h2>
        <form @submit.prevent="handleUpdateUsername" class="form">
          <div class="form-group">
            <label for="username">Username</label>
            <input
              id="username"
              v-model="newUsername"
              type="text"
              placeholder="Enter new username"
              :disabled="isLoading"
              class="input"
              minlength="3"
              maxlength="20"
            />
          </div>
          <button
            type="submit"
            class="btn btn-primary"
            :disabled="isLoading || !newUsername || newUsername === username"
          >
            <span v-if="isLoading">🔄 Updating...</span>
            <span v-else>Update Username</span>
          </button>
        </form>
      </div>

      <!-- Change Password Card -->
      <div class="card">
        <h2>Change Password</h2>
        <form @submit.prevent="handleChangePassword" class="form">
          <div class="form-group">
            <label for="currentPassword">Current Password</label>
            <input
              id="currentPassword"
              v-model="currentPassword"
              type="password"
              placeholder="Enter current password"
              :disabled="isLoading"
              class="input"
            />
          </div>
          <div class="form-group">
            <label for="newPassword">New Password</label>
            <input
              id="newPassword"
              v-model="newPassword"
              type="password"
              placeholder="Enter new password"
              :disabled="isLoading"
              class="input"
              minlength="6"
            />
            <small class="hint">Minimum 6 characters</small>
          </div>
          <div class="form-group">
            <label for="confirmNewPassword">Confirm New Password</label>
            <input
              id="confirmNewPassword"
              v-model="confirmNewPassword"
              type="password"
              placeholder="Confirm new password"
              :disabled="isLoading"
              class="input"
            />
            <small v-if="passwordMismatch" class="error-hint">
              Passwords don't match
            </small>
          </div>
          <button
            type="submit"
            class="btn btn-primary"
            :disabled="
              isLoading ||
              !currentPassword ||
              !newPassword ||
              !confirmNewPassword ||
              !!passwordMismatch
            "
          >
            <span v-if="isLoading">🔄 Changing...</span>
            <span v-else>Change Password</span>
          </button>
        </form>
      </div>

      <!-- Danger Zone -->
      <div class="card danger-card">
        <h2>🚨 Danger Zone</h2>
        <p>Once you logout, you'll need to sign in again.</p>
        <button @click="handleLogout" class="btn btn-danger">Logout</button>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, onMounted } from "vue";
import { useRouter } from "vue-router";
import { useAuth } from "../composables/useAuth";

const router = useRouter();
const {
  account,
  username,
  email,
  role,
  isLoading,
  error,
  clearError,
  updateProfile,
  changePassword,
  logout,
  fetchProfile,
} = useAuth();

const newUsername = ref("");
const currentPassword = ref("");
const newPassword = ref("");
const confirmNewPassword = ref("");
const successMessage = ref("");

const passwordMismatch = computed(() => {
  return (
    newPassword.value &&
    confirmNewPassword.value &&
    newPassword.value !== confirmNewPassword.value
  );
});

onMounted(async () => {
  newUsername.value = username.value;
  await fetchProfile();
});

const handleUpdateUsername = async () => {
  clearError();
  successMessage.value = "";

  if (!newUsername.value || newUsername.value === username.value) {
    return;
  }

  const success = await updateProfile(newUsername.value);

  if (success) {
    successMessage.value = "Username updated successfully!";
    setTimeout(() => {
      successMessage.value = "";
    }, 3000);
  }
};

const handleChangePassword = async () => {
  clearError();
  successMessage.value = "";

  if (
    !currentPassword.value ||
    !newPassword.value ||
    !confirmNewPassword.value
  ) {
    return;
  }

  if (newPassword.value !== confirmNewPassword.value) {
    return;
  }

  const success = await changePassword(
    currentPassword.value,
    newPassword.value
  );

  if (success) {
    successMessage.value = "Password changed successfully!";
    currentPassword.value = "";
    newPassword.value = "";
    confirmNewPassword.value = "";
    setTimeout(() => {
      successMessage.value = "";
    }, 3000);
  }
};

const handleLogout = () => {
  if (confirm("Are you sure you want to logout?")) {
    logout();
  }
};

const goBack = () => {
  router.push({ name: "home" });
};

const formatDate = (dateString: string) => {
  if (!dateString) return "";
  const date = new Date(dateString);
  return date.toLocaleDateString("en-US", {
    year: "numeric",
    month: "long",
    day: "numeric",
  });
};
</script>

<style scoped>
.profile-view {
  min-height: 100vh;
  background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
  padding: 2rem;
}

.container {
  max-width: 800px;
  margin: 0 auto;
}

.header {
  display: flex;
  align-items: center;
  gap: 1rem;
  margin-bottom: 2rem;
}

.header h1 {
  color: white;
  margin: 0;
  font-size: 2rem;
}

.btn-back {
  background: rgba(255, 255, 255, 0.2);
  color: white;
  border: 2px solid rgba(255, 255, 255, 0.3);
  padding: 0.5rem 1rem;
  border-radius: 0.5rem;
  font-size: 1rem;
  font-weight: 600;
  cursor: pointer;
  transition: all 0.3s ease;
}

.btn-back:hover {
  background: rgba(255, 255, 255, 0.3);
  transform: translateX(-3px);
}

.card {
  background: white;
  padding: 2rem;
  border-radius: 1rem;
  box-shadow: 0 5px 20px rgba(0, 0, 0, 0.15);
  margin-bottom: 1.5rem;
}

.card h2 {
  color: #333;
  margin: 0 0 1.5rem 0;
  font-size: 1.5rem;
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
  margin-bottom: 1.5rem;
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
  margin-bottom: 1.5rem;
}

.success-icon,
.error-icon {
  font-size: 1.2rem;
}

.info-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
  gap: 1.5rem;
}

.info-item label {
  display: block;
  color: #999;
  font-size: 0.85rem;
  font-weight: 600;
  text-transform: uppercase;
  margin-bottom: 0.5rem;
}

.info-item p {
  color: #333;
  font-size: 1.1rem;
  font-weight: 500;
  margin: 0;
}

.role-badge {
  display: inline-block;
  padding: 0.5rem 1rem;
  border-radius: 0.5rem;
  font-weight: 600;
  font-size: 0.9rem !important;
}

.role-badge.admin {
  background: #ffd700;
  color: #333;
}

.role-badge.user {
  background: #667eea;
  color: white;
}

.form {
  display: flex;
  flex-direction: column;
  gap: 1.5rem;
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

.danger-card {
  border: 2px solid #dc3545;
}

.danger-card h2 {
  color: #dc3545;
}

.danger-card p {
  color: #666;
  margin-bottom: 1rem;
}

.btn-danger {
  background: #dc3545;
  color: white;
}

.btn-danger:hover {
  background: #c82333;
  transform: translateY(-2px);
  box-shadow: 0 5px 15px rgba(220, 53, 69, 0.4);
}

/* Responsive */
@media (max-width: 600px) {
  .profile-view {
    padding: 1rem;
  }

  .card {
    padding: 1.5rem;
  }

  .header h1 {
    font-size: 1.5rem;
  }

  .info-grid {
    grid-template-columns: 1fr;
  }
}
</style>

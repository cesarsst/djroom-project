<template>
  <div class="home-view">
    <div class="container">
      <!-- Auth Status Bar -->
      <div v-if="isAuthenticated" class="auth-bar">
        <div class="user-info">
          <span class="user-icon">👤</span>
          <span class="username">{{ username }}</span>
        </div>
        <div class="auth-actions">
          <button @click="goToProfile" class="btn-profile">Profile</button>
          <button @click="handleLogout" class="btn-logout">Logout</button>
        </div>
      </div>
      <div v-else class="auth-bar">
        <div class="auth-buttons">
          <button @click="goToLogin" class="btn btn-login">Login</button>
          <button @click="goToRegister" class="btn btn-register">
            Register
          </button>
        </div>
      </div>

      <h1>Multiplayer Game</h1>
      <p>Create or join a game room</p>

      <div class="buttons">
        <button @click="createRoom" class="btn btn-primary">
          Create Room (Host)
        </button>

        <div class="join-section">
          <input
            v-model="roomId"
            type="text"
            placeholder="Enter Room ID"
            class="input"
          />
          <button
            @click="joinRoom"
            class="btn btn-secondary"
            :disabled="!roomId"
          >
            Join Room
          </button>
        </div>

        <!-- Available Rooms List -->
        <div v-if="availableRooms.length > 0" class="available-rooms">
          <h3>Available Rooms ({{ availableRooms.length }})</h3>
          <div class="rooms-list">
            <div
              v-for="room in availableRooms"
              :key="room.roomId"
              class="room-card"
              @click="joinRoomById(room.roomId)"
            >
              <div class="room-header">
                <span class="room-id">{{ room.roomId.slice(0, 8) }}...</span>
                <span v-if="room.isStreaming" class="streaming-badge"
                  >🔴 Live</span
                >
              </div>
              <div class="room-info">
                <span>👥 {{ room.playerCount }}/{{ room.maxPlayers }}</span>
              </div>
            </div>
          </div>
          <button @click="refreshRooms" class="btn btn-refresh">
            🔄 Refresh
          </button>
        </div>
        <div v-else-if="isLoadingRooms" class="loading">Loading rooms...</div>
        <div v-else class="no-rooms">
          No rooms available. Create one to get started!
        </div>

        <!-- Assets Preview Link -->
        <button @click="goToAssetsPreview" class="btn btn-assets">
          🎨 View Assets & Effects
        </button>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, onMounted } from "vue";
import { useRouter } from "vue-router";
import { useGameStore } from "../stores/gameStore";
import { useAuth } from "../composables/useAuth";

const router = useRouter();
const gameStore = useGameStore();
const { isAuthenticated, username, logout } = useAuth();
const roomId = ref("");
const availableRooms = ref<any[]>([]);
const isLoadingRooms = ref(false);

onMounted(async () => {
  await refreshRooms();
});

const refreshRooms = async () => {
  isLoadingRooms.value = true;
  try {
    availableRooms.value = await gameStore.fetchAvailableRooms();
  } catch (error) {
    console.error("Failed to fetch rooms:", error);
  } finally {
    isLoadingRooms.value = false;
  }
};

const createRoom = () => {
  // Navigate to game view, room will be created there
  router.push({ name: "game" });
};

const joinRoom = () => {
  if (roomId.value) {
    router.push({ name: "game", params: { roomId: roomId.value } });
  }
};

const joinRoomById = (id: string) => {
  router.push({ name: "game", params: { roomId: id } });
};

const goToAssetsPreview = () => {
  router.push({ name: "assets-preview" });
};

const goToLogin = () => {
  router.push({ name: "login" });
};

const goToRegister = () => {
  router.push({ name: "register" });
};

const goToProfile = () => {
  router.push({ name: "profile" });
};

const handleLogout = () => {
  if (confirm("Are you sure you want to logout?")) {
    logout();
  }
};
</script>

<style scoped>
.home-view {
  display: flex;
  justify-content: center;
  align-items: center;
  min-height: 100vh;
  background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
}

.container {
  background: white;
  padding: 3rem;
  border-radius: 1rem;
  box-shadow: 0 10px 30px rgba(0, 0, 0, 0.2);
  text-align: center;
  max-width: 600px;
  width: 90%;
}

h1 {
  color: #333;
  margin-bottom: 0.5rem;
  font-size: 2.5rem;
}

p {
  color: #666;
  margin-bottom: 2rem;
}

.buttons {
  display: flex;
  flex-direction: column;
  gap: 1.5rem;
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

.btn-primary {
  background: #667eea;
  color: white;
}

.btn-primary:hover {
  background: #5568d3;
  transform: translateY(-2px);
  box-shadow: 0 5px 15px rgba(102, 126, 234, 0.4);
}

.btn-secondary {
  background: #764ba2;
  color: white;
}

.btn-secondary:hover:not(:disabled) {
  background: #633d8a;
  transform: translateY(-2px);
  box-shadow: 0 5px 15px rgba(118, 75, 162, 0.4);
}

.btn:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.join-section {
  display: flex;
  gap: 0.5rem;
}

.input {
  flex: 1;
  padding: 1rem;
  border: 2px solid #e0e0e0;
  border-radius: 0.5rem;
  font-size: 1rem;
  transition: border-color 0.3s ease;
}

.input:focus {
  outline: none;
  border-color: #667eea;
}

.btn-assets {
  background: linear-gradient(135deg, #00d4d4 0%, #00a8a8 100%);
  color: white;
  border: 2px solid rgba(0, 212, 212, 0.3);
  margin-top: 1rem;
}

.btn-assets:hover {
  background: linear-gradient(135deg, #00a8a8 0%, #008888 100%);
  transform: translateY(-2px);
  box-shadow: 0 5px 15px rgba(0, 212, 212, 0.4);
}

.available-rooms {
  background: #f8f9fa;
  border-radius: 0.5rem;
  padding: 1.5rem;
  text-align: left;
}

.available-rooms h3 {
  color: #333;
  font-size: 1.2rem;
  margin: 0 0 1rem 0;
  text-align: center;
}

.rooms-list {
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
  max-height: 300px;
  overflow-y: auto;
  margin-bottom: 1rem;
}

.room-card {
  background: white;
  border: 2px solid #e0e0e0;
  border-radius: 0.5rem;
  padding: 1rem;
  cursor: pointer;
  transition: all 0.3s ease;
}

.room-card:hover {
  border-color: #667eea;
  transform: translateX(5px);
  box-shadow: 0 3px 10px rgba(102, 126, 234, 0.2);
}

.room-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 0.5rem;
}

.room-id {
  font-family: monospace;
  font-weight: 600;
  color: #333;
}

.streaming-badge {
  background: #ff4444;
  color: white;
  padding: 0.25rem 0.5rem;
  border-radius: 0.25rem;
  font-size: 0.75rem;
  font-weight: 600;
}

.room-info {
  color: #666;
  font-size: 0.9rem;
}

.btn-refresh {
  background: #6c757d;
  color: white;
  width: 100%;
  padding: 0.75rem;
}

.btn-refresh:hover {
  background: #5a6268;
  transform: translateY(-2px);
  box-shadow: 0 3px 10px rgba(108, 117, 125, 0.3);
}

.loading,
.no-rooms {
  background: #f8f9fa;
  border-radius: 0.5rem;
  padding: 1.5rem;
  color: #666;
  font-style: italic;
}

.auth-bar {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 1rem;
  background: #f8f9fa;
  border-radius: 0.5rem;
  margin-bottom: 2rem;
}

.user-info {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  color: #333;
  font-weight: 600;
}

.user-icon {
  font-size: 1.5rem;
}

.username {
  font-size: 1rem;
}

.auth-actions {
  display: flex;
  gap: 0.5rem;
}

.btn-profile {
  background: #667eea;
  color: white;
  border: none;
  padding: 0.5rem 1rem;
  border-radius: 0.5rem;
  font-size: 0.9rem;
  font-weight: 600;
  cursor: pointer;
  transition: all 0.3s ease;
}

.btn-profile:hover {
  background: #5568d3;
  transform: translateY(-2px);
  box-shadow: 0 3px 10px rgba(102, 126, 234, 0.3);
}

.btn-logout {
  background: #dc3545;
  color: white;
  border: none;
  padding: 0.5rem 1rem;
  border-radius: 0.5rem;
  font-size: 0.9rem;
  font-weight: 600;
  cursor: pointer;
  transition: all 0.3s ease;
}

.btn-logout:hover {
  background: #c82333;
  transform: translateY(-2px);
  box-shadow: 0 3px 10px rgba(220, 53, 69, 0.3);
}

.auth-buttons {
  display: flex;
  gap: 0.5rem;
  width: 100%;
  justify-content: center;
}

.btn-login,
.btn-register {
  padding: 0.75rem 1.5rem;
  border: none;
  border-radius: 0.5rem;
  font-size: 0.9rem;
  font-weight: 600;
  cursor: pointer;
  transition: all 0.3s ease;
}

.btn-login {
  background: #667eea;
  color: white;
}

.btn-login:hover {
  background: #5568d3;
  transform: translateY(-2px);
  box-shadow: 0 3px 10px rgba(102, 126, 234, 0.3);
}

.btn-register {
  background: #28a745;
  color: white;
}

.btn-register:hover {
  background: #218838;
  transform: translateY(-2px);
  box-shadow: 0 3px 10px rgba(40, 167, 69, 0.3);
}
</style>

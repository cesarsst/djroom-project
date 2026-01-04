# Authentication API Documentation

## Overview

Sistema completo de autenticação JWT com gerenciamento de contas de usuário.

## Variáveis de Ambiente

```bash
JWT_SECRET=your-secret-key-here  # OBRIGATÓRIO em produção
JWT_EXPIRES_IN=7d                # Opcional, padrão: 7 dias
MONGODB_URL=mongodb://localhost:27017  # URL do MongoDB
```

## Endpoints

### 1. Registrar Novo Usuário

**POST** `/api/auth/register`

Cria uma nova conta de usuário.

**Request Body:**

```json
{
  "username": "johndoe",
  "email": "john@example.com",
  "password": "securepassword123"
}
```

**Response (201):**

```json
{
  "message": "Account created successfully",
  "account": {
    "_id": "507f1f77bcf86cd799439011",
    "username": "johndoe",
    "email": "john@example.com",
    "createdAt": "2025-12-08T10:00:00.000Z",
    "isActive": true,
    "role": "user"
  },
  "token": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9..."
}
```

**Validações:**

- Username, email e password são obrigatórios
- Password deve ter no mínimo 6 caracteres
- Email deve ser válido
- Username e email devem ser únicos

---

### 2. Login

**POST** `/api/auth/login`

Autentica um usuário e retorna um token JWT.

**Request Body:**

```json
{
  "email": "john@example.com",
  "password": "securepassword123"
}
```

**Response (200):**

```json
{
  "message": "Login successful",
  "account": {
    "_id": "507f1f77bcf86cd799439011",
    "username": "johndoe",
    "email": "john@example.com",
    "createdAt": "2025-12-08T10:00:00.000Z",
    "lastLogin": "2025-12-08T15:30:00.000Z",
    "isActive": true,
    "role": "user"
  },
  "token": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9..."
}
```

---

### 3. Obter Perfil (Protegido)

**GET** `/api/auth/me`

Retorna as informações do usuário autenticado.

**Headers:**

```
Authorization: Bearer <token>
```

**Response (200):**

```json
{
  "account": {
    "_id": "507f1f77bcf86cd799439011",
    "username": "johndoe",
    "email": "john@example.com",
    "createdAt": "2025-12-08T10:00:00.000Z",
    "lastLogin": "2025-12-08T15:30:00.000Z",
    "isActive": true,
    "role": "user"
  }
}
```

---

### 4. Atualizar Perfil (Protegido)

**PUT** `/api/auth/profile`

Atualiza o username do usuário autenticado.

**Headers:**

```
Authorization: Bearer <token>
```

**Request Body:**

```json
{
  "username": "newtusername"
}
```

**Response (200):**

```json
{
  "message": "Profile updated successfully",
  "account": {
    "_id": "507f1f77bcf86cd799439011",
    "username": "newusername",
    "email": "john@example.com",
    "createdAt": "2025-12-08T10:00:00.000Z",
    "isActive": true,
    "role": "user"
  }
}
```

---

### 5. Alterar Senha (Protegido)

**POST** `/api/auth/change-password`

Altera a senha do usuário autenticado.

**Headers:**

```
Authorization: Bearer <token>
```

**Request Body:**

```json
{
  "currentPassword": "oldpassword123",
  "newPassword": "newpassword456"
}
```

**Response (200):**

```json
{
  "message": "Password changed successfully"
}
```

---

## Códigos de Status HTTP

- **200 OK** - Requisição bem-sucedida
- **201 Created** - Recurso criado com sucesso
- **400 Bad Request** - Dados inválidos ou ausentes
- **401 Unauthorized** - Token ausente, inválido ou expirado
- **403 Forbidden** - Acesso negado (ex: conta desativada)
- **404 Not Found** - Recurso não encontrado
- **409 Conflict** - Conflito (ex: email/username já existe)
- **500 Internal Server Error** - Erro no servidor

---

## Estrutura do Token JWT

O token JWT contém o seguinte payload:

```json
{
  "userId": "507f1f77bcf86cd799439011",
  "email": "john@example.com",
  "username": "johndoe",
  "role": "user",
  "iat": 1701950400,
  "exp": 1702555200
}
```

---

## Middleware de Autenticação

### authMiddleware

Valida o token JWT e adiciona as seguintes propriedades ao `req`:

- `req.userId` - ID do usuário
- `req.userEmail` - Email do usuário
- `req.username` - Nome de usuário
- `req.userRole` - Role do usuário ("user" ou "admin")

**Uso:**

```typescript
import { authMiddleware } from "./middleware/AuthMiddleware";

router.get("/protected", authMiddleware, (req, res) => {
  res.json({ userId: req.userId });
});
```

### adminMiddleware

Verifica se o usuário autenticado é admin. Deve ser usado após `authMiddleware`.

**Uso:**

```typescript
import { authMiddleware, adminMiddleware } from "./middleware/AuthMiddleware";

router.delete("/user/:id", authMiddleware, adminMiddleware, deleteUser);
```

---

## Exemplos de Uso

### JavaScript/TypeScript

```typescript
// Registrar
const registerResponse = await fetch(
  "http://localhost:3000/api/auth/register",
  {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      username: "johndoe",
      email: "john@example.com",
      password: "password123",
    }),
  }
);
const { token } = await registerResponse.json();

// Usar token em requisições protegidas
const profileResponse = await fetch("http://localhost:3000/api/auth/me", {
  headers: { Authorization: `Bearer ${token}` },
});
const profile = await profileResponse.json();
```

### cURL

```bash
# Registrar
curl -X POST http://localhost:3000/api/auth/register \
  -H "Content-Type: application/json" \
  -d '{"username":"johndoe","email":"john@example.com","password":"password123"}'

# Login
curl -X POST http://localhost:3000/api/auth/login \
  -H "Content-Type: application/json" \
  -d '{"email":"john@example.com","password":"password123"}'

# Obter perfil (substitua TOKEN pelo token recebido)
curl http://localhost:3000/api/auth/me \
  -H "Authorization: Bearer TOKEN"
```

---

## Segurança

### Recomendações de Produção

1. **JWT_SECRET**: Use uma chave forte e aleatória (mínimo 32 caracteres)

   ```bash
   # Gerar um secret seguro
   openssl rand -base64 32
   ```

2. **HTTPS**: Sempre use HTTPS em produção para proteger os tokens em trânsito

3. **Rate Limiting**: Implemente rate limiting nas rotas de login e registro

4. **Validação de Email**: Considere adicionar verificação de email

5. **Password Policy**: Implemente políticas de senha mais rigorosas

6. **Token Refresh**: Considere implementar refresh tokens para sessões longas

7. **Logs**: Monitore tentativas de login falhas

---

## Estrutura de Arquivos

```
backend/src/
├── models/
│   └── Account.ts              # Modelos e DTOs
├── controllers/
│   └── AccountController.ts    # Lógica de negócio
├── routes/
│   └── AccountRouter.ts        # Definição de rotas
├── middleware/
│   └── AuthMiddleware.ts       # Middleware JWT
└── services/
    └── MongoService.ts         # Serviço MongoDB
```

---

## Banco de Dados

### Collection: accounts

```json
{
  "_id": ObjectId,
  "username": String (único),
  "email": String (único, lowercase),
  "password": String (hash bcrypt),
  "createdAt": Date,
  "updatedAt": Date,
  "lastLogin": Date (opcional),
  "isActive": Boolean,
  "role": String ("user" | "admin")
}
```

### Índices Recomendados

```javascript
db.accounts.createIndex({ email: 1 }, { unique: true });
db.accounts.createIndex({ username: 1 }, { unique: true });
db.accounts.createIndex({ isActive: 1 });
```

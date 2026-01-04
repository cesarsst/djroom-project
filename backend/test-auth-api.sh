#!/bin/bash

# Script de teste para API de autenticação
# Uso: ./test-auth-api.sh

BASE_URL="${BASE_URL:-http://localhost:3000}"
API_URL="$BASE_URL/api/auth"

echo "=========================================="
echo "Testando API de Autenticação"
echo "Base URL: $BASE_URL"
echo "=========================================="
echo ""

# Gerar dados aleatórios para teste
RANDOM_NUM=$RANDOM
USERNAME="testuser_$RANDOM_NUM"
EMAIL="test_$RANDOM_NUM@example.com"
PASSWORD="password123"

echo "📝 Dados de teste:"
echo "   Username: $USERNAME"
echo "   Email: $EMAIL"
echo "   Password: $PASSWORD"
echo ""

# 1. Registrar novo usuário
echo "1️⃣  Testando registro de usuário..."
REGISTER_RESPONSE=$(curl -s -X POST "$API_URL/register" \
  -H "Content-Type: application/json" \
  -d "{\"username\":\"$USERNAME\",\"email\":\"$EMAIL\",\"password\":\"$PASSWORD\"}")

echo "$REGISTER_RESPONSE" | jq '.'

# Extrair token
TOKEN=$(echo "$REGISTER_RESPONSE" | jq -r '.token')

if [ "$TOKEN" != "null" ] && [ -n "$TOKEN" ]; then
  echo "✅ Registro bem-sucedido! Token obtido."
else
  echo "❌ Falha no registro."
  exit 1
fi
echo ""

# 2. Obter perfil do usuário
echo "2️⃣  Testando obtenção de perfil..."
PROFILE_RESPONSE=$(curl -s -X GET "$API_URL/me" \
  -H "Authorization: Bearer $TOKEN")

echo "$PROFILE_RESPONSE" | jq '.'

if echo "$PROFILE_RESPONSE" | jq -e '.account' > /dev/null 2>&1; then
  echo "✅ Perfil obtido com sucesso!"
else
  echo "❌ Falha ao obter perfil."
fi
echo ""

# 3. Atualizar perfil
NEW_USERNAME="${USERNAME}_updated"
echo "3️⃣  Testando atualização de perfil..."
echo "   Novo username: $NEW_USERNAME"
UPDATE_RESPONSE=$(curl -s -X PUT "$API_URL/profile" \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer $TOKEN" \
  -d "{\"username\":\"$NEW_USERNAME\"}")

echo "$UPDATE_RESPONSE" | jq '.'

if echo "$UPDATE_RESPONSE" | jq -e '.account.username' | grep -q "$NEW_USERNAME"; then
  echo "✅ Perfil atualizado com sucesso!"
else
  echo "❌ Falha ao atualizar perfil."
fi
echo ""

# 4. Alterar senha
NEW_PASSWORD="newpassword456"
echo "4️⃣  Testando alteração de senha..."
CHANGE_PASSWORD_RESPONSE=$(curl -s -X POST "$API_URL/change-password" \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer $TOKEN" \
  -d "{\"currentPassword\":\"$PASSWORD\",\"newPassword\":\"$NEW_PASSWORD\"}")

echo "$CHANGE_PASSWORD_RESPONSE" | jq '.'

if echo "$CHANGE_PASSWORD_RESPONSE" | jq -e '.message' | grep -q "successfully"; then
  echo "✅ Senha alterada com sucesso!"
else
  echo "❌ Falha ao alterar senha."
fi
echo ""

# 5. Login com nova senha
echo "5️⃣  Testando login com nova senha..."
LOGIN_RESPONSE=$(curl -s -X POST "$API_URL/login" \
  -H "Content-Type: application/json" \
  -d "{\"email\":\"$EMAIL\",\"password\":\"$NEW_PASSWORD\"}")

echo "$LOGIN_RESPONSE" | jq '.'

NEW_TOKEN=$(echo "$LOGIN_RESPONSE" | jq -r '.token')

if [ "$NEW_TOKEN" != "null" ] && [ -n "$NEW_TOKEN" ]; then
  echo "✅ Login com nova senha bem-sucedido!"
else
  echo "❌ Falha no login com nova senha."
fi
echo ""

# 6. Teste de erro - Login com senha antiga (deve falhar)
echo "6️⃣  Testando login com senha antiga (deve falhar)..."
FAIL_LOGIN_RESPONSE=$(curl -s -X POST "$API_URL/login" \
  -H "Content-Type: application/json" \
  -d "{\"email\":\"$EMAIL\",\"password\":\"$PASSWORD\"}")

echo "$FAIL_LOGIN_RESPONSE" | jq '.'

if echo "$FAIL_LOGIN_RESPONSE" | jq -e '.error' | grep -q "Invalid credentials"; then
  echo "✅ Validação correta: senha antiga rejeitada!"
else
  echo "⚠️  Atenção: senha antiga deveria ser rejeitada."
fi
echo ""

# 7. Teste de erro - Token inválido
echo "7️⃣  Testando acesso com token inválido (deve falhar)..."
INVALID_TOKEN_RESPONSE=$(curl -s -X GET "$API_URL/me" \
  -H "Authorization: Bearer invalid_token")

echo "$INVALID_TOKEN_RESPONSE" | jq '.'

if echo "$INVALID_TOKEN_RESPONSE" | jq -e '.error' > /dev/null 2>&1; then
  echo "✅ Validação correta: token inválido rejeitado!"
else
  echo "⚠️  Atenção: token inválido deveria ser rejeitado."
fi
echo ""

echo "=========================================="
echo "✅ Testes concluídos!"
echo "=========================================="
echo ""
echo "📊 Resumo:"
echo "   Usuário criado: $USERNAME ($EMAIL)"
echo "   Username atualizado: $NEW_USERNAME"
echo "   Senha alterada: ✓"
echo "   Login testado: ✓"
echo ""
echo "💡 Você pode usar estes dados para testes manuais:"
echo "   Email: $EMAIL"
echo "   Senha atual: $NEW_PASSWORD"
echo "   Token: $NEW_TOKEN"

#!/bin/bash

# Script de teste rápido para autenticação frontend
# Certifique-se de que o backend está rodando em http://localhost:3000

echo "🧪 Frontend Authentication Quick Test"
echo "======================================"
echo ""

# Verificar se o backend está rodando
echo "1️⃣  Verificando se o backend está disponível..."
if curl -s http://localhost:3000/health > /dev/null 2>&1; then
    echo "✅ Backend está rodando!"
else
    echo "❌ Backend não está disponível em http://localhost:3000"
    echo "   Por favor, inicie o backend primeiro:"
    echo "   cd backend && npm run dev"
    exit 1
fi
echo ""

# Verificar se o frontend está instalado
echo "2️⃣  Verificando dependências do frontend..."
if [ ! -d "node_modules" ]; then
    echo "⚠️  Dependências não encontradas. Instalando..."
    npm install
else
    echo "✅ Dependências instaladas!"
fi
echo ""

# Iniciar servidor de desenvolvimento
echo "3️⃣  Iniciando servidor de desenvolvimento..."
echo ""
echo "📱 Frontend estará disponível em:"
echo "   http://localhost:5173"
echo ""
echo "🔗 Rotas disponíveis:"
echo "   http://localhost:5173/         - Home"
echo "   http://localhost:5173/login    - Login"
echo "   http://localhost:5173/register - Register"
echo "   http://localhost:5173/profile  - Profile (requer login)"
echo ""
echo "🧪 Teste o seguinte fluxo:"
echo "   1. Acesse /register e crie uma conta"
echo "   2. Você será redirecionado para / (home) autenticado"
echo "   3. Clique em 'Profile' para ver/editar seu perfil"
echo "   4. Teste logout e login novamente"
echo "   5. Recarregue a página - você deve permanecer logado"
echo ""
echo "======================================"
echo ""

npm run dev

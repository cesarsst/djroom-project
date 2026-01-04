#!/bin/bash

# Script para parar todo o sistema (Nginx + instâncias + Redis)

echo "🛑 Parando Sistema Completo..."
echo ""

# 1. Para Nginx
echo "🌐 [1/3] Parando Nginx..."
if command -v nginx &> /dev/null; then
    if [[ "$OSTYPE" == "darwin"* ]]; then
        nginx -s stop 2>/dev/null
    else
        sudo nginx -s stop 2>/dev/null
    fi
    echo "   ✅ Nginx parado"
else
    echo "   ⚠️  Nginx não encontrado"
fi

# Força kill se ainda houver processo na porta 3000
if lsof -Pi :3000 -sTCP:LISTEN -t >/dev/null ; then
    echo "   🔧 Forçando encerramento de processo na porta 3000..."
    lsof -ti:3000 | xargs kill -9 2>/dev/null
fi

echo ""

# 2. Para instâncias
echo "⚙️  [2/3] Parando instâncias do backend..."
./stop-instances.sh

echo ""

# 3. Para Redis (opcional - comentado por padrão)
# echo "📦 [3/3] Parando Redis..."
# if [[ "$OSTYPE" == "darwin"* ]]; then
#     brew services stop redis
# else
#     sudo systemctl stop redis
# fi
# echo "   ✅ Redis parado"

echo "📦 [3/3] Redis mantido rodando (use 'brew services stop redis' para parar)"

echo ""
echo "✅ Sistema parado com sucesso!"
echo ""
echo "💡 Para limpar logs:"
echo "   rm -rf logs/*.log"
echo ""

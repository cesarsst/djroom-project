#!/bin/bash

# Script completo para iniciar todo o sistema local com Redis, instâncias e Nginx

echo "🚀 Iniciando Sistema Completo de Múltiplas Instâncias"
echo "=" | head -c 60
echo ""

# 1. Verifica e inicia Redis
echo "📦 [1/3] Verificando Redis..."
if ! command -v redis-cli &> /dev/null; then
    echo "❌ Redis não está instalado!"
    echo "   macOS:  brew install redis"
    echo "   Ubuntu: sudo apt install redis-server"
    exit 1
fi

if ! redis-cli ping &> /dev/null; then
    echo "   🔧 Redis não está rodando. Tentando iniciar..."
    
    if [[ "$OSTYPE" == "darwin"* ]]; then
        brew services start redis
    else
        sudo systemctl start redis
    fi
    
    sleep 2
    
    if ! redis-cli ping &> /dev/null; then
        echo "   ❌ Falha ao iniciar Redis"
        exit 1
    fi
fi

echo "   ✅ Redis está rodando"
echo ""

# 2. Inicia instâncias do backend
echo "⚙️  [2/3] Iniciando instâncias do backend..."
./start-instances.sh

if [ $? -ne 0 ]; then
    echo "❌ Falha ao iniciar instâncias"
    exit 1
fi

echo ""

# 3. Inicia Nginx
echo "🌐 [3/3] Iniciando Nginx Load Balancer..."
./start-nginx.sh

if [ $? -ne 0 ]; then
    echo "❌ Falha ao iniciar Nginx"
    echo "   Parando instâncias..."
    ./stop-instances.sh
    exit 1
fi

echo ""
echo "=" | head -c 60
echo ""
echo "✅ Sistema Completo Iniciado com Sucesso!"
echo ""
echo "📋 Resumo da Arquitetura:"
echo "   • Redis:      localhost:6379"
echo "   • Instance 1: localhost:3001 (instance-1)"
echo "   • Instance 2: localhost:3002 (instance-2)"
echo "   • Instance 3: localhost:3003 (instance-3)"
echo "   • Nginx LB:   localhost:3000 (load balancer)"
echo ""
echo "🎯 Fluxo de conexão:"
echo "   Cliente → Nginx (3000) → Backend (3001/3002/3003) → Redis"
echo ""
echo "📊 Endpoints disponíveis:"
echo "   • http://localhost:3000         - Load Balancer"
echo "   • http://localhost:3000/health  - Health Check"
echo "   • http://localhost:3000/metrics - Métricas do Cluster"
echo "   • http://localhost:8080         - Nginx Admin Panel"
echo ""
echo "🔍 Monitoramento:"
echo "   • Logs instâncias: tail -f logs/instance-*.log"
echo "   • Logs Nginx:      tail -f /var/log/nginx/access.log"
echo "   • Status Redis:    redis-cli INFO"
echo ""
echo "🛑 Para parar tudo:"
echo "   ./stop-all.sh"
echo ""

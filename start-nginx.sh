#!/bin/bash

# Script para iniciar Nginx com load balancer local

echo "🌐 Iniciando Nginx Load Balancer..."
echo ""

# Verifica se Nginx está instalado
if ! command -v nginx &> /dev/null; then
    echo "❌ Nginx não está instalado!"
    echo ""
    echo "Para instalar:"
    echo "  macOS:  brew install nginx"
    echo "  Ubuntu: sudo apt install nginx"
    echo "  CentOS: sudo yum install nginx"
    exit 1
fi

echo "✅ Nginx encontrado: $(nginx -v 2>&1)"
echo ""

# Verifica se as instâncias estão rodando
echo "🔍 Verificando instâncias do backend..."
instances_ok=true

for port in 3001 3002 3003; do
    if curl -f -s http://localhost:$port/health > /dev/null; then
        echo "   ✅ Instance na porta $port está rodando"
    else
        echo "   ❌ Instance na porta $port não está respondendo"
        instances_ok=false
    fi
done

if [ "$instances_ok" = false ]; then
    echo ""
    echo "⚠️  Algumas instâncias não estão rodando!"
    echo "   Execute primeiro: ./start-instances.sh"
    exit 1
fi

echo ""
echo "✅ Todas as instâncias estão rodando"
echo ""

# Verifica se a porta 3000 está livre
if lsof -Pi :3000 -sTCP:LISTEN -t >/dev/null ; then
    echo "⚠️  Porta 3000 já está em uso!"
    echo "   Execute: lsof -ti:3000 | xargs kill -9"
    exit 1
fi

echo "✅ Porta 3000 disponível"
echo ""

# Inicia Nginx com a configuração local
echo "🚀 Iniciando Nginx na porta 3000..."

# Para macOS (Homebrew)
if [[ "$OSTYPE" == "darwin"* ]]; then
    nginx -c $(pwd)/nginx.conf -p $(pwd)
    echo "   Nginx iniciado com configuração: $(pwd)/nginx.conf"
else
    # Para Linux
    sudo nginx -c $(pwd)/nginx.conf
    echo "   Nginx iniciado com configuração: $(pwd)/nginx.conf"
fi

echo ""
echo "✅ Nginx Load Balancer iniciado!"
echo ""
echo "📊 URLs de acesso:"
echo "   Load Balancer: http://localhost:3000"
echo "   Admin Panel:   http://localhost:8080"
echo "   Nginx Status:  http://localhost:3000/nginx_status"
echo ""
echo "🎯 Estratégia de balanceamento: least_conn (menor tráfego)"
echo ""
echo "🛑 Para parar o Nginx:"
if [[ "$OSTYPE" == "darwin"* ]]; then
    echo "   nginx -s stop"
else
    echo "   sudo nginx -s stop"
fi
echo ""
echo "📝 Logs do Nginx:"
echo "   Access: /var/log/nginx/access.log"
echo "   Error:  /var/log/nginx/error.log"

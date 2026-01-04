#!/bin/bash

# Script para testar a configuração do Load Balancer WebSocket

echo "🧪 Testando configuração do Load Balancer..."
echo ""

# Cores para output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
NC='\033[0m' # No Color

# Verificar se os containers estão rodando
echo "📦 Verificando containers..."
if ! docker ps | grep -q "game-nginx"; then
    echo -e "${RED}❌ Nginx não está rodando${NC}"
    echo "Execute: docker-compose up -d"
    exit 1
fi

if ! docker ps | grep -q "game-backend-1"; then
    echo -e "${RED}❌ Backend 1 não está rodando${NC}"
    exit 1
fi

echo -e "${GREEN}✅ Containers estão rodando${NC}"
echo ""

# Testar health do nginx
echo "🏥 Testando health do nginx..."
if curl -s http://localhost:3000/health > /dev/null; then
    echo -e "${GREEN}✅ Nginx health check OK${NC}"
else
    echo -e "${RED}❌ Nginx health check falhou${NC}"
    exit 1
fi
echo ""

# Testar cada backend
echo "🏥 Testando backends individuais..."
for port in 3001 3002 3003; do
    if curl -s http://localhost:$port/health > /dev/null; then
        echo -e "${GREEN}✅ Backend $port está saudável${NC}"
    else
        echo -e "${YELLOW}⚠️  Backend $port não está respondendo${NC}"
    fi
done
echo ""

# Testar API de rooms
echo "📋 Testando API de rooms..."
ROOMS_RESPONSE=$(curl -s http://localhost:3000/api/rooms)
if [ $? -eq 0 ]; then
    echo -e "${GREEN}✅ API /api/rooms acessível${NC}"
    echo "Resposta: $ROOMS_RESPONSE"
else
    echo -e "${RED}❌ API /api/rooms falhou${NC}"
    exit 1
fi
echo ""

# Verificar configuração do nginx
echo "⚙️  Verificando configuração do nginx..."
NGINX_CONFIG=$(docker exec game-nginx cat /etc/nginx/nginx.conf)

if echo "$NGINX_CONFIG" | grep -q "ip_hash"; then
    echo -e "${GREEN}✅ Nginx usando ip_hash (sticky sessions)${NC}"
else
    echo -e "${YELLOW}⚠️  Nginx NÃO está usando ip_hash${NC}"
    echo "   Recomendado: mudar para ip_hash para sticky sessions"
fi

if echo "$NGINX_CONFIG" | grep -q "Upgrade"; then
    echo -e "${GREEN}✅ WebSocket headers configurados${NC}"
else
    echo -e "${RED}❌ WebSocket headers não encontrados${NC}"
fi
echo ""

# Verificar se frontend tem .env
echo "🎨 Verificando frontend..."
if [ -f "frontend/.env" ]; then
    echo -e "${GREEN}✅ frontend/.env existe${NC}"
    echo "Conteúdo:"
    cat frontend/.env | grep -E "VITE_WS_URL|VITE_API_URL" || echo "   (sem variáveis VITE_*)"
else
    echo -e "${YELLOW}⚠️  frontend/.env não encontrado${NC}"
    echo "   Crie baseado em frontend/.env.example"
fi
echo ""

# Testar distribuição de carga
echo "📊 Testando distribuição de carga..."
echo "Fazendo 10 requisições para /health..."

declare -A instance_counts
for i in {1..10}; do
    # Fazer requisição e capturar qual backend respondeu
    RESPONSE=$(curl -s -v http://localhost:3000/health 2>&1)
    
    # Extrair upstream da resposta
    if echo "$RESPONSE" | grep -q "3001"; then
        ((instance_counts[3001]++))
    elif echo "$RESPONSE" | grep -q "3002"; then
        ((instance_counts[3002]++))
    elif echo "$RESPONSE" | grep -q "3003"; then
        ((instance_counts[3003]++))
    fi
    
    sleep 0.1
done

echo "Distribuição:"
for port in 3001 3002 3003; do
    count=${instance_counts[$port]:-0}
    echo "  Backend $port: $count requisições"
done
echo ""

# Status do nginx
echo "📈 Status do nginx..."
curl -s http://localhost:8080/status 2>/dev/null || echo "Status endpoint não disponível"
echo ""

# Redis
echo "🗄️  Verificando Redis..."
if docker exec game-redis redis-cli PING > /dev/null 2>&1; then
    echo -e "${GREEN}✅ Redis está rodando${NC}"
    
    # Ver salas registradas
    ROOM_COUNT=$(docker exec game-redis redis-cli KEYS "room:*" | wc -l)
    echo "   Salas registradas: $ROOM_COUNT"
else
    echo -e "${RED}❌ Redis não está acessível${NC}"
fi
echo ""

# Resumo final
echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"
echo "📝 RESUMO"
echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"
echo ""
echo "✅ Sistema está pronto se:"
echo "   1. Nginx está usando ip_hash"
echo "   2. WebSocket headers estão configurados"
echo "   3. Frontend tem .env com VITE_WS_URL"
echo "   4. Todos os backends estão saudáveis"
echo "   5. Redis está rodando"
echo ""
echo "⚠️  Lembre-se:"
echo "   - Frontend SEMPRE conecta via nginx (localhost:3000)"
echo "   - Nunca conectar direto nas instâncias (3001, 3002, 3003)"
echo "   - ip_hash garante sticky sessions (necessário para Colyseus)"
echo ""
echo "🔗 URLs importantes:"
echo "   - WebSocket: ws://localhost:3000"
echo "   - API: http://localhost:3000/api"
echo "   - Nginx Status: http://localhost:8080/status"
echo "   - Backend 1: http://localhost:3001/health"
echo "   - Backend 2: http://localhost:3002/health"
echo "   - Backend 3: http://localhost:3003/health"
echo ""

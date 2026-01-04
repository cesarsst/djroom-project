#!/bin/bash

# Script para testar Redis Metrics Tracking
# Valida se os valores de activeRooms e totalPlayers estão sendo atualizados corretamente

echo "=========================================="
echo "Redis Metrics Tracking - Test Script"
echo "=========================================="
echo ""

# Colors
GREEN='\033[0;32m'
RED='\033[0;31m'
YELLOW='\033[1;33m'
NC='\033[0m' # No Color

# Base URL
BASE_URL="http://localhost:3000"

# Function to print colored output
print_success() {
    echo -e "${GREEN}✓ $1${NC}"
}

print_error() {
    echo -e "${RED}✗ $1${NC}"
}

print_info() {
    echo -e "${YELLOW}ℹ $1${NC}"
}

# Function to check if backend is running
check_backend() {
    echo "1. Verificando se backend está rodando..."
    if curl -s "${BASE_URL}/health" > /dev/null; then
        print_success "Backend está rodando"
        return 0
    else
        print_error "Backend não está rodando. Inicie com: npm run dev"
        exit 1
    fi
}

# Function to get instances data
get_instances() {
    curl -s "${BASE_URL}/api/instances" | jq '.'
}

# Function to count total active rooms across all instances
count_total_rooms() {
    curl -s "${BASE_URL}/api/instances" | jq '[.instances[].activeRooms] | add'
}

# Function to count total players across all instances
count_total_players() {
    curl -s "${BASE_URL}/api/instances" | jq '[.instances[].totalPlayers] | add'
}

# Main test flow
echo ""
check_backend

echo ""
echo "2. Estado inicial das instâncias:"
echo "-----------------------------------"
get_instances

echo ""
print_info "Aguardando 6 segundos para próxima atualização de métricas..."
sleep 6

echo ""
echo "3. Verificando contadores após espera:"
echo "-----------------------------------"
INITIAL_ROOMS=$(count_total_rooms)
INITIAL_PLAYERS=$(count_total_players)

echo "Total de salas: ${INITIAL_ROOMS}"
echo "Total de players: ${INITIAL_PLAYERS}"

echo ""
echo "=========================================="
echo "Teste Completo!"
echo "=========================================="
echo ""
print_info "Agora crie uma sala no frontend e execute este script novamente"
print_info "Você deverá ver os valores de activeRooms e totalPlayers aumentarem"
echo ""

# Display Redis keys for debugging
echo "4. Informações do Redis (para debug):"
echo "-----------------------------------"
print_info "Execute no Redis CLI para ver as keys:"
echo "  docker exec -it redis redis-cli KEYS 'rooms:*:metadata'"
echo "  docker exec -it redis redis-cli KEYS 'instances:*:info'"
echo ""
print_info "Para ver detalhes de uma sala específica:"
echo "  docker exec -it redis redis-cli HGETALL 'rooms:ROOM_ID:metadata'"
echo ""
print_info "Para ver detalhes de uma instância:"
echo "  docker exec -it redis redis-cli HGETALL 'instances:instance-1:info'"
echo ""

exit 0

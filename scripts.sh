#!/bin/bash

# Scripts de Gerenciamento do Cluster

set -e

# Cores para output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m' # No Color

# Funções auxiliares
log_info() {
    echo -e "${BLUE}[INFO]${NC} $1"
}

log_success() {
    echo -e "${GREEN}[SUCCESS]${NC} $1"
}

log_warning() {
    echo -e "${YELLOW}[WARNING]${NC} $1"
}

log_error() {
    echo -e "${RED}[ERROR]${NC} $1"
}

# ===========================================
# Comandos Principais
# ===========================================

# Iniciar cluster completo
start_cluster() {
    log_info "Starting cluster..."
    docker-compose up -d
    log_success "Cluster started!"
    
    echo ""
    log_info "Waiting for services to be ready..."
    sleep 5
    
    check_health
}

# Parar cluster
stop_cluster() {
    log_info "Stopping cluster..."
    docker-compose down
    log_success "Cluster stopped!"
}

# Reiniciar cluster
restart_cluster() {
    log_info "Restarting cluster..."
    docker-compose restart
    log_success "Cluster restarted!"
}

# Build e start
build_and_start() {
    log_info "Building images..."
    docker-compose build --no-cache
    
    log_info "Starting cluster..."
    docker-compose up -d
    
    log_success "Build and start complete!"
    check_health
}

# ===========================================
# Health Checks
# ===========================================

check_health() {
    echo ""
    log_info "Checking cluster health..."
    echo ""
    
    # Check NGINX
    if curl -sf http://localhost/health > /dev/null; then
        log_success "✓ NGINX Load Balancer: healthy"
    else
        log_error "✗ NGINX Load Balancer: unhealthy"
    fi
    
    # Check Instances
    for port in 3001 3002 3003; do
        if curl -sf http://localhost:${port}/health > /dev/null; then
            log_success "✓ Instance on port ${port}: healthy"
        else
            log_error "✗ Instance on port ${port}: unhealthy"
        fi
    done
    
    # Check Redis
    if docker-compose exec -T redis redis-cli ping > /dev/null 2>&1; then
        log_success "✓ Redis: healthy"
    else
        log_error "✗ Redis: unhealthy"
    fi
    
    # Check MongoDB
    if docker-compose exec -T mongodb mongosh --eval "db.adminCommand('ping')" > /dev/null 2>&1; then
        log_success "✓ MongoDB: healthy"
    else
        log_error "✗ MongoDB: unhealthy"
    fi
    
    echo ""
}

# Health check detalhado
detailed_health() {
    echo ""
    log_info "Detailed health check..."
    echo ""
    
    # Instances info
    log_info "Fetching instances info..."
    curl -s http://localhost/instances | jq '.' || log_error "Failed to fetch instances"
    
    echo ""
    
    # Redis stats
    log_info "Redis stats..."
    docker-compose exec -T redis redis-cli INFO stats | grep -E "total_commands_processed|instantaneous_ops_per_sec"
    
    echo ""
    
    # MongoDB stats
    log_info "MongoDB stats..."
    docker-compose exec -T mongodb mongosh gamedb --quiet --eval "
        print('Active rooms:', db.roomStates.countDocuments({status: 'active'}));
        print('Total rooms:', db.roomStates.countDocuments());
    "
    
    echo ""
}

# ===========================================
# Logs
# ===========================================

show_logs() {
    local service=$1
    if [ -z "$service" ]; then
        docker-compose logs -f
    else
        docker-compose logs -f $service
    fi
}

# Logs de todas as instâncias
show_instance_logs() {
    docker-compose logs -f game-instance-1 game-instance-2 game-instance-3
}

# Logs com grep
search_logs() {
    local pattern=$1
    if [ -z "$pattern" ]; then
        log_error "Usage: search_logs <pattern>"
        return 1
    fi
    docker-compose logs | grep -i "$pattern"
}

# ===========================================
# Redis Operations
# ===========================================

redis_cli() {
    docker-compose exec redis redis-cli "$@"
}

# Listar todas as salas
list_rooms() {
    log_info "Rooms in Redis:"
    redis_cli KEYS "rooms:*:instance" | while read key; do
        roomId=$(echo $key | cut -d: -f2)
        instance=$(redis_cli GET "$key")
        echo "  - $roomId → $instance"
    done
}

# Listar instâncias ativas
list_instances() {
    log_info "Active instances:"
    redis_cli KEYS "instances:*:heartbeat" | while read key; do
        instanceId=$(echo $key | cut -d: -f2)
        timestamp=$(redis_cli GET "$key")
        age=$(($(date +%s) - timestamp / 1000))
        echo "  - $instanceId (last heartbeat: ${age}s ago)"
    done
}

# Info de sala específica
room_info() {
    local roomId=$1
    if [ -z "$roomId" ]; then
        log_error "Usage: room_info <roomId>"
        return 1
    fi
    
    log_info "Room: $roomId"
    
    local instance=$(redis_cli GET "rooms:${roomId}:instance")
    if [ -z "$instance" ]; then
        log_error "Room not found in Redis"
        return 1
    fi
    
    echo "  Instance: $instance"
    echo "  Metadata:"
    redis_cli HGETALL "rooms:${roomId}:metadata"
    echo "  Players:"
    redis_cli SMEMBERS "rooms:${roomId}:players"
}

# ===========================================
# MongoDB Operations
# ===========================================

mongo_cli() {
    docker-compose exec -T mongodb mongosh gamedb --quiet --eval "$1"
}

# Listar salas no MongoDB
mongo_list_rooms() {
    log_info "Rooms in MongoDB:"
    mongo_cli "db.roomStates.find({}, {roomId: 1, instanceId: 1, status: 1, 'metadata.lastSavedAt': 1}).forEach(r => print(JSON.stringify(r)))"
}

# Stats do MongoDB
mongo_stats() {
    log_info "MongoDB Statistics:"
    mongo_cli "
        print('Active rooms:', db.roomStates.countDocuments({status: 'active'}));
        print('Closed rooms:', db.roomStates.countDocuments({status: 'closed'}));
        print('Crashed rooms:', db.roomStates.countDocuments({status: 'crashed'}));
        print('Total games:', db.gameHistory.countDocuments());
    "
}

# ===========================================
# Teste de Failover
# ===========================================

test_failover() {
    log_warning "Testing failover scenario..."
    
    # 1. Criar sala na instância 1
    log_info "Creating room on instance 1..."
    local response=$(curl -s -X POST http://localhost:3001/create)
    local roomId=$(echo $response | jq -r '.roomId')
    
    if [ -z "$roomId" ] || [ "$roomId" == "null" ]; then
        log_error "Failed to create room"
        return 1
    fi
    
    log_success "Room created: $roomId"
    
    # 2. Verifica registro
    log_info "Checking Redis registration..."
    local instance=$(redis_cli GET "rooms:${roomId}:instance")
    log_info "Room registered to: $instance"
    
    # 3. Para instância 1
    log_warning "Stopping instance 1 (simulating crash)..."
    docker-compose stop game-instance-1
    
    # 4. Aguarda detecção
    log_info "Waiting for failure detection (45 seconds)..."
    sleep 45
    
    # 5. Verifica recovery
    log_info "Checking if room was recovered..."
    local new_instance=$(redis_cli GET "rooms:${roomId}:instance")
    
    if [ -z "$new_instance" ]; then
        log_error "Room was not recovered"
    elif [ "$new_instance" != "$instance" ]; then
        log_success "Room recovered to: $new_instance"
    else
        log_warning "Room still on original instance"
    fi
    
    # 6. Reinicia instância 1
    log_info "Restarting instance 1..."
    docker-compose start game-instance-1
    
    log_success "Failover test complete!"
}

# ===========================================
# Escalonamento
# ===========================================

scale_instances() {
    local count=$1
    if [ -z "$count" ]; then
        log_error "Usage: scale_instances <count>"
        return 1
    fi
    
    log_info "Scaling to $count instances..."
    docker-compose up -d --scale game-instance=$count
    log_success "Scaled to $count instances!"
}

# ===========================================
# Backup e Restore
# ===========================================

backup_mongodb() {
    local backup_dir="./backup-$(date +%Y%m%d-%H%M%S)"
    log_info "Creating MongoDB backup: $backup_dir"
    
    mkdir -p $backup_dir
    
    docker-compose exec -T mongodb mongodump \
        --uri="mongodb://admin:password@localhost:27017/gamedb?authSource=admin" \
        --out=/tmp/backup
    
    docker cp game-mongodb:/tmp/backup $backup_dir
    
    log_success "Backup created: $backup_dir"
}

backup_redis() {
    log_info "Creating Redis backup..."
    
    redis_cli BGSAVE
    sleep 2
    
    local backup_file="./backup-redis-$(date +%Y%m%d-%H%M%S).rdb"
    docker cp game-redis:/data/dump.rdb $backup_file
    
    log_success "Backup created: $backup_file"
}

# ===========================================
# Limpeza
# ===========================================

cleanup_stale_rooms() {
    log_info "Cleaning up stale rooms..."
    mongo_cli "
        const result = db.roomStates.deleteMany({
            'metadata.lastSavedAt': { \$lt: new Date(Date.now() - 24*60*60*1000) },
            status: { \$in: ['closed', 'crashed', 'lost'] }
        });
        print('Deleted', result.deletedCount, 'stale rooms');
    "
}

cleanup_all() {
    log_warning "Cleaning up all data (THIS WILL DELETE EVERYTHING)..."
    read -p "Are you sure? (yes/no): " confirm
    
    if [ "$confirm" == "yes" ]; then
        log_info "Stopping cluster..."
        docker-compose down -v
        log_success "All data cleaned up!"
    else
        log_info "Cleanup cancelled"
    fi
}

# ===========================================
# Menu Principal
# ===========================================

show_menu() {
    echo ""
    echo "=================================="
    echo "  Cluster Management Scripts"
    echo "=================================="
    echo ""
    echo "Cluster Operations:"
    echo "  start          - Start cluster"
    echo "  stop           - Stop cluster"
    echo "  restart        - Restart cluster"
    echo "  build          - Build and start"
    echo ""
    echo "Monitoring:"
    echo "  health         - Quick health check"
    echo "  detailed       - Detailed health check"
    echo "  logs [service] - Show logs"
    echo "  search <text>  - Search in logs"
    echo ""
    echo "Redis:"
    echo "  rooms          - List rooms"
    echo "  instances      - List instances"
    echo "  room <id>      - Room details"
    echo ""
    echo "MongoDB:"
    echo "  mongo-rooms    - List rooms in MongoDB"
    echo "  mongo-stats    - MongoDB statistics"
    echo ""
    echo "Testing:"
    echo "  test-failover  - Test failover scenario"
    echo "  scale <n>      - Scale to N instances"
    echo ""
    echo "Maintenance:"
    echo "  backup-mongo   - Backup MongoDB"
    echo "  backup-redis   - Backup Redis"
    echo "  cleanup-stale  - Remove stale rooms"
    echo "  cleanup-all    - Remove all data (!))"
    echo ""
    echo "Usage: ./scripts.sh <command> [args]"
    echo ""
}

# ===========================================
# Main
# ===========================================

case "${1:-}" in
    start)
        start_cluster
        ;;
    stop)
        stop_cluster
        ;;
    restart)
        restart_cluster
        ;;
    build)
        build_and_start
        ;;
    health)
        check_health
        ;;
    detailed)
        detailed_health
        ;;
    logs)
        show_logs "${2:-}"
        ;;
    search)
        search_logs "$2"
        ;;
    rooms)
        list_rooms
        ;;
    instances)
        list_instances
        ;;
    room)
        room_info "$2"
        ;;
    mongo-rooms)
        mongo_list_rooms
        ;;
    mongo-stats)
        mongo_stats
        ;;
    test-failover)
        test_failover
        ;;
    scale)
        scale_instances "$2"
        ;;
    backup-mongo)
        backup_mongodb
        ;;
    backup-redis)
        backup_redis
        ;;
    cleanup-stale)
        cleanup_stale_rooms
        ;;
    cleanup-all)
        cleanup_all
        ;;
    *)
        show_menu
        ;;
esac

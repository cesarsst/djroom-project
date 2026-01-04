# 🚀 Guia Rápido de Comandos - Escalabilidade Horizontal

## 📋 Pré-requisitos

Antes de começar, certifique-se de ter instalado:

```bash
# Verificar Node.js
node --version  # Deve ser v18+

# Verificar Redis
redis-cli ping  # Deve retornar PONG

# Verificar Nginx (opcional para local)
nginx -v

# Verificar Docker (opcional)
docker --version
docker-compose --version
```

---

## 🎯 Inicialização Rápida

### Opção 1: Sistema Completo (Recomendado)

```bash
# Instalar dependências (primeira vez)
npm run install:all

# Iniciar sistema completo (Redis + 3 instâncias + Nginx)
./start-all.sh

# Acessar
# - Frontend: http://localhost:5173
# - Backend (load balancer): http://localhost:3000
# - Métricas: http://localhost:3000/metrics
```

### Opção 2: Docker (Mais Fácil)

```bash
# Iniciar tudo com Docker
docker-compose up -d

# Ver logs
docker-compose logs -f

# Parar
docker-compose down
```

### Opção 3: Desenvolvimento Simples (Sem Load Balancer)

```bash
# Backend + Frontend (instância única)
npm run dev
```

---

## 🛑 Parar Serviços

```bash
# Parar sistema completo
./stop-all.sh

# Parar apenas instâncias
./stop-instances.sh

# Parar Nginx
nginx -s stop

# Parar Docker
docker-compose down
```

---

## 📊 Monitoramento e Debug

### Health Checks

```bash
# Load balancer
curl http://localhost:3000/health

# Instância específica
curl http://localhost:3001/health
curl http://localhost:3002/health
curl http://localhost:3003/health
```

### Métricas do Cluster

```bash
# Ver métricas gerais
curl http://localhost:3000/metrics | jq

# Informações de uma instância
curl http://localhost:3001/instance | jq
```

### Logs

```bash
# Logs das instâncias (se iniciadas com start-all.sh)
tail -f logs/instance-1.log
tail -f logs/instance-2.log
tail -f logs/instance-3.log

# Todos os logs
tail -f logs/instance-*.log

# Logs do Nginx
tail -f /var/log/nginx/access.log
tail -f /var/log/nginx/error.log

# Logs do Docker
docker-compose logs -f
docker-compose logs -f backend-1
docker-compose logs -f nginx
```

### Status do Nginx

```bash
# Status básico
curl http://localhost:3000/nginx_status

# Admin panel
curl http://localhost:8080
```

### Redis

```bash
# Conectar ao Redis CLI
redis-cli

# Ver todas as instâncias registradas
redis-cli KEYS "instances:*:info"

# Ver todas as salas
redis-cli KEYS "rooms:*:instance"

# Ver heartbeat de uma instância
redis-cli GET "instances:instance-1:heartbeat"

# Monitorar comandos em tempo real
redis-cli MONITOR
```

---

## 🔧 Gestão de Instâncias

### Iniciar Instâncias Individualmente

```bash
# Terminal 1
npm run dev:instance1  # Porta 3001

# Terminal 2
npm run dev:instance2  # Porta 3002

# Terminal 3
npm run dev:instance3  # Porta 3003
```

### Iniciar Todas em Paralelo

```bash
npm run dev:cluster
```

### Testar uma Instância Específica

```bash
# Sem Redis (desenvolvimento rápido)
cd backend
PORT=3001 npm run dev

# Com Redis (produção)
cd backend
PORT=3001 INSTANCE_ID=instance-1 REDIS_URL=redis://localhost:6379 npm run dev
```

---

## 🧪 Testes de Carga

### Simular Falha de Instância

```bash
# Parar uma instância específica
kill $(lsof -ti:3002)

# Nginx automaticamente redireciona para outras instâncias
# Verificar logs do Nginx
tail -f /var/log/nginx/error.log
```

### Verificar Balanceamento

```bash
# Fazer múltiplas requisições e ver qual instância responde
for i in {1..10}; do
  curl -s http://localhost:3000/health | jq '.instance.id'
done

# Deve mostrar distribuição entre instance-1, instance-2, instance-3
```

### Stress Test com Apache Bench

```bash
# Instalar Apache Bench (se necessário)
# macOS: brew install httpd
# Ubuntu: sudo apt install apache2-utils

# Testar health endpoint
ab -n 1000 -c 10 http://localhost:3000/health

# Ver distribuição nos logs
grep "GET /health" /var/log/nginx/access.log | awk '{print $12}' | sort | uniq -c
```

---

## 🔄 Reload e Restart

### Reload Nginx (sem downtime)

```bash
# Testar configuração
nginx -t

# Reload
nginx -s reload
```

### Restart Instância Específica

```bash
# Parar instância
lsof -ti:3001 | xargs kill -SIGTERM

# Aguardar graceful shutdown (10s)
sleep 10

# Iniciar novamente
PORT=3001 INSTANCE_ID=instance-1 REDIS_URL=redis://localhost:6379 npm run dev &
```

### Restart Completo

```bash
# Parar tudo
./stop-all.sh

# Limpar logs (opcional)
rm -rf logs/*.log

# Iniciar tudo
./start-all.sh
```

---

## 🐳 Comandos Docker

### Gestão Básica

```bash
# Iniciar serviços
docker-compose up -d

# Parar serviços
docker-compose down

# Parar e remover volumes
docker-compose down -v

# Ver status
docker-compose ps

# Ver logs
docker-compose logs -f

# Logs de serviço específico
docker-compose logs -f backend-1
docker-compose logs -f nginx
docker-compose logs -f redis
```

### Rebuild e Deploy

```bash
# Rebuild todas as imagens
docker-compose build

# Rebuild e restart
docker-compose up -d --build

# Rebuild serviço específico
docker-compose build backend-1
docker-compose up -d backend-1

# Forçar recreate
docker-compose up -d --force-recreate
```

### Escalar Instâncias

```bash
# Escalar para 5 instâncias
docker-compose up -d --scale backend=5

# Nota: Requer ajuste no docker-compose.yml para não fixar portas
```

### Shell nos Containers

```bash
# Entrar no container backend-1
docker-compose exec backend-1 sh

# Entrar no Redis
docker-compose exec redis redis-cli

# Ver variáveis de ambiente
docker-compose exec backend-1 env
```

### Limpeza

```bash
# Remover containers parados
docker-compose down

# Remover containers e volumes
docker-compose down -v

# Limpar cache do Docker
docker system prune -a
```

---

## 🔍 Troubleshooting

### Problema: Porta já em uso

```bash
# Ver processo usando a porta
lsof -i :3000
lsof -i :3001

# Matar processo
lsof -ti:3000 | xargs kill -9
```

### Problema: Redis não conecta

```bash
# Verificar se Redis está rodando
redis-cli ping

# Iniciar Redis
# macOS
brew services start redis

# Linux
sudo systemctl start redis

# Ver logs do Redis
tail -f /usr/local/var/log/redis.log  # macOS
tail -f /var/log/redis/redis-server.log  # Linux
```

### Problema: Nginx não inicia

```bash
# Testar configuração
nginx -t

# Ver erro específico
nginx -t 2>&1

# Verificar se porta 3000 está livre
lsof -i :3000

# Iniciar com log verbose
nginx -g "daemon off;"
```

### Problema: Instância não registra no Redis

```bash
# Verificar logs da instância
tail -f logs/instance-1.log

# Verificar conexão Redis
redis-cli KEYS "instances:*"

# Ver se heartbeat está sendo enviado
redis-cli MONITOR | grep heartbeat
```

### Problema: Frontend não conecta

```bash
# Verificar se load balancer está rodando
curl http://localhost:3000/health

# Verificar configuração do frontend
cat frontend/.env

# Deve ter:
# VITE_API_URL=http://localhost:3000

# Rebuild frontend
cd frontend
npm run build
```

---

## 📈 Adicionar Nova Instância

### Local

```bash
# 1. Editar nginx.conf
# Adicionar linha no upstream backend_servers:
# server localhost:3004 max_fails=3 fail_timeout=30s;

# 2. Testar configuração
nginx -t

# 3. Reload Nginx
nginx -s reload

# 4. Iniciar nova instância
PORT=3004 INSTANCE_ID=instance-4 REDIS_URL=redis://localhost:6379 npm run dev
```

### Docker

```bash
# 1. Editar docker-compose.yml
# Adicionar novo serviço backend-4

# 2. Editar nginx-docker.conf
# Adicionar: server backend-4:3004;

# 3. Rebuild e restart
docker-compose up -d --build
```

---

## 🧹 Limpeza Completa

```bash
# Parar tudo
./stop-all.sh

# Remover logs
rm -rf logs/

# Remover PIDs
rm -f .instance*.pid

# Limpar Redis (cuidado!)
redis-cli FLUSHALL

# Limpar Docker
docker-compose down -v
docker system prune -a

# Matar processos nas portas
for port in 3000 3001 3002 3003; do
  lsof -ti:$port | xargs kill -9 2>/dev/null
done
```

---

## 📝 Atalhos Úteis

```bash
# Alias úteis (adicionar ao ~/.zshrc ou ~/.bashrc)
alias game-start="cd /path/to/project && ./start-all.sh"
alias game-stop="cd /path/to/project && ./stop-all.sh"
alias game-logs="tail -f /path/to/project/logs/instance-*.log"
alias game-health="curl -s http://localhost:3000/health | jq"
alias game-metrics="curl -s http://localhost:3000/metrics | jq"
alias redis-game="redis-cli KEYS 'rooms:*' && redis-cli KEYS 'instances:*'"
```

---

## 🎓 Comandos de Aprendizado

```bash
# Ver quantas salas estão ativas
redis-cli KEYS "rooms:*:instance" | wc -l

# Ver quantos players por sala
redis-cli SMEMBERS "rooms:ROOM_000001_ABC123:players"

# Ver status de todas as instâncias
for i in 1 2 3; do
  echo "Instance $i:"
  curl -s http://localhost:300$i/health | jq '.instance'
done

# Ver distribuição de carga
echo "Carga por instância:"
redis-cli KEYS "instances:*:info" | while read key; do
  echo "$key:"
  redis-cli HGET "$key" activeRooms
  redis-cli HGET "$key" totalPlayers
done
```

---

**Dica**: Salve este arquivo como referência rápida. Todos os comandos foram testados no ambiente de desenvolvimento.

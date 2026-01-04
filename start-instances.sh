#!/bin/bash

# Script para iniciar todas as 3 instâncias do backend localmente
# Requer Redis rodando em localhost:6379

echo "🚀 Iniciando sistema de múltiplas instâncias do backend..."
echo ""

# Verifica se Redis está rodando
if ! command -v redis-cli &> /dev/null; then
    echo "⚠️  Redis CLI não encontrado. Instale Redis primeiro."
    exit 1
fi

if ! redis-cli ping &> /dev/null; then
    echo "⚠️  Redis não está rodando. Inicie o Redis primeiro:"
    echo "   brew services start redis  # macOS"
    echo "   sudo systemctl start redis # Linux"
    exit 1
fi

echo "✅ Redis está rodando"
echo ""

# Verifica se as portas estão livres
for port in 3001 3002 3003; do
    if lsof -Pi :$port -sTCP:LISTEN -t >/dev/null ; then
        echo "⚠️  Porta $port já está em uso!"
        echo "   Execute: lsof -ti:$port | xargs kill -9"
        exit 1
    fi
done

echo "✅ Portas 3001, 3002, 3003 disponíveis"
echo ""

# Cria diretório de logs
mkdir -p logs

# Inicia as 3 instâncias em background
echo "🔵 Iniciando Instance 1 (porta 3001)..."
cd backend
PORT=3001 INSTANCE_ID=instance-1 PUBLIC_URL=http://localhost:3001 REDIS_URL=redis://localhost:6379 npm run dev > ../logs/instance-1.log 2>&1 &
INSTANCE1_PID=$!
echo "   PID: $INSTANCE1_PID"

sleep 2

echo "🟢 Iniciando Instance 2 (porta 3002)..."
PORT=3002 INSTANCE_ID=instance-2 PUBLIC_URL=http://localhost:3002 REDIS_URL=redis://localhost:6379 npm run dev > ../logs/instance-2.log 2>&1 &
INSTANCE2_PID=$!
echo "   PID: $INSTANCE2_PID"

sleep 2

echo "🟡 Iniciando Instance 3 (porta 3003)..."
PORT=3003 INSTANCE_ID=instance-3 PUBLIC_URL=http://localhost:3003 REDIS_URL=redis://localhost:6379 npm run dev > ../logs/instance-3.log 2>&1 &
INSTANCE3_PID=$!
echo "   PID: $INSTANCE3_PID"

cd ..

echo ""
echo "⏳ Aguardando instâncias ficarem prontas..."
sleep 5

# Verifica se as instâncias estão respondendo
echo ""
echo "🔍 Verificando health check das instâncias..."

for port in 3001 3002 3003; do
    if curl -f -s http://localhost:$port/health > /dev/null; then
        echo "   ✅ Instance na porta $port está saudável"
    else
        echo "   ❌ Instance na porta $port falhou no health check"
    fi
done

echo ""
echo "📋 PIDs salvos:"
echo "   Instance 1: $INSTANCE1_PID"
echo "   Instance 2: $INSTANCE2_PID"
echo "   Instance 3: $INSTANCE3_PID"

# Salva PIDs em arquivo
echo "$INSTANCE1_PID" > .instance1.pid
echo "$INSTANCE2_PID" > .instance2.pid
echo "$INSTANCE3_PID" > .instance3.pid

echo ""
echo "✅ Todas as instâncias iniciadas!"
echo ""
echo "📊 URLs de acesso:"
echo "   Instance 1: http://localhost:3001"
echo "   Instance 2: http://localhost:3002"
echo "   Instance 3: http://localhost:3003"
echo ""
echo "📝 Logs disponíveis em:"
echo "   Instance 1: logs/instance-1.log"
echo "   Instance 2: logs/instance-2.log"
echo "   Instance 3: logs/instance-3.log"
echo ""
echo "🛑 Para parar todas as instâncias:"
echo "   ./stop-instances.sh"
echo ""
echo "👁️  Para monitorar logs em tempo real:"
echo "   tail -f logs/instance-*.log"

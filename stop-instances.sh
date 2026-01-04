#!/bin/bash

# Script para parar todas as instâncias do backend

echo "🛑 Parando todas as instâncias do backend..."
echo ""

# Função para parar uma instância
stop_instance() {
    local pid_file=$1
    local instance_name=$2
    
    if [ -f "$pid_file" ]; then
        local pid=$(cat "$pid_file")
        if ps -p $pid > /dev/null 2>&1; then
            echo "   Parando $instance_name (PID: $pid)..."
            kill -SIGTERM $pid
            
            # Aguarda até 10 segundos para graceful shutdown
            for i in {1..10}; do
                if ! ps -p $pid > /dev/null 2>&1; then
                    echo "   ✅ $instance_name parada"
                    break
                fi
                sleep 1
            done
            
            # Se ainda estiver rodando, força kill
            if ps -p $pid > /dev/null 2>&1; then
                echo "   ⚠️  Forçando encerramento de $instance_name..."
                kill -9 $pid
                echo "   ✅ $instance_name finalizada"
            fi
        else
            echo "   ⚠️  $instance_name não está rodando (PID $pid não encontrado)"
        fi
        rm "$pid_file"
    else
        echo "   ⚠️  Arquivo PID não encontrado para $instance_name"
    fi
}

# Para todas as instâncias
stop_instance ".instance1.pid" "Instance 1"
stop_instance ".instance2.pid" "Instance 2"
stop_instance ".instance3.pid" "Instance 3"

echo ""
echo "✅ Todas as instâncias foram paradas"

# Opcional: limpa processos node que ainda estejam nas portas
echo ""
echo "🔍 Verificando se há processos nas portas 3001-3003..."
for port in 3001 3002 3003; do
    pid=$(lsof -ti:$port)
    if [ ! -z "$pid" ]; then
        echo "   ⚠️  Processo ainda rodando na porta $port (PID: $pid)"
        echo "   Executando: kill -9 $pid"
        kill -9 $pid
    fi
done

echo ""
echo "🧹 Limpeza completa!"

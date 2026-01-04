#!/bin/bash

echo "=== Test Room Creation and Player Join ==="
echo ""

echo "1. Checking initial state..."
curl -s http://localhost:3000/api/rooms | jq '.rooms | length'
echo ""

echo "2. Listing Redis keys before room creation..."
docker exec -it game-redis redis-cli KEYS "*" | grep -E "rooms:|instances:" | sort
echo ""

echo "3. Creating a room by connecting to WebSocket..."
echo "   (You need to open the frontend and create a room manually)"
echo "   Frontend URL: http://localhost:5173"
echo ""

read -p "Press Enter after creating a room and joining as HOST..."

echo ""
echo "4. Checking Redis keys after room creation..."
docker exec -it game-redis redis-cli KEYS "*" | grep -E "rooms:|instances:" | sort
echo ""

echo "5. Getting room metadata from /api/rooms..."
curl -s http://localhost:3000/api/rooms | jq '.'
echo ""

echo "6. Checking instance metrics..."
curl -s http://localhost:3001/health | jq '.instance'
curl -s http://localhost:3002/health | jq '.instance'
curl -s http://localhost:3003/health | jq '.instance'
echo ""

echo "7. Checking a specific room metadata in Redis..."
ROOM_KEY=$(docker exec -it game-redis redis-cli KEYS "rooms:*:metadata" | head -1 | tr -d '\r\n')
if [ ! -z "$ROOM_KEY" ]; then
    echo "Found room key: $ROOM_KEY"
    docker exec -it game-redis redis-cli HGETALL "$ROOM_KEY"
else
    echo "No rooms found in Redis"
fi
echo ""

echo "8. Checking room players..."
ROOM_KEY=$(docker exec -it game-redis redis-cli KEYS "rooms:*:players" | head -1 | tr -d '\r\n')
if [ ! -z "$ROOM_KEY" ]; then
    echo "Found players key: $ROOM_KEY"
    docker exec -it game-redis redis-cli SMEMBERS "$ROOM_KEY"
else
    echo "No player keys found in Redis"
fi
echo ""

echo "=== Test Complete ==="

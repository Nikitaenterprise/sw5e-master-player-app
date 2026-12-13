#!/bin/bash
cd "$(dirname "$0")"
node tools/check-node.mjs || { read -r -p "Enter..." _; exit 1; }
echo
echo "  Зараз скачаю архів старого API sw5e.com у vendor/legacy-api."
echo "  Це близько 15 МБ і кілька хвилин. Потрібна звичайна домашня мережа."
echo
node tools/archive-legacy-api.mjs
read -r -p "Enter..." _

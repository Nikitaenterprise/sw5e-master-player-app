#!/bin/bash
# Mac twin of ЗНІМКИ-ДРУКУ.bat (F-127): every printed sheet into A4 PDFs, to look at
# before anyone is asked to accept them.
cd "$(dirname "$0")" || exit 1
export PATH="$PATH:/opt/homebrew/bin:/usr/local/bin"

pause() {
  echo
  read -r -p "  Натисни Enter, щоб закрити вікно. " _ || true
}

if ! command -v node >/dev/null 2>&1; then
  cat <<'EOF'

  Не знайдено Node. Візьми його на nodejs.org, кнопка LTS, і запусти цей файл ще раз.

EOF
  pause
  exit 1
fi
if ! node tools/check-node.mjs; then
  pause
  exit 1
fi
if [ ! -d node_modules ]; then
  cat <<'EOF'

  Спершу запусти ВСТАНОВИТИ.command

EOF
  pause
  exit 1
fi
cat <<'EOF'

  Друкую всі аркуші в PDF: листи персонажів, корабель, станції.
  Нічого не змінюється - сервер працює в режимі демо.

EOF
if ! npm run build; then
  echo
  echo "  Збірка впала - друкувати нічого. Подивись помилку вище."
  pause
  exit 1
fi
if ! node --import tsx tools/print-snapshots.ts "$1"; then
  pause
  exit 1
fi
open ".cache/друк-перегляд" 2>/dev/null || true
pause

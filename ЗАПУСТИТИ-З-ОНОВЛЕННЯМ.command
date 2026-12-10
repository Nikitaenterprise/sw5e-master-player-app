#!/bin/bash
# Mac twin of ЗАПУСТИТИ-З-ОНОВЛЕННЯМ.bat (F-141): the session with hot updates.
# Like ЗАПУСТИТИ.command otherwise. A .command file opens in Terminal on double-click,
# which is what a .bat does on Windows; a .sh would open in a text editor instead.
cd "$(dirname "$0")" || exit 1
# A Terminal window may start without Homebrew's folders on PATH.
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
if [ ! -e node_modules/@holotable/protocol ]; then
  cat <<'EOF'

  Внутрішні пакети не підключені, і сервер не стартує.
  Лікується одним: запусти ВСТАНОВИТИ.command, тоді спробуй ще раз.

EOF
  pause
  exit 1
fi
cat <<'EOF'

  Режим «розробка за столом»: зміни коду підхоплюються самі, гра не зупиняється.
  Зламана збірка сесію не валить — у майстра зʼявиться червоний рядок, гра йде далі.
  Звичайна гра — ЗАПУСТИТИ.command.

EOF
unset HOLOTABLE_DEMO
export HOLOTABLE_OPEN='/?as=gm'
npm run hot
pause

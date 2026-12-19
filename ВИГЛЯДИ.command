#!/bin/bash
# Mac twin of ВИГЛЯДИ.bat. A .command file opens in Terminal on double-click,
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

  Відкриється огляд виглядів: той самий лист у шістдесяти варіантах.
  Галочка - подобається, поруч коментар. Усе це живе в браузері,
  у журнал сесії не потрапляє. Кнопка "Забрати підсумок" зберігає файл.
  З телефона: відскануй QR нижче - він веде просто на огляд.

EOF
export HOLOTABLE_DEMO=1
export HOLOTABLE_OPEN='/looks.html'
export HOLOTABLE_PHONE='/looks.html'
npm start
pause

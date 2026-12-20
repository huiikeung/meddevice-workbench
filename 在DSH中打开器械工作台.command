#!/bin/zsh
set -e
cd "${0:A:h}"
if [[ -d "$PWD/data/harness/profiles/web" ]]; then
  export DSH_HOME="$PWD/data/harness"
else
  export DSH_HOME="$HOME/Library/Application Support/MedDeviceWorkbench/harness"
fi
dsh_cli='/Applications/DeepSeek Harness.app/Contents/Resources/runtime/cli/bin/dsh'
package="$PWD/dsh-meddevice-workbench-2.2.0.tgz"
installed="$DSH_HOME/profiles/web/node_modules/dsh-meddevice-workbench/package.json"
stamp="$DSH_HOME/meddevice-installed"
if [[ ! -f "$package" ]]; then
  package="dsh-meddevice-workbench@2.2.0"
  spec="$package"
else
  spec="file:$package"
fi
if [[ ! -f "$installed" || ! -f "$stamp" || "$package" -nt "$stamp" || "$(<"$stamp")" != "$package" ]]; then
  "$dsh_cli" plugin --profile web add "$spec"
  print -r -- "$package" > "$stamp"
fi
if [[ "${1:-}" == '--check' ]]; then
  "$dsh_cli" --profile web --dump-config | /usr/bin/grep 'dsh-meddevice-workbench'
  exit
fi
exec "$dsh_cli" web --host 127.0.0.1 --port 0

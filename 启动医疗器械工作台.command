#!/bin/zsh
set -e
project_dir="${0:A:h}"
cd "$project_dir"
node_bin="$HOME/.hermes/node/bin/node"
if [[ ! -x "$node_bin" ]]; then
  node_bin=node
fi
"$node_bin" src/server.js
/usr/bin/open 'http://127.0.0.1:4386/'

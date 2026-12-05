#!/bin/sh
# Runs the cf CLI on Node.js (ADR 0039).
#
# `bun run` puts a fake `node` that is really Bun at the front of PATH
# (bunfig.toml: run.bun = true), and cf cannot load cloudflare.config.ts on Bun.
# Put the Node.js pinned in mise.toml in front of it.
set -eu
PATH="$(dirname "$(mise which node)"):${PATH}" exec cf "$@"

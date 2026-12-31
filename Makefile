.PHONY: verify check-skills install install-antigravity test-install test-swarm test-integrity test-harness test-install-harness test-harness-no-make test-l-harness list-skills

# Git Bash `ln -s` copies MSYS binaries unless this is set. Copied bash cannot
# load msys-2.0.dll, which breaks the no-make PATH tests.
ifdef MSYSTEM
export MSYS := winsymlinks:lnk
endif

# This repository's verify gate: skill/plugin validation + installer smoke test
# + swarm worktree helper tests + test-integrity checker and suite
# + autonomous harness contract, loop, evaluator, and demo tests
# + harness install-route tests (skill scripts must work after install)
# + /l-harness helper tests.
# Adopting projects should replace this recipe with their own lint/test/build.
verify: check-skills test-install test-swarm test-integrity test-harness test-install-harness test-harness-no-make test-l-harness

check-skills:
	python3 scripts/check-skills.py

test-install:
	bash scripts/test-install.sh

test-swarm:
	bash scripts/test-swarm-worktree.sh

test-integrity:
	bash scripts/check-test-integrity.sh
	bash scripts/test-check-test-integrity.sh

test-harness:
	node skills/engineering/harness/scripts/test-path-normalize.mjs
	node skills/engineering/harness/scripts/test-permission-denial.mjs
	node skills/engineering/harness/scripts/test-json-bom.mjs
	node skills/engineering/harness/scripts/test-verify-contract.mjs
	node skills/engineering/harness/scripts/test-diagram.mjs
	node skills/engineering/harness/scripts/test-parallel-contract.mjs
	node skills/engineering/harness/scripts/test-measure-log.mjs
	node skills/engineering/harness/scripts/test-setup-reuse.mjs
	node skills/engineering/harness/scripts/test-scheduler.mjs
	node skills/engineering/harness/scripts/test-scheduler-failures.mjs
	node skills/engineering/harness/scripts/test-scheduler-status.mjs
	node skills/engineering/harness/scripts/test-scheduler-serial.mjs
	node skills/engineering/harness/scripts/test-scheduler-resume.mjs
	node skills/engineering/harness/scripts/test-scheduler-stale-lock.mjs
	node skills/engineering/harness/scripts/test-scheduler-merge-commit-fail.mjs
	node skills/engineering/harness/scripts/test-scheduler-awaiting-no-retry.mjs
	node skills/engineering/harness/scripts/test-awaiting-hard-verify.mjs
	node skills/engineering/harness/scripts/test-invariants-merge.mjs
	node skills/engineering/harness/scripts/test-awaiting-invariant.mjs
	node skills/engineering/harness/scripts/test-harness-git-gate.mjs
	node skills/engineering/harness/scripts/test-max-loops-warn.mjs
	node skills/engineering/harness/scripts/test-awaiting-retry-gate.mjs
	node skills/engineering/harness/scripts/test-cleanup-worktrees.mjs
	node skills/engineering/harness/scripts/test-scheduler-resume-parked.mjs
	node skills/engineering/harness/scripts/test-scheduler-heartbeat.mjs
	node skills/engineering/harness/scripts/test-evaluate-first.mjs
	node skills/engineering/harness/scripts/test-accept-features.mjs
	node skills/engineering/harness/scripts/test-accept-resume.mjs
	node skills/engineering/harness/scripts/test-ralph-loop.mjs
	node skills/engineering/harness/scripts/test-evaluate-feature.mjs
	node skills/engineering/harness/scripts/test-timeouts-and-log.mjs
	node skills/engineering/harness/scripts/test-ui-check.mjs
	node skills/engineering/harness/scripts/test-bash-prompt.mjs
	bash skills/engineering/harness/scripts/test-worktree-setup.sh
	bash skills/engineering/harness/scripts/test-resolve-agent.sh
	bash skills/engineering/harness/scripts/test-run-in-worktree.sh
	bash skills/engineering/harness/scripts/test-harness.sh

test-install-harness:
	bash scripts/test-install-harness.sh

test-harness-no-make:
	bash scripts/test-harness-no-make.sh

test-l-harness:
	bash skills/engineering/l-harness/scripts/test-run-l-harness.sh
	bash skills/engineering/l-harness/scripts/test-l-harness-demo.sh

list-skills:
	bash scripts/install.sh --list

# Install into a target project. Example:
#   make install TARGET=/path/to/project DEST=cursor
TARGET ?= .
DEST ?= all
install:
	bash scripts/install.sh --target "$(TARGET)" --dest "$(DEST)"

# Antigravity skills: global ~/.gemini/config/skills by default.
# Project install: make install-antigravity PROJECT=1 TARGET=/path/to/project
install-antigravity:
ifeq ($(PROJECT),1)
	bash scripts/install.sh --dest antigravity --project --target "$(TARGET)"
else
	bash scripts/install.sh --dest antigravity
endif

# Adopting-project verify examples (do not enable here):
# Next.js / NestJS:
# verify:
# 	pnpm lint && pnpm typecheck && pnpm test && pnpm build
# Go / Gin:
# verify:
# 	go vet ./...
# 	golangci-lint run
# 	go test ./...
# 	go build ./...

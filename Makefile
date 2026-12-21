.PHONY: verify check-skills install test-install list-skills

# This repository's verify gate: skill/plugin validation + installer smoke test.
# Adopting projects should replace this recipe with their own lint/test/build.
verify: check-skills test-install

check-skills:
	python3 scripts/check-skills.py

test-install:
	bash scripts/test-install.sh

list-skills:
	bash scripts/install.sh --list

# Install into a target project. Example:
#   make install TARGET=/path/to/project DEST=cursor
TARGET ?= .
DEST ?= all
install:
	bash scripts/install.sh --target "$(TARGET)" --dest "$(DEST)"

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

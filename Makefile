.PHONY: verify

# Next.js / NestJS (default)
# Hoặc khai báo trong package.json:
# "verify": "pnpm lint && pnpm typecheck && pnpm test && pnpm build"
verify:
	pnpm lint && pnpm typecheck && pnpm test && pnpm build

# Go / Gin alternative (bỏ comment và thay thế recipe phía trên khi dùng Go)
# verify:
# 	go vet ./...
# 	golangci-lint run
# 	go test ./...
# 	go build ./...

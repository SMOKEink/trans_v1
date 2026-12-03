# jotia — every command starts here. `make` = build + start the whole stack.
# The backup container writes ./backups as YOU (not as root): it needs your user and group ids.
export BACKUP_UID := $(shell id -u)
export BACKUP_GID := $(shell id -g)
COMPOSE := docker compose
DEV_COMPOSE := docker compose -f docker-compose.yml -f docker-compose.dev.yml

# make fclean erases the data but KEEPS ./backups (that is what makes `make restore` possible).
.PHONY: all up env check-env dev logs db demo backup restore test check e2e e2e-all screenshots down clean fclean fclean-all re

all: up

check-env:
	@if [ ! -f .env ]; then \
		echo "No .env file found."; \
		echo "Run 'make env' first (it creates .env with random secrets), then run 'make' again."; \
		exit 1; \
	fi

up: check-env
	@mkdir -p backups
	$(COMPOSE) up -d --build --wait
	@port=$$(grep -E '^HTTPS_PORT=' .env | cut -d= -f2); \
	echo ""; echo "jotia is running: https://localhost:$${port:-8443}"

env:
	@sh scripts/make-env.sh

dev: check-env
	@mkdir -p backups
	npm install
	cd backend && if [ -f prisma/schema.prisma ]; then npx prisma generate; fi
	$(DEV_COMPOSE) up --build

logs:
	$(COMPOSE) logs -f --tail=100

db: check-env
	$(COMPOSE) exec postgres sh -c 'psql -U "$$POSTGRES_USER" -d "$$POSTGRES_DB"'

demo: check-env
	@sh scripts/demo.sh

backup: check-env
	@sh scripts/backup.sh

restore: check-env
	@sh scripts/restore.sh $(FILE)

test:
	@sh scripts/test.sh

check:
	@sh scripts/check.sh

e2e: check-env
	@sh scripts/e2e.sh

e2e-all: check-env
	@sh scripts/e2e.sh --all

screenshots: check-env
	@sh scripts/screenshots.sh

down:
	$(COMPOSE) down --remove-orphans

clean:
	$(COMPOSE) down --remove-orphans --rmi local

fclean:
	$(COMPOSE) down --remove-orphans --rmi local --volumes

# Erases EVERYTHING, backups included (a clean slate; there is no way back).
fclean-all: fclean
	rm -rf backups

re: fclean all

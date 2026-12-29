-- +goose Up
-- +goose StatementBegin

-- Deleting a user (coregateway#279): marked first, erased after a wait.
--   delete_after       when their data may be erased; NULL: not being deleted.
--                      From the moment it is set they can't sign in.
--   erase_started_at   the point of no return: the services are being asked.
--   erased_at          the first time every service had erased them. A second
--                      pass follows before the row goes.
--   erase_waiting_for  the services the last pass couldn't erase, for the
--                      Users page.
-- An admin can't be marked: change their role first. The check holds whatever
-- the gateway's code does.
ALTER TABLE coregateway.users
    ADD COLUMN delete_after TIMESTAMPTZ,
    ADD COLUMN erase_started_at TIMESTAMPTZ,
    ADD COLUMN erased_at TIMESTAMPTZ,
    ADD COLUMN erase_waiting_for TEXT NOT NULL DEFAULT '',
    ADD CONSTRAINT users_admin_not_deletable CHECK (delete_after IS NULL OR role <> 'admin'),
    ADD CONSTRAINT users_erased_only_when_marked CHECK (erase_started_at IS NULL OR delete_after IS NOT NULL);

-- +goose StatementEnd

-- +goose Down
-- +goose StatementBegin

ALTER TABLE coregateway.users
    DROP CONSTRAINT IF EXISTS users_erased_only_when_marked,
    DROP CONSTRAINT IF EXISTS users_admin_not_deletable,
    DROP COLUMN IF EXISTS erase_waiting_for,
    DROP COLUMN IF EXISTS erased_at,
    DROP COLUMN IF EXISTS erase_started_at,
    DROP COLUMN IF EXISTS delete_after;

-- +goose StatementEnd

-- Users

-- name: CreateUser :one
INSERT INTO coregateway.users (
    email, password_hash, role
) VALUES (
    $1, $2, $3
)
RETURNING *;

-- name: GetUser :one
SELECT * FROM coregateway.users
WHERE id = $1 LIMIT 1;

-- name: GetUserByEmail :one
SELECT * FROM coregateway.users
WHERE email = $1 LIMIT 1;

-- name: ListUsers :many
SELECT * FROM coregateway.users
ORDER BY created_at DESC;

-- name: UpdateUser :one
UPDATE coregateway.users
SET
    email = COALESCE(sqlc.narg('email'), email),
    password_hash = COALESCE(sqlc.narg('password_hash'), password_hash),
    role = COALESCE(sqlc.narg('role'), role),
    updated_at = NOW()
WHERE id = $1
RETURNING *;

-- name: SetUserTimezone :one
UPDATE coregateway.users
SET timezone = $2, updated_at = NOW()
WHERE id = $1
RETURNING timezone;

-- Deleting a user (coregateway#279). Each of these leaves an admin alone.
-- name: MarkUserForDeletion :execrows
UPDATE coregateway.users
SET delete_after = $2, updated_at = NOW()
WHERE id = $1 AND role <> 'admin' AND delete_after IS NULL;

-- name: KeepUser :execrows
-- Undoes the mark, until erasing has started.
UPDATE coregateway.users
SET delete_after = NULL, updated_at = NOW()
WHERE id = $1 AND delete_after IS NOT NULL AND erase_started_at IS NULL;

-- name: StartDueErasures :exec
UPDATE coregateway.users
SET erase_started_at = sqlc.arg(now)::timestamptz
WHERE delete_after <= sqlc.arg(now)::timestamptz AND erase_started_at IS NULL AND role <> 'admin';

-- name: ListErasing :many
SELECT * FROM coregateway.users
WHERE erase_started_at IS NOT NULL AND delete_after IS NOT NULL AND role <> 'admin'
ORDER BY erase_started_at;

-- name: RecordErasePass :exec
-- The first pass that every service finished stays the one recorded.
UPDATE coregateway.users
SET erase_waiting_for = sqlc.arg(waiting_for), erased_at = COALESCE(erased_at, sqlc.narg(erased_at)::timestamptz)
WHERE id = sqlc.arg(id) AND erase_started_at IS NOT NULL;

-- name: DeleteErasedUser :execrows
-- The only way a user's row goes.
DELETE FROM coregateway.users
WHERE id = $1 AND erased_at IS NOT NULL AND erase_started_at IS NOT NULL AND role <> 'admin';

-- name: DeleteUserApiKeys :exec
DELETE FROM coregateway.api_keys
WHERE owner_user_id = $1;

-- name: CountAdmins :one
SELECT COUNT(*) FROM coregateway.users WHERE role = 'admin';

-- Sessions

-- name: CreateSession :one
INSERT INTO coregateway.sessions (
    user_id, token_hash, expires_at
) VALUES (
    $1, $2, $3
)
RETURNING *;

-- name: GetSessionByTokenHash :one
SELECT s.*, u.email, u.role
FROM coregateway.sessions s
JOIN coregateway.users u ON s.user_id = u.id
WHERE s.token_hash = $1 AND s.expires_at > NOW()
LIMIT 1;

-- name: ExtendSession :exec
UPDATE coregateway.sessions
SET expires_at = $2
WHERE id = $1 AND expires_at > NOW();

-- name: DeleteSession :exec
DELETE FROM coregateway.sessions
WHERE id = $1;

-- name: DeleteSessionByTokenHash :exec
DELETE FROM coregateway.sessions
WHERE token_hash = $1;

-- name: DeleteUserSessions :exec
DELETE FROM coregateway.sessions
WHERE user_id = $1;

-- name: DeleteExpiredSessions :exec
DELETE FROM coregateway.sessions
WHERE expires_at <= NOW();

-- name: CountActiveSessions :one
SELECT COUNT(*) FROM coregateway.sessions WHERE expires_at > NOW();

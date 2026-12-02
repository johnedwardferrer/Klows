-- Step 17 (part 1): the 'admin' role.
-- On its own because Postgres can't use a new enum value in the transaction that adds it;
-- the policies and functions that use it are in the next migration.
-- Nobody can give themselves this role: the sign-up trigger only knows 'vendor' (anything
-- else becomes 'customer'), and users have no update grant on profiles.role. It is set only
-- by the seed script or SQL.

alter type public.user_role add value if not exists 'admin';

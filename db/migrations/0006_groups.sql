-- A Group is a set of Users whose Sessions every current member sees. See docs/specs/groups.md and ADR 0021.
CREATE TABLE groups (
    id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    owner_id   UUID NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    name       TEXT NOT NULL CHECK (name = trim(name) AND length(name) BETWEEN 1 AND 50),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- The owner is a member too; the routes never remove them.
CREATE TABLE group_members (
    group_id UUID NOT NULL REFERENCES groups (id) ON DELETE CASCADE,
    user_id  UUID NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    added_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (group_id, user_id)
);
CREATE INDEX group_members_user ON group_members (user_id);

-- owner_id is now the recorder and may be gone (deleted account) while the Group keeps the Session.
-- player_users[i] is the User linked to players[i], NULL for a typed-in name.
ALTER TABLE sessions
    ADD COLUMN group_id UUID REFERENCES groups (id) ON DELETE SET NULL,
    ADD COLUMN player_users UUID[],
    ALTER COLUMN owner_id DROP NOT NULL,
    DROP CONSTRAINT sessions_owner_id_fkey,
    ADD CONSTRAINT sessions_owner_id_fkey FOREIGN KEY (owner_id) REFERENCES users (id) ON DELETE SET NULL,
    -- Somebody must be able to see every Session.
    ADD CONSTRAINT sessions_seen CHECK (owner_id IS NOT NULL OR group_id IS NOT NULL);
UPDATE sessions SET player_users = array_fill(NULL::uuid, ARRAY[cardinality(players)]);
ALTER TABLE sessions
    ALTER COLUMN player_users SET NOT NULL,
    ADD CONSTRAINT sessions_player_users_len CHECK (cardinality(player_users) = cardinality(players));
CREATE INDEX sessions_group_played_on ON sessions (group_id, played_on DESC);
CREATE INDEX sessions_player_users ON sessions USING gin (player_users);

-- A Group going away untags its Sessions; one nobody recorded any more would be seen by nobody, so it goes too.
CREATE FUNCTION groups_deleting() RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
    DELETE FROM sessions WHERE group_id = OLD.id AND owner_id IS NULL;
    RETURN OLD;
END
$$;
CREATE TRIGGER groups_deleting BEFORE DELETE ON groups FOR EACH ROW EXECUTE FUNCTION groups_deleting();

-- A User going away (the purge, or manual SQL): their Groups go, then their Sessions no Group keeps.
-- Their Group Sessions stay with no recorder (owner_id SET NULL). Renaming them in Results needs the Game crates,
-- so the purge does that in Rust first.
CREATE FUNCTION users_deleting() RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
    DELETE FROM groups WHERE owner_id = OLD.id;
    DELETE FROM sessions WHERE owner_id = OLD.id AND group_id IS NULL;
    RETURN OLD;
END
$$;
CREATE TRIGGER users_deleting BEFORE DELETE ON users FOR EACH ROW EXECUTE FUNCTION users_deleting();

-- Live updates (see 0005): a membership change refreshes the Group lists of everyone in it and the Sessions the
-- joining or leaving User can see.
-- plpgsql, not sql: a sql function returning VOID may stop after the first row.
CREATE FUNCTION notify_group(gid UUID, kind TEXT) RETURNS VOID LANGUAGE plpgsql AS $$
BEGIN
    PERFORM notify_user(user_id, kind) FROM group_members WHERE group_id = gid;
END
$$;

CREATE FUNCTION group_members_changed() RETURNS TRIGGER LANGUAGE plpgsql AS $$
DECLARE
    m group_members;
BEGIN
    IF TG_OP = 'DELETE' THEN m := OLD; ELSE m := NEW; END IF;
    PERFORM notify_group(m.group_id, 'groups');
    PERFORM notify_user(m.user_id, 'groups');
    PERFORM notify_user(m.user_id, 'sessions');
    RETURN NULL;
END
$$;
CREATE TRIGGER group_members_changed AFTER INSERT OR DELETE ON group_members
    FOR EACH ROW EXECUTE FUNCTION group_members_changed();

-- A renamed Group shows its new name in the Group lists and on its Sessions.
CREATE FUNCTION groups_renamed() RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
    PERFORM notify_group(NEW.id, 'groups');
    PERFORM notify_group(NEW.id, 'sessions');
    RETURN NULL;
END
$$;
CREATE TRIGGER groups_renamed AFTER UPDATE OF name ON groups FOR EACH ROW EXECUTE FUNCTION groups_renamed();

-- A Session recorded, changed or deleted: its recorder and its Group's members refresh their Results.
CREATE FUNCTION sessions_changed() RETURNS TRIGGER LANGUAGE plpgsql AS $$
DECLARE
    s sessions;
BEGIN
    IF TG_OP = 'DELETE' THEN s := OLD; ELSE s := NEW; END IF;
    IF s.owner_id IS NOT NULL THEN
        PERFORM notify_user(s.owner_id, 'sessions');
    END IF;
    PERFORM notify_group(COALESCE(s.group_id, OLD.group_id), 'sessions');
    RETURN NULL;
END
$$;
CREATE TRIGGER sessions_changed AFTER INSERT OR UPDATE OR DELETE ON sessions
    FOR EACH ROW EXECUTE FUNCTION sessions_changed();

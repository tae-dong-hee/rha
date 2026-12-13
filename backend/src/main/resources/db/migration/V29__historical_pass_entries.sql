-- A confirmed sheet supersedes the original member-level balance without deleting it.
ALTER TABLE historical_members
    ADD COLUMN entries_confirmed boolean NOT NULL DEFAULT false,
    ADD COLUMN balance_revision bigint NOT NULL DEFAULT 0;

CREATE TABLE historical_pass_entries (
    member_id bigint NOT NULL REFERENCES historical_members(id) ON DELETE CASCADE,
    sale_id bigint REFERENCES historical_sales(id),
    ended boolean NOT NULL,
    remaining_count integer,
    end_date date,
    UNIQUE NULLS NOT DISTINCT (member_id, sale_id),
    CHECK ((ended AND remaining_count IS NULL AND end_date IS NULL)
        OR (NOT ended AND remaining_count IS NOT NULL AND remaining_count > 0 AND end_date IS NOT NULL))
);

-- A list move never grants or revokes a pass. Apply only to the same linked identities.
CREATE TABLE directory_classifications (
    directory_id bigint PRIMARY KEY,
    member_id bigint REFERENCES members(id) ON DELETE CASCADE,
    historical_id bigint REFERENCES historical_members(id) ON DELETE CASCADE,
    target_group text NOT NULL CHECK (target_group IN ('CURRENT','ENDED')),
    CHECK (coalesce(member_id, -historical_id) IS NOT NULL AND directory_id = coalesce(member_id, -historical_id))
);

CREATE FUNCTION clear_directory_classification() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    DELETE FROM directory_classifications WHERE directory_id = coalesce(NEW.member_id, OLD.member_id);
    RETURN NULL;
END $$;

CREATE TRIGGER reset_pass_classification
    AFTER INSERT OR DELETE OR UPDATE OF remaining_count, end_date, status ON passes
    FOR EACH ROW EXECUTE FUNCTION clear_directory_classification();

CREATE OR REPLACE VIEW member_directory AS
WITH active_entries AS (
    SELECT member_id, sum(remaining_count) AS remaining, max(end_date) AS last_date
    FROM historical_pass_entries
    WHERE NOT ended AND end_date >= (now() AT TIME ZONE 'Asia/Seoul')::date
    GROUP BY member_id
), balances AS (
    SELECT d.*, coalesce(h.entries_confirmed, false) AS entries_confirmed,
           CASE WHEN NOT h.entries_confirmed THEN h.pass_end_date END AS historical_end_date,
           CASE WHEN NOT h.entries_confirmed THEN h.pass_remaining_count END AS historical_remaining_count,
           h.entries_confirmed OR h.pass_end_date IS NOT NULL AS has_history,
           CASE WHEN h.entries_confirmed THEN e.remaining
                WHEN h.pass_remaining_count > 0 AND h.pass_end_date >= (now() AT TIME ZONE 'Asia/Seoul')::date
                THEN h.pass_remaining_count END AS usable_count,
           CASE WHEN h.entries_confirmed THEN e.last_date ELSE h.pass_end_date END AS last_date
    FROM member_directory_issued_passes d
    LEFT JOIN historical_members h ON h.id = d.historical_id
    LEFT JOIN active_entries e ON e.member_id = h.id
), grouped AS (
    SELECT b.*,
           CASE WHEN pass_group = 'CURRENT' OR usable_count > 0 THEN 'CURRENT'
                WHEN has_history THEN 'ENDED'
                ELSE pass_group END AS automatic_group
    FROM balances b
)
SELECT g.id, g.member_id, g.historical_id, g.name, g.phone, g.email, g.sale_count,
       CASE WHEN automatic_group <> 'UNKNOWN' THEN coalesce(remaining_count, 0) + coalesce(usable_count, 0) END AS remaining_count,
       greatest(end_date, CASE WHEN usable_count > 0 THEN last_date END) AS end_date,
       coalesce(c.target_group, automatic_group) AS pass_group,
       historical_end_date, historical_remaining_count, entries_confirmed, automatic_group,
       c.target_group IS NOT NULL AND c.target_group <> automatic_group AS manually_grouped
FROM grouped g
LEFT JOIN directory_classifications c ON c.directory_id = g.id AND automatic_group <> 'UNKNOWN'
    AND c.member_id IS NOT DISTINCT FROM g.member_id
    AND c.historical_id IS NOT DISTINCT FROM g.historical_id;

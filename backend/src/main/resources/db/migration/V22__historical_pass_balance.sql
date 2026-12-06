ALTER TABLE historical_members
    ADD COLUMN pass_end_date date,
    ADD COLUMN pass_remaining_count integer,
    ADD CONSTRAINT ck_historical_pass_balance CHECK (
        (pass_end_date IS NULL) = (pass_remaining_count IS NULL) AND pass_remaining_count >= 0
    );

-- Keep the account matching and issued pass aggregation in one place.
ALTER VIEW member_directory RENAME TO member_directory_issued_passes;

CREATE VIEW member_directory AS
WITH balances AS (
    SELECT d.*, h.pass_end_date AS historical_end_date, h.pass_remaining_count AS historical_remaining_count,
           h.pass_remaining_count > 0 AND h.pass_end_date >= (now() AT TIME ZONE 'Asia/Seoul')::date AS historical_current
    FROM member_directory_issued_passes d
    LEFT JOIN historical_members h ON h.id = d.historical_id
)
SELECT id, member_id, historical_id, name, phone, email, sale_count,
       CASE WHEN pass_group <> 'UNKNOWN' OR historical_end_date IS NOT NULL
            THEN coalesce(remaining_count, 0) + CASE WHEN historical_current THEN historical_remaining_count ELSE 0 END
       END AS remaining_count,
       greatest(end_date, CASE WHEN historical_current THEN historical_end_date END) AS end_date,
       CASE WHEN pass_group = 'CURRENT' OR historical_current THEN 'CURRENT'
            WHEN historical_end_date IS NOT NULL THEN 'ENDED'
            ELSE pass_group END AS pass_group,
       historical_end_date, historical_remaining_count
FROM balances;

CREATE VIEW member_directory AS
WITH accounts AS (
    SELECT m.id, m.email, m.name, m.phone_number AS phone,
           normalize(btrim(m.name), NFC) AS match_name,
           regexp_replace(m.phone_number, '[^0-9]', '', 'g') AS match_phone,
           count(*) OVER (
               PARTITION BY normalize(btrim(m.name), NFC), regexp_replace(m.phone_number, '[^0-9]', '', 'g')
           ) AS matches
    FROM members m
    WHERE m.role = 'MEMBER'
), rights AS (
    SELECT p.member_id, count(*) AS pass_count,
           sum(p.remaining_count) FILTER (WHERE eligible) AS remaining_count,
           max(p.end_date) FILTER (WHERE eligible) AS end_date
    FROM (
        SELECT member_id, remaining_count, end_date,
               status <> 'REFUNDED' AND remaining_count > 0
               AND end_date >= (now() AT TIME ZONE 'Asia/Seoul')::date AS eligible
        FROM passes
    ) p GROUP BY p.member_id
), sales AS (
    SELECT member_id, count(*) AS sale_count FROM historical_sales GROUP BY member_id
)
SELECT coalesce(a.id, -h.id) AS id, a.id AS member_id, h.id AS historical_id,
       coalesce(a.name,h.name) AS name, coalesce(a.match_phone,h.phone) AS phone, a.email,
       coalesce(s.sale_count,0) AS sale_count,
       CASE WHEN r.pass_count IS NOT NULL THEN coalesce(r.remaining_count,0) END AS remaining_count,
       r.end_date, CASE WHEN r.remaining_count > 0 THEN 'CURRENT'
                        WHEN r.pass_count IS NOT NULL THEN 'ENDED'
                        ELSE 'UNKNOWN' END AS pass_group
FROM accounts a FULL JOIN historical_members h
    ON a.matches = 1 AND a.match_name = h.name AND a.match_phone = h.phone
LEFT JOIN rights r ON r.member_id = a.id
LEFT JOIN sales s ON s.member_id = h.id;

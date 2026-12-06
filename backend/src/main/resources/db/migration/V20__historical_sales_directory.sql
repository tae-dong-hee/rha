CREATE TABLE historical_members (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    name text NOT NULL CHECK (name <> ''),
    phone text NOT NULL CHECK (phone ~ '^[0-9]{10,11}$'),
    UNIQUE (name, phone)
);

CREATE TABLE historical_sales (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    member_id bigint NOT NULL REFERENCES historical_members(id),
    source_month date NOT NULL,
    source_row integer NOT NULL,
    sale_number bigint NOT NULL,
    paid_at timestamptz NOT NULL,
    product text NOT NULL,
    status text NOT NULL,
    category text NOT NULL,
    method text NOT NULL,
    payment_amount bigint,
    refund_amount bigint,
    UNIQUE (source_month, source_row)
);
CREATE INDEX historical_sales_member_idx ON historical_sales(member_id, paid_at DESC, id DESC);

-- Empty installations have no archive. The production archive stays intact.
DO $$
BEGIN
    IF to_regclass('legacy.sales') IS NULL THEN
        RETURN;
    END IF;
    LOCK TABLE legacy.sales IN SHARE MODE;
    CREATE TEMPORARY TABLE historical_import ON COMMIT DROP AS
        SELECT s.*, normalize(btrim(source_values->>'회원명'), NFC) AS name,
               regexp_replace(source_values->>'연락처', '[^0-9]', '', 'g') AS phone
        FROM legacy.sales s;

    INSERT INTO historical_members(name, phone)
        SELECT DISTINCT name, phone FROM historical_import ORDER BY name, phone;

    INSERT INTO historical_sales(member_id, source_month, source_row, sale_number, paid_at,
                                 product, status, category, method, payment_amount, refund_amount)
        SELECT m.id, s.source_month, s.source_row, s.sale_number, s.paid_at AT TIME ZONE 'Asia/Seoul',
               s.source_values->>'판매상품', s.sale_status, s.source_values->>'결제분류',
               s.source_values->>'결제수단', s.payment_amount_krw, s.refund_amount_krw
        FROM historical_import s JOIN historical_members m USING (name, phone)
        ORDER BY s.source_month, s.source_row;

    IF (SELECT count(*) FROM historical_sales) <> (SELECT count(*) FROM historical_import) THEN
        RAISE EXCEPTION 'Historical sales import row count mismatch';
    END IF;
END $$;

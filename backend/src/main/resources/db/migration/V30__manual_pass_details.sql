ALTER TABLE historical_pass_entries
    ADD COLUMN manual_product varchar(100),
    ADD COLUMN manual_total_count integer,
    ADD CONSTRAINT historical_pass_manual_details CHECK (
        (manual_product IS NULL AND manual_total_count IS NULL) OR
        (sale_id IS NULL AND manual_product IS NOT NULL AND btrim(manual_product) <> ''
         AND manual_total_count IS NOT NULL AND manual_total_count > 0
         AND (ended OR remaining_count <= manual_total_count))
    );

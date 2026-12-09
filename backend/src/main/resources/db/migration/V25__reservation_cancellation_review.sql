ALTER TABLE reservations
    ADD COLUMN cancellation_review varchar(16) CHECK (cancellation_review IN ('PENDING','KEPT','CONFIRMED','RESTORED')),
    ADD COLUMN cancellation_confirmed_at timestamptz,
    ADD COLUMN cancellation_restored_at timestamptz,
    ADD COLUMN cancellation_credit integer CHECK (cancellation_credit IN (0,1));

-- Earlier member cancellations were final and restored a use under the old policy.
UPDATE reservations SET cancellation_review = 'CONFIRMED', cancellation_confirmed_at = canceled_at,
    cancellation_credit = 1 WHERE status = 'CANCELED' AND canceled_by = 'MEMBER';

ALTER TABLE reservations ADD COLUMN cardio_equipment varchar(16)
    CHECK (cardio_equipment IN ('CLIMB', 'TREADMILL', 'BIKE'));
CREATE INDEX idx_reservations_cardio_lesson ON reservations (lesson_id)
    WHERE cardio_equipment IS NOT NULL;

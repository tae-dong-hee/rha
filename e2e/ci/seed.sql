-- Used only with the fresh database created by run.sh.
BEGIN;
INSERT INTO members(email,password_hash,name,phone_number,birth_date,role,status,created_at,updated_at)
SELECT lower(role) || '@example.invalid', :'hash', name, phone, '1990-01-01', role, 'ACTIVE', now(), now()
FROM (VALUES ('MEMBER','테스트회원 봄','01000000001'),('ADMIN','센터 관리자','01000000002'),
             ('INSTRUCTOR','테스트 강사','01000000003')) AS accounts(role,name,phone);

INSERT INTO rooms(name,capacity,created_at,updated_at) VALUES ('리포머룸',6,now(),now());
INSERT INTO lesson_types(code,name,capacity,created_at,updated_at) VALUES ('GROUP','그룹',6,now(),now());
INSERT INTO lessons(title,lesson_type_id,instructor_id,room_id,start_at,end_at,capacity,status,publish_at,created_at,updated_at)
SELECT '리포머 코어', t.id, m.id, r.id, now()+interval '3 days', now()+interval '3 days 50 minutes',6,'PUBLISHED',now(),now(),now()
FROM lesson_types t, members m, rooms r WHERE m.role='INSTRUCTOR';
INSERT INTO pass_products(name,price,total_count,validity_days,created_at,updated_at)
VALUES ('그룹 6회권',0,6,30,now(),now());
INSERT INTO passes(pass_product_id,member_id,instructor_id,price,total_count,remaining_count,start_date,end_date,status,created_at,updated_at)
SELECT p.id,m.id,i.id,0,6,6,current_date-1,current_date+29,'ACTIVE',now(),now()
FROM pass_products p,members m,members i WHERE m.role='MEMBER' AND i.role='INSTRUCTOR';
COMMIT;

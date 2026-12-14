-- 아이디(username)와 프로필(학교·학년). 기존 사용자는 모두 null이다.
-- username은 소문자로 저장하며 고유하다(null은 여러 개 허용).
alter table users add column username varchar(20);
alter table users add column school varchar(50);
alter table users add column grade varchar(10);
alter table users add constraint uq_users_username unique (username);

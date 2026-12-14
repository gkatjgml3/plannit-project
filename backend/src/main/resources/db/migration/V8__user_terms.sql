-- 회원가입 때 받은 약관 동의 정보. 동의 정보 없이 가입한 기존 사용자는 두 열 모두 기본값이다.
alter table users add column terms_agreed_at timestamp with time zone;
alter table users add column notification_agreed boolean not null default false;

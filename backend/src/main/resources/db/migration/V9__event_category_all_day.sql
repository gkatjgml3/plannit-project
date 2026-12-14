-- 일정 분류(PERSONAL·ASSIGNMENT·GROUP·SCHOOL)와 종일 여부. 기존 일정은 개인·종일 아님으로 채운다.
-- 종일 일정의 시각은 기존 규칙대로 시작일 00:00 ~ 종료일 다음 날 00:00으로 저장하므로 시각 열은 바뀌지 않는다.
alter table events add column category varchar(20) not null default 'PERSONAL';
alter table events add column all_day boolean not null default false;
alter table events add constraint chk_events_category check (category in ('PERSONAL', 'ASSIGNMENT', 'GROUP', 'SCHOOL'));

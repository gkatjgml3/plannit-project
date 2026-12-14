-- 그룹 설명·색상·초대 코드. 기존 팀은 설명이 비어 있고 색상은 violet이다.
-- invite_code는 새 팀을 만들 때 서버가 발급한다. 이 파일이 적용되기 전에 만든 팀은 코드가 비어 있으며
-- (null은 고유 제약에 걸리지 않는다), 팀원이 팀 목록을 조회할 때 서버가 한 번 발급해 채운다.
alter table teams add column description varchar(200);
alter table teams add column color varchar(10) not null default 'violet';
alter table teams add column invite_code varchar(12);
alter table teams add constraint chk_teams_color check (color in ('violet', 'blue', 'green', 'orange', 'pink', 'yellow'));
alter table teams add constraint uq_teams_invite_code unique (invite_code);
